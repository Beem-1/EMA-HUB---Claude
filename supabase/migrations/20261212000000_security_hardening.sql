-- Security hardening, part 1: the serious holes found in the December 2026 review.
--
-- 1. Participant codes: long, unambiguous, made by the server with a strong
--    random source, and guessing them is rate limited.
-- 2. Chat: nobody writes as the other side, and messages cannot be edited.
-- 3. Team: only confirmed emails can be added; only the owner makes owners.
-- 4. Functions: closed to the API roles unless listed here. Hosted Supabase
--    grants new functions to anon and authenticated directly, so the earlier
--    `revoke ... from public` left e.g. purge_closed_studies() callable.
--
-- Functions that change participant identity set the transaction-local flag
-- ema.trusted_update; the guard triggers let those changes through and refuse
-- the same change made directly through the API.

-- 1. Participant codes -------------------------------------------------------------------

-- 10 characters from 31 (no 0/O, 1/I/L), about 8 * 10^14 codes, shown as two
-- groups of five (ABCDE-FGHJK). gen_random_uuid() uses the operating system's
-- strong random source; the version and variant bytes are skipped and bytes
-- >= 248 rejected so every character is equally likely.
create function public.new_participant_code()
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  pool bytea;
  code text;
  b int;
  i int;
begin
  loop
    code := '';
    pool := ''::bytea;
    i := 0;
    while length(code) < 10 loop
      if i >= length(pool) then
        pool := pool || uuid_send(gen_random_uuid());
      end if;
      b := get_byte(pool, i);
      if (i % 16) not in (6, 8) and b < 248 then
        code := code || substr(alphabet, (b % 31) + 1, 1);
      end if;
      i := i + 1;
    end loop;
    code := substr(code, 1, 5) || '-' || substr(code, 6, 5);
    exit when not exists (select 1 from public.participants where access_code = code)
      and not exists (select 1 from public.studies where clinic_code = code);
  end loop;
  return code;
end;
$$;

-- Every participant made through the API gets a server-made code, whatever
-- the client sent. Only the database owner (seed data, tests) picks its own.
-- A participant's sign-in (auth_id) is set only by the joining functions.
create function public.assign_participant_code()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null or new.access_code is null then
    new.access_code := public.new_participant_code();
  end if;
  if auth.uid() is not null and new.auth_id is not null
     and coalesce(current_setting('ema.trusted_update', true), '') <> 'on' then
    raise exception 'A participant''s sign-in is set only when they join.';
  end if;
  return new;
end;
$$;

create trigger trg_assign_participant_code
  before insert on public.participants
  for each row execute function public.assign_participant_code();

-- Attempts to move a participant to a new device, for rate limiting.
create table public.participant_link_attempts (
  id bigint generated always as identity primary key,
  auth_id uuid not null,
  success boolean not null,
  attempted_at timestamptz not null default now()
);
create index participant_link_attempts_caller_idx on public.participant_link_attempts (auth_id, attempted_at);
create index participant_link_attempts_time_idx on public.participant_link_attempts (attempted_at);
alter table public.participant_link_attempts enable row level security;
-- No policies: only the functions below read or write it.
revoke all on public.participant_link_attempts from anon, authenticated;

create or replace function public.register_anonymous_participant(
  clinic_code text,
  p_auth_id uuid,
  p_language text default 'en'
)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_study_id uuid;
  v_participant_id uuid;
  v_code text;
begin
  if auth.uid() is null or p_auth_id is distinct from auth.uid() then
    raise exception 'auth id must be the caller';
  end if;
  select s.id into v_study_id
  from public.studies s
  where s.clinic_code = upper(trim(register_anonymous_participant.clinic_code))
    and s.closed_at is null;
  if v_study_id is null then
    raise exception 'Invalid clinic code';
  end if;
  perform set_config('ema.trusted_update', 'on', true);
  insert into public.participants (auth_id, study_id, language)
  values (p_auth_id, v_study_id, case when p_language in ('en', 'fi') then p_language else 'en' end)
  returning id, access_code into v_participant_id, v_code;
  perform set_config('ema.trusted_update', '', true);
  return json_build_object(
    'participant_id', v_participant_id,
    'participant_code', v_code,
    'study_id', v_study_id
  );
end;
$$;

-- Move a participant to the calling device with their code. A wrong code does
-- not raise (that would roll back the attempt record): it returns
-- {"error": "invalid_code"}. Five wrong codes from one caller in 15 minutes,
-- or 200 from everyone in 10 minutes, return {"error": "too_many_attempts"}
-- until the window passes. Supabase also limits anonymous sign-ins per IP.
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
      where auth_id = auth.uid() and not success and attempted_at > now() - interval '15 minutes') >= 5
     or (select count(*) from public.participant_link_attempts
      where not success and attempted_at > now() - interval '10 minutes') >= 200 then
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
  values (v_study_id, 'participant', 'participant.device_linked', v_code);
  return json_build_object('participant_id', v_participant_id, 'language', v_language);
end;
$$;

