-- Scope cleanup: features outside the product's scope leave the database.
--
-- 1. Safety alerts and the crisis message (no clinical monitoring).
-- 2. Per-study themes, price plans and the compliance page's retention date.
-- 3. Team roles: owner and collaborator only. Collaborators run the study
--    (surveys, schedules, participants, messages, export); owners also
--    manage the team, close the study and erase participants.
-- 4. The activity log no longer records participant codes, so erasing a
--    participant leaves no trace there.

-- 1. Safety alerts ---------------------------------------------------------------------------
drop table if exists public.safety_alerts cascade;
drop function if exists public.stamp_safety_alert_ack();

-- 2. Study columns ---------------------------------------------------------------------------
-- study_join_info returned theme and safety_config: its return type changes.
drop function if exists public.study_join_info(text);

alter table public.studies
  drop column if exists theme,
  drop column if exists safety_config,
  drop column if exists plan_tier,
  drop column if exists retention_delete_at;

create function public.study_join_info(p_code text)
returns table (
  id uuid,
  name text,
  institution_name text,
  schedule_mode text,
  anchor_label text,
  consent_version text,
  participant_texts jsonb
)
language sql stable security definer set search_path = '' as $$
  select
    s.id,
    s.name,
    s.institution_name,
    s.schedule_mode,
    s.anchor_label,
    s.consent_version,
    s.participant_texts
  from public.studies s
  where s.clinic_code = upper(trim(p_code)) and s.closed_at is null;
$$;

revoke all on function public.study_join_info(text) from public;
grant execute on function public.study_join_info(text) to anon, authenticated;

-- 3. Team roles ------------------------------------------------------------------------------
-- Existing members keep their rights as closely as two roles allow.
update public.study_researchers set role = 'owner'
where role in ('pi', 'institution_admin');
update public.study_researchers set role = 'collaborator'
where role in ('researcher', 'ra', 'data_manager', 'clinical_monitor');

alter table public.study_researchers
  drop constraint if exists study_researchers_role_check;
alter table public.study_researchers
  add constraint study_researchers_role_check check (role in ('owner', 'collaborator'));
alter table public.study_researchers
  alter column role set default 'collaborator';

create or replace function public.my_owned_study_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select study_id from public.study_researchers
  where user_id = (select auth.uid())
    and role = 'owner'
    and public.has_mfa();
$$;

-- Every member works on the study: the helpers stay so the policies need no change.
create or replace function public.my_writable_study_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select study_id from public.study_researchers
  where user_id = (select auth.uid())
    and role in ('owner', 'collaborator')
    and public.has_mfa();
$$;

create or replace function public.my_messaging_participant_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.participants p
  where p.study_id in (select public.my_writable_study_ids());
$$;

drop function if exists public.my_study_ids_with_role(text[]);

create or replace function public.study_keeps_an_owner()
returns trigger language plpgsql as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    if not exists (
      select 1 from public.study_researchers
      where study_id = old.study_id and role = 'owner' and user_id <> old.user_id
    ) then
      raise exception 'A study must have at least one owner.';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create or replace function public.add_study_member(p_study_id uuid, p_email text, p_role text default 'collaborator')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  if not exists (select 1 from public.my_owned_study_ids() s where s = p_study_id) then
    raise exception 'Only study owners can change the team.';
  end if;
  if p_role not in ('owner', 'collaborator') then
    raise exception 'Invalid study role.';
  end if;
  select u.id into v_user from auth.users u
  where lower(u.email) = lower(trim(p_email))
    and not coalesce(u.is_anonymous, false)
    and u.email_confirmed_at is not null;
  if v_user is null then
    raise exception 'No dashboard account with a confirmed email uses that address. Ask them to sign up and confirm their email first.';
  end if;
  if exists (select 1 from public.study_researchers where study_id = p_study_id and user_id = v_user) then
    raise exception 'That person is already on the team. Change their role in the team list.';
  end if;
  insert into public.study_researchers (study_id, user_id, role)
  values (p_study_id, v_user, p_role);
end;
$$;

