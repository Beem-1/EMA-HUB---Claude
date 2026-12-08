-- Enrollment-based scheduling, more question types, an activity log, and
-- tighter participant permissions.
--
-- 1. Studies can schedule from each participant's enrollment (day 0 = the day
--    they join) instead of a session date; the session-date protocols keep
--    working as before.
-- 2. Question types likert, number and rating; prompt expiry; several random
--    prompts a day with a minimum gap; schedules in the participant's time
--    zone.
-- 3. Consent version, survey versions, scale scoring definitions, answer
--    paradata and withdrawal reason.
-- 4. An append-only activity log per study, written only through
--    log_audit_event(). Erasing a participant removes their code from it.
-- 5. Participants can no longer change protected fields of their profile or
--    schedules, send messages as the research team, or answer questions of
--    another study.

-- 1. Columns ---------------------------------------------------------------

alter table public.studies
  add column schedule_mode text not null default 'enrollment'
    check (schedule_mode in ('enrollment', 'anchor_event', 'manual')),
  add column anchor_label text,
  add column consent_version text not null default 'v1.0';

comment on column public.studies.schedule_mode is
  'enrollment: protocols start on the day a participant joins; anchor_event: before and after a session date; manual: researchers schedule.';
comment on column public.studies.anchor_label is 'What the anchor event is called in the apps, e.g. "Session".';

alter table public.questions drop constraint questions_question_type_check;
alter table public.questions add constraint questions_question_type_check
  check (question_type in ('multiple_choice', 'slider', 'likert', 'number', 'rating', 'open_text'));

alter table public.study_protocols drop constraint study_protocols_phase_check;
alter table public.study_protocols add constraint study_protocols_phase_check
  check (phase in ('enrollment', 'pre_intervention', 'post_intervention'));
alter table public.study_protocols
  add column expiry_minutes integer check (expiry_minutes is null or expiry_minutes > 0),
  add column prompts_per_day integer not null default 1 check (prompts_per_day between 1 and 12),
  add column min_gap_minutes integer default 90 check (min_gap_minutes is null or min_gap_minutes >= 15),
  add constraint study_protocols_recurrence_check
    check (recurrence in ('none', 'hourly', 'daily', 'weekly', 'monthly'));

comment on column public.study_protocols.prompts_per_day is
  'Random prompts per day inside the window, one in each equal part of it (stratified sampling).';
comment on column public.study_protocols.min_gap_minutes is 'Minimum minutes between two prompts of the same day.';

alter table public.schedules
  add column expiry_minutes integer,
  add column expires_at timestamptz,
  add column prompted_at timestamptz,
  add column min_gap_minutes integer;

comment on column public.schedules.prompted_at is
  'When the scheduler first claimed this prompt. Stays set when a failed delivery is released for a retry, so the next occurrence is queued only once.';

alter table public.participants
  add column timezone text not null default 'Europe/Helsinki',
  add column consent_version text,
  add column consented_at timestamptz,
  add column withdrawal_reason text,
  add column withdrawn_at timestamptz;

alter table public.surveys
  add column version integer not null default 1,
  add column scales jsonb not null default '[]'::jsonb;

comment on column public.surveys.scales is 'Scale scoring definitions (sum or mean, reverse-coded items) used by the export.';

alter table public.responses
  add column paradata jsonb not null default '{}'::jsonb;

comment on column public.responses.paradata is 'How the answer was given (e.g. time taken). Never identifying details.';

-- 2. Creating and joining studies --------------------------------------------