-- Participants: codes and sign-ins change only through the functions above.
-- (Moving to a new phone never worked before: this guard refused the
-- auth_id change that link_anonymous_participant makes.)
create or replace function public.guard_participant_self_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(current_setting('ema.trusted_update', true), '') = 'on' then
    return new;
  end if;
  if new.auth_id is distinct from old.auth_id or new.access_code is distinct from old.access_code then
    raise exception 'Participant codes and sign-ins change only through the joining functions.';
  end if;
  if not public.is_participant_researcher(old.id) then
    if new.study_id is distinct from old.study_id
      or new.is_test is distinct from old.is_test
      or new.actual_session_date is distinct from old.actual_session_date then
      raise exception 'Participants cannot modify protected profile fields.';
    end if;
    if new.timezone is distinct from old.timezone and new.timezone is not null then
      if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
        raise exception 'Invalid timezone: %', new.timezone;
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- 2. Chat ------------------------------------------------------------------------------------

-- The original insert policy had no sender_type check, and policies are OR'ed,
-- so the stricter one added in 20261207 never took effect.
drop policy if exists "Participants can insert own chat" on public.chat_messages;

drop policy if exists "Researchers can insert chat_messages" on public.chat_messages;
create policy "Researchers can insert chat_messages" on public.chat_messages
  for insert to authenticated
  with check (sender_type = 'researcher' and participant_id in (select public.my_study_participant_ids()));

-- Researchers may mark messages read; nobody may rewrite one.
create function public.guard_chat_message_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and (
    new.text is distinct from old.text
    or new.sender_type is distinct from old.sender_type
    or new.participant_id is distinct from old.participant_id
    or new.created_at is distinct from old.created_at
  ) then
    raise exception 'Chat messages cannot be edited.';
  end if;
  return new;
end;
$$;

create trigger trg_guard_chat_message_update
  before update on public.chat_messages
  for each row execute function public.guard_chat_message_update();

-- 3. Study team ------------------------------------------------------------------------------

-- Only accounts that confirmed their email can be added (otherwise someone
-- could sign up with a colleague's address first and receive their invite),
-- only the owner adds owners, PIs or institution admins, and adding someone
-- already on the team does not silently change their role.
create or replace function public.add_study_member(p_study_id uuid, p_email text, p_role text default 'researcher')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  if not exists (select 1 from public.my_owned_study_ids() s where s = p_study_id) then
    raise exception 'Only study owners, PIs, or institution admins can change the team.';
  end if;
  if p_role not in ('owner', 'collaborator', 'institution_admin', 'pi', 'researcher', 'ra', 'data_manager', 'clinical_monitor') then
    raise exception 'Invalid study role.';
  end if;
  if p_role in ('owner', 'pi', 'institution_admin') and not exists (
    select 1 from public.study_researchers
    where study_id = p_study_id and user_id = auth.uid() and role = 'owner'
  ) then
    raise exception 'Only the study''s owner can add owners, PIs or institution admins.';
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

-- The same rules for direct changes through the API (the team list changes
-- roles with an update): only the owner grants or takes away owner, PI or
-- institution admin, except that anyone may step down themselves.
create function public.guard_study_team_change()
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
  if tg_op in ('INSERT', 'UPDATE') and new.role in ('owner', 'pi', 'institution_admin')
     and (tg_op = 'INSERT' or new.role is distinct from old.role) then
    raise exception 'Only the study''s owner can make someone an owner, PI or institution admin.';
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.role in ('owner', 'pi', 'institution_admin')
     and old.user_id <> auth.uid()
     and (tg_op = 'DELETE' or new.role is distinct from old.role) then
    raise exception 'Only the study''s owner can change an owner''s, PI''s or institution admin''s role.';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger trg_guard_study_team_change
  before insert or update or delete on public.study_researchers
  for each row execute function public.guard_study_team_change();

-- 4. Function privileges ------------------------------------------------------------------

-- Close every function in public (except extensions' own) to the API roles,
-- then open the ones the apps call. service_role keeps its access.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;

  -- Before sign-in: checking a clinic code, and the helpers the RLS policies call.
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array[
      'study_join_info', 'is_researcher', 'my_study_ids', 'my_owned_study_ids',
      'my_study_participant_ids', 'my_study_survey_ids', 'my_participant_study_ids',
      'my_participant_survey_ids', 'is_participant_researcher'])
  loop
    execute format('grant execute on function %s to anon, authenticated', f.sig);
  end loop;

  -- Signed in (participants and researchers).
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array[
      'survey_has_responses', 'question_has_responses', 'participant_has_responses',
      'register_anonymous_participant', 'link_anonymous_participant', 'set_web_push_subscription',
      'schedule_pre_intervention', 'schedule_post_intervention', 'schedule_from_enrollment',
      'create_study', 'study_team', 'add_study_member', 'log_audit_event',
      'erase_participant', 'close_study', 'reopen_study'])
  loop
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

-- New functions start closed. Every migration that adds an API function must
-- grant it explicitly (and add it to the lists above in the tests).
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;
