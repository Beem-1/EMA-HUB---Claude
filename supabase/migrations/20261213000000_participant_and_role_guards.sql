-- Security hardening, part 2: what participants and each team role may change,
-- and an audit trail the database writes itself.
--
-- The guards below tell a direct API change from one made by the database's
-- own functions with current_user: PostgREST runs requests as anon or
-- authenticated, while SECURITY DEFINER functions run as their owner. The
-- guards are therefore SECURITY INVOKER, so current_user is the caller's.

create function public.is_api_role()
returns boolean language sql stable set search_path = '' as $$
  select current_user in ('anon', 'authenticated');
$$;

-- Web push may only go to the browsers' push services (otherwise the push
-- scheduler would POST to any address a participant stores).
create function public.is_allowed_push_subscription(p_subscription jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select p_subscription is null or (
    jsonb_typeof(p_subscription) = 'object'
    and jsonb_typeof(p_subscription->'endpoint') = 'string'
    and length(p_subscription::text) <= 4096
    and (p_subscription->>'endpoint') ~ ('^https://('
      || 'fcm\.googleapis\.com'
      || '|updates\.push\.services\.mozilla\.com'
      || '|[a-z0-9-]+\.push\.services\.mozilla\.com'
      || '|[a-z0-9-]+\.notify\.windows\.com'
      || '|web\.push\.apple\.com'
      || '|[a-z0-9-]+\.push\.apple\.com'
      || ')/[^\s]*$')
  );
$$;

create function public.is_allowed_push_token(p_token text)
returns boolean language sql immutable set search_path = '' as $$
  select p_token is null or p_token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$';
$$;

-- 1. Participants ---------------------------------------------------------------------------

-- From the app a participant may change only: device settings (timezone,
-- language, push addresses), consent once, and withdrawing (not undoing it).
-- Researchers may not change codes or sign-ins. The joining and scheduling
-- functions are not limited by this.
create or replace function public.guard_participant_self_update()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  free_columns constant text[] := array['timezone', 'language', 'push_token', 'web_push_subscription',
    'consent_version', 'consented_at', 'status', 'withdrawal_reason', 'withdrawn_at'];
begin
  if not public.is_api_role() then
    return new;
  end if;
  if new.auth_id is distinct from old.auth_id or new.access_code is distinct from old.access_code then
    raise exception 'Participant codes and sign-ins change only through the joining functions.';
  end if;
  if not public.is_allowed_push_token(new.push_token) then
    raise exception 'Invalid push token.';
  end if;
  if not public.is_allowed_push_subscription(new.web_push_subscription) then
    raise exception 'Invalid web push subscription.';
  end if;
  if public.is_participant_researcher(old.id) then
    return new;
  end if;

  if (to_jsonb(new) - free_columns) is distinct from (to_jsonb(old) - free_columns) then
    raise exception 'Participants cannot modify protected profile fields.';
  end if;
  if new.timezone is distinct from old.timezone
     and not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Invalid timezone: %', new.timezone;
  end if;
  if new.language is distinct from old.language and new.language not in ('en', 'fi') then
    raise exception 'Invalid language.';
  end if;
  if new.consent_version is distinct from old.consent_version or new.consented_at is distinct from old.consented_at then
    if old.consented_at is not null then
      raise exception 'Consent is recorded once.';
    end if;
    new.consented_at := now();
  end if;
  if new.status is distinct from old.status then
    if not (old.status = 'active' and new.status = 'withdrawn') then
      raise exception 'Participants can only withdraw from a study.';
    end if;
    new.withdrawn_at := now();
  elsif new.withdrawal_reason is distinct from old.withdrawal_reason or new.withdrawn_at is distinct from old.withdrawn_at then
    raise exception 'The withdrawal reason is given when withdrawing.';
  end if;
  return new;
end;
$$;

create or replace function public.set_web_push_subscription(p_participant_id uuid, p_subscription jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_participant_researcher(p_participant_id) and not exists (
    select 1 from public.participants where id = p_participant_id and auth_id = auth.uid()
  ) then
    raise exception 'caller does not own this participant';
  end if;
  if not public.is_allowed_push_subscription(p_subscription) then
    raise exception 'Invalid web push subscription.';
  end if;
  -- One device, one participant: drop this subscription from anyone else.
  update public.participants set web_push_subscription = null
  where web_push_subscription = p_subscription and id <> p_participant_id;
  update public.participants set web_push_subscription = p_subscription where id = p_participant_id;
end;
$$;

-- 2. Answers --------------------------------------------------------------------------------

-- The server sets an answer's time. A participant may correct the value (and
-- its paradata) for 24 hours, while the study is open; nothing else changes.
create function public.guard_response_change()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if not public.is_api_role() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    return new;
  end if;
  if (to_jsonb(new) - array['answer_value', 'paradata']) is distinct from (to_jsonb(old) - array['answer_value', 'paradata']) then
    raise exception 'Only the answer itself can be corrected.';
  end if;
  if old.created_at < now() - interval '24 hours' then
    raise exception 'Answers can be corrected for 24 hours.';
  end if;
  if exists (
    select 1 from public.participants p join public.studies s on s.id = p.study_id
    where p.id = old.participant_id and s.closed_at is not null
  ) then
    raise exception 'This study is closed and takes no new answers.';
  end if;
  return new;
end;
$$;

create trigger trg_guard_response_change
  before insert or update on public.responses
  for each row execute function public.guard_response_change();

-- 3. Schedules ------------------------------------------------------------------------------

-- A participant may only change a due schedule's status: to completed once it
-- has answers, or to missed once it has expired. (Completing a recurring one
-- queues the next, so completing without answering could create rows at will.)
create or replace function public.guard_schedule_participant_update()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if not public.is_api_role() or public.is_participant_researcher(old.participant_id) then
    return new;
  end if;
  if (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
    raise exception 'Participants can only change a schedule''s status.';
  end if;
  if new.status is distinct from old.status then
    if old.status not in ('pending', 'sent') then
      raise exception 'This schedule is already closed.';
    end if;
    if new.status = 'completed' then
      if not exists (select 1 from public.responses r where r.schedule_id = old.id) then
        raise exception 'A schedule is completed by answering it.';
      end if;
    elsif new.status = 'missed' then
      if old.expires_at is null or old.expires_at > now() + interval '5 minutes' then
        raise exception 'Only expired schedules can be marked missed.';
      end if;
    else
      raise exception 'Participants can only mark schedules as completed or missed.';
    end if;
  end if;
  return new;
end;
$$;

drop policy if exists "Participants can update own schedules" on public.schedules;
create policy "Participants can update own schedules" on public.schedules
  for update to authenticated
  using (participant_id in (select id from public.participants where auth_id = (select auth.uid())))
  with check (participant_id in (select id from public.participants where auth_id = (select auth.uid())));

-- 4. Team roles -----------------------------------------------------------------------------

-- Every member reads the study. Changing the design, participants and
-- schedules needs a working role; collaborators and clinical monitors read
-- (clinical monitors also handle safety alerts and may message participants).
create function public.my_writable_study_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select study_id from public.study_researchers
  where user_id = (select auth.uid())
    and role in ('owner', 'pi', 'institution_admin', 'researcher', 'ra', 'data_manager');
$$;

create function public.my_writable_survey_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select s.id from public.surveys s where s.study_id in (select public.my_writable_study_ids());
$$;

create function public.my_writable_participant_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.participants p where p.study_id in (select public.my_writable_study_ids());
$$;

create function public.my_messaging_participant_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.participants p
  where p.study_id in (
    select study_id from public.study_researchers
    where user_id = (select auth.uid())
      and role in ('owner', 'pi', 'institution_admin', 'researcher', 'ra', 'data_manager', 'clinical_monitor')
  );
$$;

drop policy "Researchers can insert surveys" on public.surveys;
drop policy "Researchers can update surveys" on public.surveys;
drop policy "Researchers can delete surveys" on public.surveys;
create policy "Researchers can insert surveys" on public.surveys
  for insert to authenticated with check (study_id in (select public.my_writable_study_ids()));
create policy "Researchers can update surveys" on public.surveys
  for update to authenticated
  using (study_id in (select public.my_writable_study_ids()))
  with check (study_id in (select public.my_writable_study_ids()));
create policy "Researchers can delete surveys" on public.surveys
  for delete to authenticated
  using (study_id in (select public.my_writable_study_ids()) and not public.survey_has_responses(id));

drop policy "Researchers can insert questions" on public.questions;
drop policy "Researchers can update questions" on public.questions;
drop policy "Researchers can delete questions" on public.questions;
create policy "Researchers can insert questions" on public.questions
  for insert to authenticated with check (survey_id in (select public.my_writable_survey_ids()));
create policy "Researchers can update questions" on public.questions
  for update to authenticated
  using (survey_id in (select public.my_writable_survey_ids()))
  with check (survey_id in (select public.my_writable_survey_ids()));
create policy "Researchers can delete questions" on public.questions
  for delete to authenticated
  using (survey_id in (select public.my_writable_survey_ids()) and not public.question_has_responses(id));

drop policy "Researchers can insert study_protocols" on public.study_protocols;
drop policy "Researchers can update study_protocols" on public.study_protocols;
drop policy "Researchers can delete study_protocols" on public.study_protocols;
create policy "Researchers can insert study_protocols" on public.study_protocols
  for insert to authenticated with check (study_id in (select public.my_writable_study_ids()));
create policy "Researchers can update study_protocols" on public.study_protocols
  for update to authenticated
  using (study_id in (select public.my_writable_study_ids()))
  with check (study_id in (select public.my_writable_study_ids()));
create policy "Researchers can delete study_protocols" on public.study_protocols
  for delete to authenticated using (study_id in (select public.my_writable_study_ids()));

drop policy "Researchers can insert participants" on public.participants;
drop policy "Researchers can update participants" on public.participants;
drop policy "Researchers can delete participants" on public.participants;
create policy "Researchers can insert participants" on public.participants
  for insert to authenticated with check (study_id in (select public.my_writable_study_ids()));
create policy "Researchers can update participants" on public.participants
  for update to authenticated
  using (study_id in (select public.my_writable_study_ids()))
  with check (study_id in (select public.my_writable_study_ids()));
create policy "Researchers can delete participants" on public.participants
  for delete to authenticated
  using (study_id in (select public.my_writable_study_ids())
         and (coalesce(is_test, false) or not public.participant_has_responses(id)));

drop policy "Researchers can insert schedules" on public.schedules;
drop policy "Researchers can update schedules" on public.schedules;
drop policy "Researchers can delete schedules" on public.schedules;
create policy "Researchers can insert schedules" on public.schedules
  for insert to authenticated with check (participant_id in (select public.my_writable_participant_ids()));
create policy "Researchers can update schedules" on public.schedules
  for update to authenticated
  using (participant_id in (select public.my_writable_participant_ids()))
  with check (participant_id in (select public.my_writable_participant_ids()));
create policy "Researchers can delete schedules" on public.schedules
  for delete to authenticated using (participant_id in (select public.my_writable_participant_ids()));

drop policy "Researchers can insert chat_messages" on public.chat_messages;
drop policy "Researchers can update chat_messages" on public.chat_messages;
create policy "Researchers can insert chat_messages" on public.chat_messages
  for insert to authenticated
  with check (sender_type = 'researcher' and participant_id in (select public.my_messaging_participant_ids()));
create policy "Researchers can update chat_messages" on public.chat_messages
  for update to authenticated
  using (participant_id in (select public.my_messaging_participant_ids()))
  with check (participant_id in (select public.my_messaging_participant_ids()));

-- 5. Studies --------------------------------------------------------------------------------

-- Closing and deleting dates change only through close_study / reopen_study /
-- purge_closed_studies, and clinic codes keep create_study's rules (now at
-- least 8 characters, so they can never look like a participant code).
create function public.guard_study_change()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.clinic_code is distinct from old.clinic_code then
    new.clinic_code := upper(trim(new.clinic_code));
    if new.clinic_code !~ '^[A-Z0-9-]{8,40}$' then
      raise exception 'The join code must be 8 to 40 letters, digits or hyphens.';
    end if;
    if exists (select 1 from public.participants p where p.access_code = new.clinic_code) then
      raise exception 'That join code is already in use. Choose another.';
    end if;
  end if;
  if tg_op = 'UPDATE' and public.is_api_role() and (
    new.closed_at is distinct from old.closed_at
    or new.delete_data_after is distinct from old.delete_data_after
    or new.data_deleted_at is distinct from old.data_deleted_at
  ) then
    raise exception 'Close or reopen a study with close_study / reopen_study.';
  end if;
  return new;
end;
$$;

create trigger trg_guard_study_change
  before insert or update on public.studies
  for each row execute function public.guard_study_change();

-- 6. Safety alerts --------------------------------------------------------------------------

-- Who acknowledged an alert comes from the session, not from the browser.
create function public.stamp_safety_alert_ack()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.status = 'acknowledged' then
    if old.status is distinct from 'acknowledged' then
      select u.email::text into new.acknowledged_by from auth.users u where u.id = auth.uid();
      new.acknowledged_at := now();
    else
      new.acknowledged_by := old.acknowledged_by;
      new.acknowledged_at := old.acknowledged_at;
    end if;
  else
    new.acknowledged_by := null;
    new.acknowledged_at := null;
  end if;
  return new;
end;
$$;

create trigger trg_stamp_safety_alert_ack
  before update on public.safety_alerts
  for each row execute function public.stamp_safety_alert_ack();

-- 7. Sizes ----------------------------------------------------------------------------------
-- NOT VALID: enforced for new rows without failing on anything already stored.

alter table public.chat_messages
  add constraint chat_messages_text_length check (length(text) between 1 and 4000) not valid;
alter table public.responses
  add constraint responses_answer_size check (length(answer_value::text) <= 20000) not valid;
alter table public.responses
  add constraint responses_paradata_size check (length(paradata::text) <= 20000) not valid;
alter table public.participants
  add constraint participants_withdrawal_reason_length check (length(withdrawal_reason) <= 1000) not valid;

-- 8. Audit trail ----------------------------------------------------------------------------

-- Changes made through the API (anyone signed in, including through the
-- database's functions) to the study, its team, design and participants are
-- logged with the changed column names, never the values. Answers and chat
-- are not logged here: they are data, not settings.
create function public.audit_row_change()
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
  v_detail := concat_ws(' ',
    case tg_table_name
      when 'participants' then v_row->>'access_code'
      when 'study_researchers' then (select u.email::text from auth.users u where u.id = (v_row->>'user_id')::uuid) || ' (' || (v_row->>'role') || ')'
      else coalesce(v_row->>'title', v_row->>'name')
    end,
    case when v_detail is not null then '[' || v_detail || ']' end);
  select u.email::text into v_actor from auth.users u where u.id = auth.uid();
  insert into public.audit_log (study_id, actor_email, action, detail)
  values (v_study, coalesce(v_actor, 'participant'), tg_table_name || '.' || lower(tg_op), v_detail);
  return null;
end;
$$;

create trigger trg_audit_studies after update on public.studies
  for each row execute function public.audit_row_change();
create trigger trg_audit_study_researchers after insert or update or delete on public.study_researchers
  for each row execute function public.audit_row_change();
create trigger trg_audit_surveys after insert or update or delete on public.surveys
  for each row execute function public.audit_row_change();
create trigger trg_audit_questions after insert or update or delete on public.questions
  for each row execute function public.audit_row_change();
create trigger trg_audit_study_protocols after insert or update or delete on public.study_protocols
  for each row execute function public.audit_row_change();
create trigger trg_audit_participants after insert or delete or update of status, is_test, study_id on public.participants
  for each row execute function public.audit_row_change();

-- 9. Tighter search_path for the older SECURITY DEFINER functions ---------------------------
-- Their bodies already name every table with its schema.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and coalesce(array_to_string(p.proconfig, ','), '') <> 'search_path=""'
  loop
    execute format('alter function %s set search_path = ''''', f.sig);
  end loop;
end $$;

-- 10. Grants (new functions start closed since 20261212) -----------------------------------
grant execute on function public.my_writable_study_ids(), public.my_writable_survey_ids(),
  public.my_writable_participant_ids(), public.my_messaging_participant_ids()
  to authenticated;
-- Called by the invoker guards above, so the caller needs them.
grant execute on function public.is_api_role(), public.is_allowed_push_subscription(jsonb),
  public.is_allowed_push_token(text)
  to authenticated;