drop function public.create_study(text, text);
create function public.create_study(
  p_name text,
  p_clinic_code text,
  p_schedule_mode text default 'enrollment',
  p_anchor_label text default null
)
returns table (id uuid, name text, clinic_code text, schedule_mode text, anchor_label text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_code text := upper(trim(p_clinic_code));
  v_mode text := coalesce(p_schedule_mode, 'enrollment');
  v_id uuid;
begin
  if not public.is_researcher() then
    raise exception 'Your account cannot create studies yet. Contact the platform administrator.';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'The study needs a name.';
  end if;
  if v_mode not in ('enrollment', 'anchor_event', 'manual') then
    raise exception 'Invalid schedule mode.';
  end if;
  if v_code !~ '^[A-Z0-9-]{5,40}$' then
    raise exception 'The join code must be 5 to 40 letters, digits or hyphens.';
  end if;
  if v_code ~ '^[0-9A-F]{6}$' then
    raise exception 'That code looks like a participant code. Use a longer code or include a hyphen, e.g. STUDY-2027.';
  end if;
  if exists (select 1 from public.studies s where s.clinic_code = v_code)
     or exists (select 1 from public.participants p where p.access_code = v_code) then
    raise exception 'That join code is already in use. Choose another.';
  end if;

  insert into public.studies (name, clinic_code, schedule_mode, anchor_label)
  values (trim(p_name), v_code, v_mode, nullif(trim(coalesce(p_anchor_label, '')), ''))
  returning studies.id into v_id;

  insert into public.study_researchers (study_id, user_id, role)
  values (v_id, auth.uid(), 'owner') on conflict do nothing;

  return query
    select s.id, s.name, s.clinic_code, s.schedule_mode, s.anchor_label
    from public.studies s where s.id = v_id;
end;
$$;

-- A closed study cannot be joined.
drop function public.study_join_info(text);
create function public.study_join_info(p_code text)
returns table (
  id uuid,
  name text,
  schedule_mode text,
  anchor_label text,
  consent_version text,
  participant_texts jsonb
)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.schedule_mode, s.anchor_label, s.consent_version, s.participant_texts
  from public.studies s
  where s.clinic_code = upper(trim(p_code)) and s.closed_at is null;
$$;

-- Must be called by the signed-in (anonymous) participant themselves; returns
-- the new participant's id too.
create or replace function public.register_anonymous_participant(
  clinic_code text,
  p_auth_id uuid,
  p_language text default 'en'
)
returns json language plpgsql security definer set search_path = public as $$
declare
  new_code text;
  v_study_id uuid;
  v_participant_id uuid;
begin
  if auth.uid() is null or p_auth_id is distinct from auth.uid() then
    raise exception 'auth id must be the caller';
  end if;
  select id into v_study_id
  from public.studies
  where public.studies.clinic_code = upper(trim(register_anonymous_participant.clinic_code))
    and closed_at is null;
  if v_study_id is null then
    raise exception 'Invalid clinic code';
  end if;
  loop
    new_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    begin
      insert into public.participants (access_code, auth_id, study_id, language)
      values (new_code, p_auth_id, v_study_id, p_language)
      returning id into v_participant_id;
      exit;
    exception when unique_violation then
      -- try another code
    end;
  end loop;
  return json_build_object(
    'participant_id', v_participant_id,
    'participant_code', new_code,
    'study_id', v_study_id
  );
end;
$$;

create or replace function public.link_anonymous_participant(p_access_code text, p_auth_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_participant_id uuid;
  v_language text;
begin
  if auth.uid() is null or p_auth_id is distinct from auth.uid() then
    raise exception 'auth id must be the caller';
  end if;
  select id, language into v_participant_id, v_language
  from public.participants
  where access_code = upper(trim(p_access_code)) and status = 'active';
  if v_participant_id is null then
    raise exception 'Invalid or inactive access code';
  end if;
  update public.participants set auth_id = p_auth_id where id = v_participant_id;
  return json_build_object('participant_id', v_participant_id, 'language', v_language);
end;
$$;

-- 3. Scheduling ---------------------------------------------------------------

-- Schedules the enrollment protocol from today (in the participant's time
-- zone). With a window and several prompts a day, the window is split into
-- equal strata with one random prompt in each, at least min_gap_minutes apart.
create or replace function public.schedule_from_enrollment(p_participant_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_protocol record;
  v_tz text;
  v_anchor_date date;
  v_start_date date;
  v_trigger timestamptz;
  v_start_mins int;
  v_end_mins int;
  v_prompts int;
  v_gap int;
  v_slot_span int;
  v_slot_start int;
  v_slot_end int;
  v_pick int;
  v_prev_pick int;
  v_i int;
  v_study_id uuid;
  v_rec_end timestamptz;
begin
  if not public.is_participant_researcher(p_participant_id) and not exists (
    select 1 from public.participants where id = p_participant_id and auth_id = (select auth.uid())
  ) then
    raise exception 'caller does not own this participant';
  end if;

  select study_id, coalesce(nullif(timezone, ''), 'Europe/Helsinki')
  into v_study_id, v_tz
  from public.participants
  where id = p_participant_id;

  v_anchor_date := (now() at time zone v_tz)::date;
  delete from public.schedules where participant_id = p_participant_id and status = 'pending';

  for v_protocol in
    select * from public.study_protocols
    where phase = 'enrollment' and study_id = v_study_id
  loop
    v_start_date := greatest(v_anchor_date, v_anchor_date + coalesce(v_protocol.offset_days, 0));
    v_rec_end := case when v_protocol.recurrence_end_offset_days is not null
      then ((v_anchor_date + v_protocol.recurrence_end_offset_days + time '23:59:59') at time zone v_tz) end;

    if v_protocol.time_of_day is not null then
      v_trigger := ((v_start_date + v_protocol.time_of_day) at time zone v_tz);
      if v_trigger < now() then
        v_trigger := now();
      end if;

      insert into public.schedules (
        participant_id, survey_id, trigger_time, status,
        recurrence, recurrence_end, expiry_minutes, expires_at
      ) values (
        p_participant_id, v_protocol.survey_id, v_trigger, 'pending',
        v_protocol.recurrence, v_rec_end,
        v_protocol.expiry_minutes,
        case when v_protocol.expiry_minutes is not null
          then v_trigger + (v_protocol.expiry_minutes * interval '1 minute') end
      );

    elsif v_protocol.window_start is not null and v_protocol.window_end is not null then
      v_start_mins := (extract(hour from v_protocol.window_start)::int * 60) + extract(minute from v_protocol.window_start)::int;
      v_end_mins := (extract(hour from v_protocol.window_end)::int * 60) + extract(minute from v_protocol.window_end)::int;
      v_prompts := greatest(1, least(12, coalesce(v_protocol.prompts_per_day, 1)));
      v_gap := greatest(15, coalesce(v_protocol.min_gap_minutes, 90));
      v_slot_span := greatest(1, (v_end_mins - v_start_mins) / v_prompts);
      v_prev_pick := null;

      for v_i in 0..(v_prompts - 1) loop
        v_slot_start := v_start_mins + (v_i * v_slot_span);
        if v_prev_pick is not null then
          v_slot_start := greatest(v_slot_start, v_prev_pick + v_gap);
        end if;
        v_slot_end := least(v_end_mins, v_start_mins + ((v_i + 1) * v_slot_span));
        if v_slot_start > v_end_mins then
          exit;
        end if;
        v_pick := v_slot_start + floor(random() * greatest(1, v_slot_end - v_slot_start + 1))::int;
        v_prev_pick := v_pick;
        v_trigger := ((v_start_date + (v_pick * interval '1 minute')) at time zone v_tz);

        -- Joining late in the day: start tomorrow rather than with an old prompt.
        if v_trigger < now() then
          v_trigger := (((v_start_date + 1) + (v_pick * interval '1 minute')) at time zone v_tz);
        end if;

        if v_rec_end is not null and v_trigger > v_rec_end then
          continue;
        end if;

        insert into public.schedules (
          participant_id, survey_id, trigger_time, status,
          recurrence, recurrence_end, window_start, window_end,
          expiry_minutes, expires_at, min_gap_minutes
        ) values (
          p_participant_id, v_protocol.survey_id, v_trigger, 'pending',
          v_protocol.recurrence, v_rec_end,
          -- The whole stratum: later days keep the gap to their actual neighbours.
          (time '00:00' + ((v_start_mins + (v_i * v_slot_span)) * interval '1 minute')),
          (time '00:00' + (v_slot_end * interval '1 minute')),
          v_protocol.expiry_minutes,
          case when v_protocol.expiry_minutes is not null
            then v_trigger + (v_protocol.expiry_minutes * interval '1 minute') end,
          case when v_prompts > 1 then v_gap end
        );
      end loop;
    else
      v_trigger := now();
      insert into public.schedules (
        participant_id, survey_id, trigger_time, status,
        recurrence, recurrence_end, expiry_minutes, expires_at
      ) values (
        p_participant_id, v_protocol.survey_id, v_trigger, 'pending',
        v_protocol.recurrence, v_rec_end,
        v_protocol.expiry_minutes,
        case when v_protocol.expiry_minutes is not null
          then v_trigger + (v_protocol.expiry_minutes * interval '1 minute') end
      );
    end if;
  end loop;
end;
$$;

-- Queues the next occurrence of a recurring prompt when it is sent, answered
-- before sending, or missed (a cancelled prompt ends the chain). Times follow
-- the participant's time zone, and prompts with a minimum gap keep it to the
-- prompts on either side. prompted_at stops a released retry from queueing a
-- second next occurrence.
create or replace function public.handle_recurring_schedule()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_tz text;
  v_local_ts timestamp;
  next_trigger timestamptz;
  random_mins int;
  start_mins int;
  end_mins int;
  v_step interval;
  v_gap interval;
  v_day timestamp;
  v_start timestamptz;
  v_end timestamptz;
  v_lo timestamptz;
  v_hi timestamptz;
begin
  if ((new.status = 'sent' and old.status is distinct from 'sent') or
      (new.status in ('completed', 'missed') and old.status = 'pending'))
     and old.prompted_at is null
     and new.recurrence is not null and new.recurrence != 'none' then

    select coalesce(nullif(timezone, ''), 'Europe/Helsinki') into v_tz
    from public.participants where id = new.participant_id;
    v_tz := coalesce(v_tz, 'Europe/Helsinki');

    v_step := case new.recurrence
      when 'hourly' then interval '1 hour'
      when 'daily' then interval '1 day'
      when 'weekly' then interval '1 week'
      when 'monthly' then interval '1 month'
      else null
    end;
    if v_step is null then
      return new;
    end if;

    v_local_ts := new.trigger_time at time zone v_tz;
    loop
      v_local_ts := v_local_ts + v_step;
      next_trigger := v_local_ts at time zone v_tz;
      exit when next_trigger > current_timestamp;
    end loop;

    if new.window_start is not null and new.window_end is not null then
      start_mins := (extract(hour from new.window_start)::int * 60) + extract(minute from new.window_start)::int;
      end_mins := (extract(hour from new.window_end)::int * 60) + extract(minute from new.window_end)::int;
      v_gap := new.min_gap_minutes * interval '1 minute';
      loop
        v_day := date_trunc('day', v_local_ts);
        v_start := (v_day + (start_mins * interval '1 minute')) at time zone v_tz;
        v_end := (v_day + (greatest(start_mins, end_mins) * interval '1 minute')) at time zone v_tz;
        v_lo := v_start;
        v_hi := v_end;

        -- Keep the minimum gap to the prompts on either side of this window.
        if v_gap is not null then
          select greatest(v_start, max(trigger_time) + v_gap) into v_lo
          from public.schedules
          where participant_id = new.participant_id and survey_id = new.survey_id
            and status <> 'cancelled'
            and trigger_time <= v_start and trigger_time > v_start - v_gap;

          select least(v_end, min(trigger_time) - v_gap) into v_hi
          from public.schedules
          where participant_id = new.participant_id and survey_id = new.survey_id
            and status <> 'cancelled'
            and trigger_time >= v_end and trigger_time < v_end + v_gap;

          -- Window too narrow for both gaps: stay inside the window.
          v_lo := least(v_lo, v_end);
          v_hi := greatest(v_hi, v_lo);
        end if;

        random_mins := floor(random() * (floor(extract(epoch from (v_hi - v_lo)) / 60) + 1))::int;
        next_trigger := v_lo + (random_mins * interval '1 minute');
        exit when next_trigger > current_timestamp;
        v_local_ts := v_local_ts + v_step;
      end loop;
    end if;

    if new.recurrence_end is not null and next_trigger > new.recurrence_end then
      return new;
    end if;

    insert into public.schedules (
      participant_id, survey_id, trigger_time, status,
      recurrence, recurrence_end, window_start, window_end,
      expiry_minutes, expires_at, min_gap_minutes
    ) values (
      new.participant_id, new.survey_id, next_trigger, 'pending',
      new.recurrence, new.recurrence_end, new.window_start, new.window_end,
      new.expiry_minutes,
      case when new.expiry_minutes is not null
        then next_trigger + (new.expiry_minutes * interval '1 minute') end,
      new.min_gap_minutes
    )
    on conflict do nothing;
  end if;
  return new;
end;
$$;

-- No notifications for a closed study, whichever path creates the schedule.
create function public.cancel_schedules_of_closed_study()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from public.participants p join public.studies s on s.id = p.study_id
    where p.id = new.participant_id and s.closed_at is not null
  ) then
    new.status := 'cancelled';
  end if;
  return new;
end;
$$;
create trigger schedules_cancel_for_closed_study
before insert on public.schedules
for each row execute function public.cancel_schedules_of_closed_study();

-- 4. Participant permissions ---------------------------------------------------

-- Messages from a participant are always marked as theirs.
drop policy "Participants can insert own chat" on public.chat_messages;
create policy "Participants can insert own chat" on public.chat_messages
  for insert with check (
    sender_type = 'participant'
    and participant_id in (select id from public.participants where auth_id = (select auth.uid()))
  );

-- Answers only to questions of the participant's own study.
drop policy "Participants can insert own responses" on public.responses;
create policy "Participants can insert own responses" on public.responses
  for insert with check (
    exists (
      select 1
      from public.participants p
      join public.surveys s on s.id = responses.survey_id and s.study_id = p.study_id
      join public.questions q on q.id = responses.question_id and q.survey_id = s.id
      where p.id = responses.participant_id and p.auth_id = (select auth.uid())
    )
  );

drop policy "Participants can update own responses" on public.responses;
create policy "Participants can update own responses" on public.responses
  for update
  using (participant_id in (select id from public.participants where auth_id = (select auth.uid())))
  with check (
    exists (
      select 1
      from public.participants p
      join public.surveys s on s.id = responses.survey_id and s.study_id = p.study_id
      join public.questions q on q.id = responses.question_id and q.survey_id = s.id
      where p.id = responses.participant_id and p.auth_id = (select auth.uid())
    )
  );

-- Direct updates through the API (role authenticated) by a participant cannot
-- touch protected fields. These triggers run as the caller (not security
-- definer), and the scheduling functions run as their owner, so recording a
-- session date through schedule_post_intervention still works.
create function public.guard_participant_self_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' and not public.is_participant_researcher(old.id) then
    if new.study_id is distinct from old.study_id
      or new.auth_id is distinct from old.auth_id
      or new.access_code is distinct from old.access_code
      or new.is_test is distinct from old.is_test
      or new.actual_session_date is distinct from old.actual_session_date then
      raise exception 'Participants cannot modify protected profile fields.';
    end if;
    if new.timezone is distinct from old.timezone
       and not exists (select 1 from pg_timezone_names where name = new.timezone) then
      raise exception 'Invalid timezone: %', new.timezone;
    end if;
  end if;
  return new;
end;
$$;
create trigger trg_guard_participant_self_update
before update on public.participants
for each row execute function public.guard_participant_self_update();

create function public.guard_schedule_participant_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' and not public.is_participant_researcher(old.participant_id) then
    if new.participant_id is distinct from old.participant_id
      or new.survey_id is distinct from old.survey_id
      or new.trigger_time is distinct from old.trigger_time
      or new.recurrence is distinct from old.recurrence
      or new.recurrence_end is distinct from old.recurrence_end then
      raise exception 'Participants cannot modify schedule configuration.';
    end if;
    if new.status is distinct from old.status and new.status not in ('completed', 'missed') then
      raise exception 'Participants can only mark schedules as completed or missed.';
    end if;
  end if;
  return new;
end;
$$;
create trigger trg_guard_schedule_participant_update
before update on public.schedules
for each row execute function public.guard_schedule_participant_update();

-- The "has answers" checks only answer for the caller's own studies.
create or replace function public.survey_has_responses(p_survey_id uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from public.responses r
    join public.surveys s on s.id = r.survey_id
    where r.survey_id = p_survey_id and s.study_id in (select public.my_study_ids())
  );
$$;

create or replace function public.question_has_responses(p_question_id uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from public.responses r
    join public.surveys s on s.id = r.survey_id
    where r.question_id = p_question_id and s.study_id in (select public.my_study_ids())
  );
$$;

create or replace function public.participant_has_responses(p_participant_id uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from public.responses r
    join public.participants p on p.id = r.participant_id
    where r.participant_id = p_participant_id and p.study_id in (select public.my_study_ids())
  );
$$;

-- 5. Activity log ---------------------------------------------------------------

-- Who did what in a study, e.g. "Survey published", "Data exported". Never
-- write participant codes or answers into detail: erasure scrubs codes as a
-- safeguard, but the log is meant to describe researchers' actions.
create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references public.studies(id) on delete cascade,
  actor_email text,
  action text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index audit_log_study_created_idx on public.audit_log (study_id, created_at desc);
alter table public.audit_log enable row level security;
create policy "Members can read their study's audit log" on public.audit_log
  for select to authenticated using (study_id in (select public.my_study_ids()));
revoke all on public.audit_log from public, anon, authenticated;
grant select on public.audit_log to authenticated;
grant all on public.audit_log to service_role;

create function public.log_audit_event(p_study_id uuid, p_action text, p_detail text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_email text;
begin
  if p_study_id is null or p_study_id not in (select public.my_study_ids()) then
    raise exception 'Caller is not a member of this study.';
  end if;
  select email::text into v_email from auth.users where id = (select auth.uid());
  insert into public.audit_log (study_id, actor_email, action, detail)
  values (p_study_id, coalesce(v_email, 'system'), left(p_action, 200), left(p_detail, 1000));
end;
$$;

-- Erasure and the scheduled deletion also remove participant codes from the
-- activity log.
create or replace function public.erase_participant(p_participant_id uuid, p_access_code text, p_reason text default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_study uuid;
  v_code text;
  v_answers integer;
begin
  select study_id, access_code into v_study, v_code from public.participants where id = p_participant_id;
  if v_study is null or not exists (select 1 from public.my_owned_study_ids() s where s = v_study) then
    raise exception 'Only the study''s owners can erase a participant''s data.';
  end if;
  if upper(trim(coalesce(p_access_code, ''))) <> upper(v_code) then
    raise exception 'The participant code does not match. Nothing was erased.';
  end if;
  select count(*) into v_answers from public.responses where participant_id = p_participant_id;
  update public.audit_log set detail = replace(detail, v_code, '[erased]')
  where study_id = v_study and position(v_code in detail) > 0;
  delete from public.participants where id = p_participant_id;  -- answers, schedules and chat cascade
  insert into public.participant_erasures (study_id, erased_by, answers_deleted, reason)
  values (v_study, auth.uid(), v_answers, nullif(trim(p_reason), ''));
  return v_answers;
end;
$$;

create or replace function public.purge_closed_studies()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_study record;
  v_participant record;
  v_count integer := 0;
begin
  for v_study in
    select id from public.studies
    where closed_at is not null and delete_data_after <= current_date and data_deleted_at is null
  loop
    for v_participant in select access_code from public.participants where study_id = v_study.id loop
      update public.audit_log set detail = replace(detail, v_participant.access_code, '[erased]')
      where study_id = v_study.id and position(v_participant.access_code in detail) > 0;
    end loop;
    delete from public.participants where study_id = v_study.id;  -- answers, schedules and chat cascade
    update public.studies set data_deleted_at = now() where id = v_study.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- 6. Function permissions ---------------------------------------------------------

revoke all on function public.create_study(text, text, text, text) from public, anon;
revoke all on function public.study_join_info(text) from public;
revoke all on function public.register_anonymous_participant(text, uuid, text) from public, anon;
revoke all on function public.link_anonymous_participant(text, uuid) from public, anon;
revoke all on function public.schedule_from_enrollment(uuid) from public, anon;
revoke all on function public.cancel_schedules_of_closed_study() from public, anon, authenticated;
revoke all on function public.guard_participant_self_update() from public, anon, authenticated;
revoke all on function public.guard_schedule_participant_update() from public, anon, authenticated;
revoke all on function public.survey_has_responses(uuid) from public, anon;
revoke all on function public.question_has_responses(uuid) from public, anon;
revoke all on function public.participant_has_responses(uuid) from public, anon;
revoke all on function public.log_audit_event(uuid, text, text) from public, anon;
revoke all on function public.erase_participant(uuid, text, text) from public, anon;
revoke all on function public.purge_closed_studies() from public, anon, authenticated;

grant execute on function public.create_study(text, text, text, text) to authenticated;
grant execute on function public.study_join_info(text) to anon, authenticated;
grant execute on function public.register_anonymous_participant(text, uuid, text) to authenticated;
grant execute on function public.link_anonymous_participant(text, uuid) to authenticated;
grant execute on function public.schedule_from_enrollment(uuid) to authenticated;
grant execute on function public.survey_has_responses(uuid) to authenticated;
grant execute on function public.question_has_responses(uuid) to authenticated;
grant execute on function public.participant_has_responses(uuid) to authenticated;
grant execute on function public.log_audit_event(uuid, text, text) to authenticated;
grant execute on function public.erase_participant(uuid, text, text) to authenticated;