-- Direct changes through the API: only an owner makes or changes owners,
-- except that anyone may step down themselves.
create or replace function public.guard_study_team_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_study uuid := coalesce(new.study_id, old.study_id);
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  -- A new study has no owner yet: its creator is being added.
  if not exists (select 1 from public.study_researchers where study_id = v_study and role = 'owner') then
    return coalesce(new, old);
  end if;
  if exists (select 1 from public.study_researchers where study_id = v_study and user_id = auth.uid() and role = 'owner') then
    return coalesce(new, old);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.role = 'owner'
     and (tg_op = 'INSERT' or new.role is distinct from old.role) then
    raise exception 'Only the study''s owner can make someone an owner.';
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.role = 'owner'
     and old.user_id <> auth.uid()
     and (tg_op = 'DELETE' or new.role is distinct from old.role) then
    raise exception 'Only the study''s owner can change an owner''s role.';
  end if;
  return coalesce(new, old);
end;
$$;

-- 4. No participant codes in the activity log -------------------------------------------------
-- Changes to participants are logged with the changed column names only.
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_study uuid;
  v_actor text;
  v_detail text;
begin
  if auth.uid() is null then
    return null;  -- the scheduler, the purge, seed data
  end if;
  v_study := case tg_table_name
    when 'studies' then (v_row->>'id')::uuid
    when 'questions' then (select s.study_id from public.surveys s where s.id = (v_row->>'survey_id')::uuid)
    else (v_row->>'study_id')::uuid
  end;
  if v_study is null or not exists (select 1 from public.studies where id = v_study) then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    select string_agg(n.key, ', ' order by n.key) into v_detail
    from jsonb_each(to_jsonb(new)) n
    where n.value is distinct from to_jsonb(old)->n.key;
    if v_detail is null then
      return null;
    end if;
  end if;
  v_detail := nullif(concat_ws(' ',
    case tg_table_name
      when 'participants' then null
      when 'study_researchers' then (select u.email::text from auth.users u where u.id = (v_row->>'user_id')::uuid) || ' (' || (v_row->>'role') || ')'
      else coalesce(v_row->>'title', v_row->>'name')
    end,
    case when v_detail is not null then '[' || v_detail || ']' end), '');
  select u.email::text into v_actor from auth.users u where u.id = auth.uid();
  insert into public.audit_log (study_id, actor_email, action, detail)
  values (v_study, coalesce(v_actor, 'participant'), tg_table_name || '.' || lower(tg_op), v_detail);
  return null;
end;
$$;

create or replace function public.link_anonymous_participant(p_access_code text, p_auth_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
  v_participant_id uuid;
  v_language text;
  v_study_id uuid;
begin
  if auth.uid() is null or p_auth_id is distinct from auth.uid() then
    raise exception 'auth id must be the caller';
  end if;

  delete from public.participant_link_attempts where attempted_at < now() - interval '1 day';
  if (select count(*) from public.participant_link_attempts
      where auth_id = auth.uid() and not success and attempted_at > now() - interval '15 minutes') >= 5 then
    return json_build_object('error', 'too_many_attempts');
  end if;

  v_code := upper(regexp_replace(coalesce(p_access_code, ''), '\s', '', 'g'));
  if v_code ~ '^[A-Z0-9]{10}$' then
    v_code := substr(v_code, 1, 5) || '-' || substr(v_code, 6, 5);  -- typed without the hyphen
  end if;

  select p.id, p.language, p.study_id into v_participant_id, v_language, v_study_id
  from public.participants p
  join public.studies s on s.id = p.study_id
  where p.access_code = v_code and p.status = 'active' and s.closed_at is null;

  if v_participant_id is null then
    insert into public.participant_link_attempts (auth_id, success) values (auth.uid(), false);
    return json_build_object('error', 'invalid_code');
  end if;

  insert into public.participant_link_attempts (auth_id, success) values (auth.uid(), true);
  perform set_config('ema.trusted_update', 'on', true);
  update public.participants set auth_id = p_auth_id where id = v_participant_id;
  perform set_config('ema.trusted_update', '', true);
  insert into public.audit_log (study_id, actor_email, action, detail)
  values (v_study_id, 'participant', 'participant.device_linked', null);
  return json_build_object('participant_id', v_participant_id, 'language', v_language);
end;
$$;

-- Participant codes already in the log are removed: only from the entries
-- that wrote them, and only text in the participant code alphabet.
update public.audit_log
set detail = nullif(trim(regexp_replace(detail,
  '\m[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}\M', '', 'g')), '')
where (action like 'participants.%' or action like 'participant.%'
       or action in ('schedule.updated', 'survey.test_on_me'))
  and detail ~ '\m[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}\M';
