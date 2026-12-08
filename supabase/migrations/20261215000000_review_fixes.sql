-- Security hardening, part 4: fixes from reviewing parts 1-3.

-- 1. Guessing participant codes ------------------------------------------------------------
-- The limit is per caller only. A limit on everyone's wrong codes together
-- let anyone stop all participants from moving to a new phone. Each new
-- caller needs a new anonymous sign-in, which Supabase limits per IP
-- (auth.rate_limit.anonymous_users), and the app reuses its session.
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
  values (v_study_id, 'participant', 'participant.device_linked', v_code);
  return json_build_object('participant_id', v_participant_id, 'language', v_language);
end;
$$;

-- 2. Push addresses ------------------------------------------------------------------------
-- Checked when they change, so an address saved before the rules does not
-- block other changes (such as withdrawing). The scheduler never sends to it.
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
  if new.push_token is distinct from old.push_token and not public.is_allowed_push_token(new.push_token) then
    raise exception 'Invalid push token.';
  end if;
  if new.web_push_subscription is distinct from old.web_push_subscription
     and not public.is_allowed_push_subscription(new.web_push_subscription) then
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

-- 3. Schedules -----------------------------------------------------------------------------
-- A survey with nothing required (only instructions and optional questions)
-- can be sent empty and still counts as answered.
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
      if not exists (select 1 from public.responses r where r.schedule_id = old.id)
         and exists (
           select 1 from public.questions q
           where q.survey_id = old.survey_id
             and coalesce(q.options->>'is_instruction', '') <> 'true'
             and coalesce(q.options->>'is_optional', '') <> 'true'
         ) then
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

-- 4. Join codes ----------------------------------------------------------------------------
-- guard_study_change runs as the caller, so RLS hid other studies'
-- participants from its check. This one runs as the owner and sees them all.
-- It sorts after trg_guard_study_change, which has already normalised the code.
create function public.guard_clinic_code_unused()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.participants p where p.access_code = new.clinic_code) then
    raise exception 'That join code is already in use. Choose another.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_clinic_code_unused() from public, anon, authenticated;

create trigger trg_guard_study_code_unused
  before insert or update of clinic_code on public.studies
  for each row execute function public.guard_clinic_code_unused();
