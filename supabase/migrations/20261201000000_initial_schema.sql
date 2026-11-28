-- EMA Hub database schema.
--
-- One Supabase project can hold many studies. Researchers see only the
-- studies they belong to (study_researchers); participants sign in with an
-- anonymous Supabase account and see only their own rows. Row level security
-- on every table is the security boundary.

-- Tables ------------------------------------------------------------------------

create table public.studies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- What participants type in the app to join this study.
  clinic_code text not null unique,
  created_at timestamptz default now(),
  -- Consent, privacy notice and session-date prompt per language:
  -- {"en": {"consent_title": ..., "consent_body": ..., ...}, "fi": {...}}
  participant_texts jsonb not null default '{}'::jsonb
);

-- Who may create studies (the platform's customers). Not readable from the API.
create table public.researchers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text,
  added_at timestamptz not null default now()
);

-- A study's team.
create table public.study_researchers (
  study_id uuid not null references public.studies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'collaborator' check (role in ('owner', 'collaborator')),
  added_at timestamptz not null default now(),
  primary key (study_id, user_id)
);

create table public.surveys (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references public.studies(id),
  title text not null,
  description text,
  is_active boolean default true,
  created_at timestamptz default now(),
  -- 'scheduled' (sent by the protocol) or 'event' (the participant starts it)
  trigger_type text default 'scheduled' check (trigger_type in ('scheduled', 'event')),
  event_label text,
  -- {"fi": {"title": ..., "description": ...}}
  translations jsonb default '{}'::jsonb
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  question_type text not null check (question_type in ('multiple_choice', 'slider', 'open_text')),
  text text not null,
  -- multiple_choice: {"choices": [...], "allowMultiple": false}
  -- slider: {"min": 0, "max": 100}; open_text: {"is_instruction": true} for a text-only screen
  options jsonb,
  order_index integer not null default 0,
  -- {"fi": {"text": ..., "options": {"choices": [...]}}}
  translations jsonb default '{}'::jsonb
);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references public.studies(id),
  -- The participant's anonymous code; works as their sign-in on a new device.
  access_code text not null unique,
  auth_id uuid references auth.users(id) on delete set null,
  status text default 'active',
  language text default 'en',
  is_test boolean default false,
  push_token text,
  web_push_subscription jsonb,
  estimated_session_date date,
  actual_session_date date,
  created_at timestamptz default now()
);

-- When a survey is due for a participant. The push scheduler sends 'pending'
-- rows whose time has come and marks them 'sent'.
create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  survey_id uuid not null references public.surveys(id) on delete cascade,
  trigger_time timestamptz not null,
  status text default 'pending' check (status in ('pending', 'sent', 'completed', 'missed')),
  recurrence text default 'none' check (recurrence in ('none', 'hourly', 'daily', 'weekly', 'monthly')),
  recurrence_end timestamptz,
  window_start time,
  window_end time
);

-- One row per answer: {"value": number} for sliders, {"value": "option text"}
-- for choices (in the participant's language), {"value": "text"} for open text.
create table public.responses (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  survey_id uuid not null references public.surveys(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  schedule_id uuid references public.schedules(id) on delete set null,
  answer_value jsonb not null,
  created_at timestamptz default now(),
  constraint unique_schedule_question unique (schedule_id, question_id)
);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  sender_type text not null check (sender_type in ('researcher', 'participant')),
  text text not null,
  is_read boolean default false,
  created_at timestamptz default now()
);

-- A study's schedule, relative to each participant's session date.
create table public.study_protocols (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references public.studies(id) on delete cascade,
  survey_id uuid not null references public.surveys(id) on delete cascade,
  phase text not null check (phase in ('pre_intervention', 'post_intervention')),
  offset_days integer not null,
  -- Either a fixed time of day (UTC) or a random time between window_start and window_end.
  time_of_day time,
  window_start time,
  window_end time,
  recurrence text default 'none',
  recurrence_end_offset_days integer,
  created_at timestamptz default now()
);

create index idx_chat_participant_created on public.chat_messages (participant_id, created_at);
create index idx_participants_auth on public.participants (auth_id);
create index idx_participants_study on public.participants (study_id);
create index idx_questions_survey on public.questions (survey_id, order_index);
create index idx_responses_participant_created on public.responses (participant_id, created_at);
create index idx_responses_survey on public.responses (survey_id);
create index idx_schedules_participant_survey_status on public.schedules (participant_id, survey_id, status);
create index idx_schedules_pending_due on public.schedules (trigger_time) where status = 'pending';
create unique index idx_single_sent_schedule on public.schedules (participant_id, survey_id) where status = 'sent';
create index idx_protocols_study_phase on public.study_protocols (study_id, phase);
create index study_researchers_user_id_idx on public.study_researchers (user_id);
create index idx_surveys_study on public.surveys (study_id);

alter table public.studies enable row level security;
alter table public.researchers enable row level security;
alter table public.study_researchers enable row level security;
alter table public.surveys enable row level security;
alter table public.questions enable row level security;
alter table public.participants enable row level security;
alter table public.schedules enable row level security;
alter table public.responses enable row level security;
alter table public.chat_messages enable row level security;
alter table public.study_protocols enable row level security;

-- Access control and study administration --------------------------------------------

create function public.my_study_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select study_id from public.study_researchers where user_id = auth.uid();
$$;

create function public.my_owned_study_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select study_id from public.study_researchers where user_id = auth.uid() and role = 'owner';
$$;

create function public.my_study_participant_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id from public.participants p
  join public.study_researchers sr on sr.study_id = p.study_id
  where sr.user_id = auth.uid();
$$;

create function public.my_study_survey_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select s.id from public.surveys s
  join public.study_researchers sr on sr.study_id = s.study_id
  where sr.user_id = auth.uid();
$$;

create function public.my_participant_study_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select study_id from public.participants where auth_id = auth.uid();
$$;

create function public.my_participant_survey_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select s.id from public.surveys s
  join public.participants p on p.study_id = s.study_id
  where p.auth_id = auth.uid();
$$;

create function public.is_participant_researcher(p_participant_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.participants p
    join public.study_researchers sr on sr.study_id = p.study_id
    where p.id = p_participant_id and sr.user_id = auth.uid()
  );
$$;

create function public.survey_has_responses(p_survey_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.responses where survey_id = p_survey_id);
$$;

create function public.question_has_responses(p_question_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.responses where question_id = p_question_id);
$$;

create function public.participant_has_responses(p_participant_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.responses where participant_id = p_participant_id);
$$;

create function public.add_study_creator_as_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    insert into public.study_researchers (study_id, user_id, role)
    values (new.id, auth.uid(), 'owner')
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create function public.study_team(p_study_id uuid)
returns table (user_id uuid, email text, role text, added_at timestamptz)
language sql stable security definer set search_path = public as $$
  select sr.user_id, u.email::text, sr.role, sr.added_at
  from public.study_researchers sr
  join auth.users u on u.id = sr.user_id
  where sr.study_id = p_study_id
    and p_study_id in (select public.my_study_ids())
  order by (sr.role = 'owner') desc, u.email;
$$;

create function public.add_study_member(p_study_id uuid, p_email text, p_role text default 'collaborator')
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not exists (select 1 from public.my_owned_study_ids() s where s = p_study_id) then
    raise exception 'Only the study''s owners can change its team.';
  end if;
  if p_role not in ('owner', 'collaborator') then
    raise exception 'Role must be owner or collaborator.';
  end if;
  select id into v_user from auth.users
  where lower(email) = lower(trim(p_email)) and not coalesce(is_anonymous, false);
  if v_user is null then
    raise exception 'No dashboard account uses that email. Ask them to create one on the dashboard sign-in page first.';
  end if;
  insert into public.study_researchers (study_id, user_id, role)
  values (p_study_id, v_user, p_role)
  on conflict (study_id, user_id) do update set role = excluded.role;
end;
$$;

create function public.study_keeps_an_owner()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.studies where id = old.study_id)
     and not exists (select 1 from public.study_researchers where study_id = old.study_id and role = 'owner') then
    raise exception 'A study must keep at least one owner.';
  end if;
  return null;
end;
$$;

create function public.create_study(p_name text, p_clinic_code text)
returns table (id uuid, name text, clinic_code text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_code text := upper(trim(p_clinic_code));
  v_id uuid;
begin
  if not public.is_researcher() then
    raise exception 'Your account cannot create studies yet. Contact the platform administrator.';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'The study needs a name.';
  end if;
  if v_code !~ '^[A-Z0-9-]{5,40}$' then
    raise exception 'The clinic code must be 5 to 40 letters, digits or hyphens.';
  end if;
  if v_code ~ '^[0-9A-F]{6}$' then
    raise exception 'That code looks like a participant code. Use a longer code or include a hyphen, e.g. CLINIC-2027.';
  end if;
  if exists (select 1 from public.studies s where s.clinic_code = v_code)
     or exists (select 1 from public.participants p where p.access_code = v_code) then
    raise exception 'That clinic code is already in use. Choose another.';
  end if;

  insert into public.studies (name, clinic_code) values (trim(p_name), v_code) returning studies.id into v_id;
  -- The insert trigger adds auth.uid() as owner; make sure of it.
  insert into public.study_researchers (study_id, user_id, role)
  values (v_id, auth.uid(), 'owner') on conflict do nothing;

  return query select s.id, s.name, s.clinic_code from public.studies s where s.id = v_id;
end;
$$;

create function public.study_join_info(p_code text)
returns table (id uuid, name text, participant_texts jsonb)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.participant_texts from public.studies s where s.clinic_code = upper(trim(p_code));
$$;

-- Participant flow and scheduling ------------------------------------------------

create function public.is_researcher()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.researchers where user_id = auth.uid());
$$;

-- A new participant joins with a study's clinic code. Runs as the participant's
-- own anonymous account (auth.uid()).
create function public.register_anonymous_participant(clinic_code text, p_auth_id uuid, p_language text default 'en')
returns json language plpgsql security definer set search_path = public as $$
declare
  new_code text;
  v_study_id uuid;
begin
  if p_auth_id is distinct from auth.uid() then
    raise exception 'auth id must be the caller';
  end if;
  select id into v_study_id from public.studies where public.studies.clinic_code = register_anonymous_participant.clinic_code;
  if v_study_id is null then
    raise exception 'Invalid clinic code';
  end if;
  -- A unique six-character participant code
  loop
    new_code := upper(substr(md5(random()::text), 1, 6));
    begin
      insert into public.participants (access_code, auth_id, study_id, language)
      values (new_code, p_auth_id, v_study_id, p_language);
      exit;
    exception when unique_violation then
      -- try another code
    end;
  end loop;
  return json_build_object('participant_code', new_code, 'study_id', v_study_id);
end;
$$;

-- A returning participant signs in on a new device with their code.
create function public.link_anonymous_participant(p_access_code text, p_auth_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_participant_id uuid;
  v_language text;
begin
  if p_auth_id is distinct from auth.uid() then
    raise exception 'auth id must be the caller';
  end if;
  select id, language into v_participant_id, v_language
  from public.participants where access_code = p_access_code and status = 'active';
  if v_participant_id is null then
    raise exception 'Invalid or inactive access code';
  end if;
  update public.participants set auth_id = p_auth_id where id = v_participant_id;
  return json_build_object('participant_id', v_participant_id, 'language', v_language);
end;
$$;

create function public.set_web_push_subscription(p_participant_id uuid, p_subscription jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_participant_researcher(p_participant_id) and not exists (
    select 1 from public.participants where id = p_participant_id and auth_id = auth.uid()
  ) then
    raise exception 'caller does not own this participant';
  end if;
  -- One device, one participant: drop this subscription from anyone else.
  update public.participants set web_push_subscription = null
  where web_push_subscription = p_subscription and id != p_participant_id;
  update public.participants set web_push_subscription = p_subscription where id = p_participant_id;
end;
$$;

-- Schedules the study's pre-intervention protocol from the estimated session date.
create function public.schedule_pre_intervention(p_participant_id uuid, p_estimated_date date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_protocol record;
  v_start_date date;
  v_random_mins int;
  v_start_mins int;
  v_end_mins int;
  v_study_id uuid;
begin
  if not public.is_participant_researcher(p_participant_id) and not exists (
    select 1 from public.participants where id = p_participant_id and auth_id = auth.uid()
  ) then
    raise exception 'caller does not own this participant';
  end if;
  select study_id into v_study_id from public.participants where id = p_participant_id;
  update public.participants set estimated_session_date = p_estimated_date where id = p_participant_id;
  delete from public.schedules where participant_id = p_participant_id and status = 'pending';

  for v_protocol in select * from public.study_protocols where phase = 'pre_intervention' and study_id = v_study_id loop
    v_start_date := p_estimated_date + v_protocol.offset_days;
    if v_start_date < current_date then
      v_start_date := current_date;
    end if;

    if v_protocol.time_of_day is not null then
      if v_start_date = current_date and (v_start_date + v_protocol.time_of_day) < now() then
        insert into public.schedules (participant_id, survey_id, trigger_time, status, recurrence, recurrence_end)
        values (p_participant_id, v_protocol.survey_id, now(), 'pending', v_protocol.recurrence,
                case when v_protocol.recurrence_end_offset_days is not null then p_estimated_date + v_protocol.recurrence_end_offset_days end);
      else
        insert into public.schedules (participant_id, survey_id, trigger_time, status, recurrence, recurrence_end)
        values (p_participant_id, v_protocol.survey_id, v_start_date + v_protocol.time_of_day, 'pending', v_protocol.recurrence,
                case when v_protocol.recurrence_end_offset_days is not null then p_estimated_date + v_protocol.recurrence_end_offset_days end);
      end if;
    elsif v_protocol.window_start is not null and v_protocol.window_end is not null then
      v_start_mins := (extract(hour from v_protocol.window_start) * 60) + extract(minute from v_protocol.window_start);
      v_end_mins := (extract(hour from v_protocol.window_end) * 60) + extract(minute from v_protocol.window_end);
      v_random_mins := v_start_mins + floor(random() * (v_end_mins - v_start_mins + 1))::int;
      insert into public.schedules (participant_id, survey_id, trigger_time, status, recurrence, recurrence_end, window_start, window_end)
      values (p_participant_id, v_protocol.survey_id, v_start_date + (v_random_mins * interval '1 minute'), 'pending',
              v_protocol.recurrence,
              case when v_protocol.recurrence_end_offset_days is not null then p_estimated_date + v_protocol.recurrence_end_offset_days end,
              v_protocol.window_start, v_protocol.window_end);
    else
      insert into public.schedules (participant_id, survey_id, trigger_time, status, recurrence, recurrence_end)
      values (p_participant_id, v_protocol.survey_id, now(), 'pending', v_protocol.recurrence,
              case when v_protocol.recurrence_end_offset_days is not null then p_estimated_date + v_protocol.recurrence_end_offset_days end);
    end if;
  end loop;
end;
$$;

-- Records the actual session date and schedules the post-intervention protocol.
create function public.schedule_post_intervention(p_participant_id uuid, p_session_date timestamptz default current_timestamp)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_protocol record;
  v_start_date date;
  v_random_mins int;
  v_start_mins int;
  v_end_mins int;
  v_study_id uuid;
  v_actual_session_date date;
begin
  if not public.is_participant_researcher(p_participant_id) and not exists (
    select 1 from public.participants where id = p_participant_id and auth_id = auth.uid()
  ) then
    raise exception 'caller does not own this participant';
  end if;
  select study_id into v_study_id from public.participants where id = p_participant_id;
  v_actual_session_date := p_session_date::date;
  update public.participants set actual_session_date = v_actual_session_date where id = p_participant_id;
  delete from public.schedules where participant_id = p_participant_id and status = 'pending';

  for v_protocol in select * from public.study_protocols where phase = 'post_intervention' and study_id = v_study_id loop
    v_start_date := v_actual_session_date + v_protocol.offset_days;
    if v_start_date < current_date then
      v_start_date := current_date;
    end if;

    if v_protocol.time_of_day is not null then
      if v_start_date = current_date and (v_start_date + v_protocol.time_of_day) < now() then
        insert into public.schedules (participant_id, survey_id, trigger_time, status, recurrence, recurrence_end)
        values (p_participant_id, v_protocol.survey_id, now(), 'pending', v_protocol.recurrence,
                case when v_protocol.recurrence_end_offset_days is not null then v_actual_session_date + v_protocol.recurrence_end_offset_days end);
      else
        insert into public.schedules (participant_id, survey_id, trigger_time, status, recurrence, recurrence_end)
        values (p_participant_id, v_protocol.survey_id, v_start_date + v_protocol.time_of_day, 'pending', v_protocol.recurrence,
                case when v_protocol.recurrence_end_offset_days is not null then v_actual_session_date + v_protocol.recurrence_end_offset_days end);
      end if;
    elsif v_protocol.window_start is not null and v_protocol.window_end is not null then
      v_start_mins := (extract(hour from v_protocol.window_start) * 60) + extract(minute from v_protocol.window_start);
      v_end_mins := (extract(hour from v_protocol.window_end) * 60) + extract(minute from v_protocol.window_end);
      v_random_mins := v_start_mins + floor(random() * (v_end_mins - v_start_mins + 1))::int;
      insert into public.schedules (participant_id, survey_id, trigger_time, status, recurrence, recurrence_end, window_start, window_end)
      values (p_participant_id, v_protocol.survey_id, v_start_date + (v_random_mins * interval '1 minute'), 'pending',
              v_protocol.recurrence,
              case when v_protocol.recurrence_end_offset_days is not null then v_actual_session_date + v_protocol.recurrence_end_offset_days end,
              v_protocol.window_start, v_protocol.window_end);
    else
      insert into public.schedules (participant_id, survey_id, trigger_time, status, recurrence, recurrence_end)
      values (p_participant_id, v_protocol.survey_id, now(), 'pending', v_protocol.recurrence,
              case when v_protocol.recurrence_end_offset_days is not null then v_actual_session_date + v_protocol.recurrence_end_offset_days end);
    end if;
  end loop;
end;
$$;

-- When a recurring schedule is sent (by the push scheduler) or answered early,
-- queue the next one: same time of day, or a random time in its window.
create function public.handle_recurring_schedule()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  next_trigger timestamptz;
  random_mins int;
  start_mins int;
  end_mins int;
begin
  if ((new.status = 'sent' and old.status is distinct from 'sent') or
      (new.status = 'completed' and old.status = 'pending'))
     and new.recurrence is not null and new.recurrence != 'none' then

    next_trigger := new.trigger_time;
    -- Strictly in the future, so the scheduler never loops over past rows.
    while next_trigger <= current_timestamp loop
      case new.recurrence
        when 'hourly' then next_trigger := next_trigger + interval '1 hour';
        when 'daily' then next_trigger := next_trigger + interval '1 day';
        when 'weekly' then next_trigger := next_trigger + interval '1 week';
        when 'monthly' then next_trigger := next_trigger + interval '1 month';
        else exit;
      end case;
    end loop;

    if new.recurrence_end is not null and next_trigger > new.recurrence_end then
      return new;
    end if;

    if new.window_start is not null and new.window_end is not null then
      start_mins := (split_part(new.window_start::text, ':', 1)::int * 60) + split_part(new.window_start::text, ':', 2)::int;
      end_mins := (split_part(new.window_end::text, ':', 1)::int * 60) + split_part(new.window_end::text, ':', 2)::int;
      random_mins := start_mins + floor(random() * (end_mins - start_mins + 1))::int;
      next_trigger := date_trunc('day', next_trigger) + (random_mins * interval '1 minute');
    end if;

    while next_trigger <= current_timestamp loop
      case new.recurrence
        when 'hourly' then next_trigger := next_trigger + interval '1 hour';
        when 'daily' then next_trigger := next_trigger + interval '1 day';
        when 'weekly' then next_trigger := next_trigger + interval '1 week';
        when 'monthly' then next_trigger := next_trigger + interval '1 month';
        else exit;
      end case;
    end loop;

    insert into public.schedules (participant_id, survey_id, trigger_time, status, recurrence, recurrence_end, window_start, window_end)
    values (new.participant_id, new.survey_id, next_trigger, 'pending', new.recurrence, new.recurrence_end, new.window_start, new.window_end)
    on conflict do nothing;
  end if;
  return new;
end;
$$;

-- Triggers ------------------------------------------------------------------------

create trigger tr_handle_recurrence
after update of status on public.schedules
for each row execute function public.handle_recurring_schedule();

create trigger studies_add_creator_as_owner
after insert on public.studies
for each row execute function public.add_study_creator_as_owner();

create trigger study_researchers_keep_an_owner
after update or delete on public.study_researchers
for each row execute function public.study_keeps_an_owner();

-- Policies --------------------------------------------------------------------------
-- Researchers: through the my_study_*_ids() helpers (membership of the row's
-- study). Participants: their own rows through auth.uid().

-- studies (no delete policy: studies are not deleted through the API)
create policy "Researchers can read their studies" on public.studies
  for select to authenticated using (id in (select public.my_study_ids()));
create policy "Participants can read their study" on public.studies
  for select to authenticated using (id in (select public.my_participant_study_ids()));
create policy "Researchers can create studies" on public.studies
  for insert to authenticated with check (public.is_researcher());
create policy "Owners can update their studies" on public.studies
  for update to authenticated
  using (id in (select public.my_owned_study_ids()))
  with check (id in (select public.my_owned_study_ids()));

-- study_researchers
create policy "Members can read their study's team" on public.study_researchers
  for select to authenticated using (study_id in (select public.my_study_ids()));
create policy "Owners can add to their study's team" on public.study_researchers
  for insert to authenticated with check (study_id in (select public.my_owned_study_ids()));
create policy "Owners can change their study's team" on public.study_researchers
  for update to authenticated
  using (study_id in (select public.my_owned_study_ids()))
  with check (study_id in (select public.my_owned_study_ids()));
create policy "Owners can remove from their study's team" on public.study_researchers
  for delete to authenticated using (study_id in (select public.my_owned_study_ids()));

-- surveys (a survey with answers cannot be deleted: answers cascade from it)
create policy "Study members and participants can read surveys" on public.surveys
  for select using (study_id in (select public.my_study_ids()) or study_id in (select public.my_participant_study_ids()));
create policy "Researchers can insert surveys" on public.surveys
  for insert with check (study_id in (select public.my_study_ids()));
create policy "Researchers can update surveys" on public.surveys
  for update using (study_id in (select public.my_study_ids())) with check (study_id in (select public.my_study_ids()));
create policy "Researchers can delete surveys" on public.surveys
  for delete using (study_id in (select public.my_study_ids()) and not public.survey_has_responses(id));

-- questions
create policy "Study members and participants can read questions" on public.questions
  for select using (survey_id in (select public.my_study_survey_ids()) or survey_id in (select public.my_participant_survey_ids()));
create policy "Researchers can insert questions" on public.questions
  for insert with check (survey_id in (select public.my_study_survey_ids()));
create policy "Researchers can update questions" on public.questions
  for update using (survey_id in (select public.my_study_survey_ids())) with check (survey_id in (select public.my_study_survey_ids()));
create policy "Researchers can delete questions" on public.questions
  for delete using (survey_id in (select public.my_study_survey_ids()) and not public.question_has_responses(id));

-- study_protocols
create policy "Researchers can read study_protocols" on public.study_protocols
  for select using (study_id in (select public.my_study_ids()));
create policy "Researchers can insert study_protocols" on public.study_protocols
  for insert with check (study_id in (select public.my_study_ids()));
create policy "Researchers can update study_protocols" on public.study_protocols
  for update using (study_id in (select public.my_study_ids())) with check (study_id in (select public.my_study_ids()));
create policy "Researchers can delete study_protocols" on public.study_protocols
  for delete using (study_id in (select public.my_study_ids()));

-- participants (deleting one deletes their answers: only test participants or
-- participants without answers)
create policy "Participants can read own data" on public.participants
  for select using (auth_id = auth.uid());
create policy "Participants can update own data" on public.participants
  for update using (auth_id = auth.uid())
  with check (auth_id = auth.uid() and study_id in (select public.my_participant_study_ids()));
create policy "Researchers can read participants" on public.participants
  for select using (study_id in (select public.my_study_ids()));
create policy "Researchers can insert participants" on public.participants
  for insert with check (study_id in (select public.my_study_ids()));
create policy "Researchers can update participants" on public.participants
  for update using (study_id in (select public.my_study_ids())) with check (study_id in (select public.my_study_ids()));
create policy "Researchers can delete participants" on public.participants
  for delete using (study_id in (select public.my_study_ids())
                    and (coalesce(is_test, false) or not public.participant_has_responses(id)));

-- responses (no delete policy: answers are not deleted through the API)
create policy "Participants can read own responses" on public.responses
  for select using (participant_id in (select id from public.participants where auth_id = auth.uid()));
create policy "Participants can insert own responses" on public.responses
  for insert with check (participant_id in (select id from public.participants where auth_id = auth.uid()));
create policy "Participants can update own responses" on public.responses
  for update using (participant_id in (select id from public.participants where auth_id = auth.uid()));
create policy "Researchers can read responses" on public.responses
  for select using (participant_id in (select public.my_study_participant_ids()));

-- schedules
create policy "Participants can read own schedules" on public.schedules
  for select using (participant_id in (select id from public.participants where auth_id = auth.uid()));
create policy "Participants can update own schedules" on public.schedules
  for update using (participant_id in (select id from public.participants where auth_id = auth.uid()));
create policy "Researchers can read schedules" on public.schedules
  for select using (participant_id in (select public.my_study_participant_ids()));
create policy "Researchers can insert schedules" on public.schedules
  for insert with check (participant_id in (select public.my_study_participant_ids()));
create policy "Researchers can update schedules" on public.schedules
  for update using (participant_id in (select public.my_study_participant_ids()))
  with check (participant_id in (select public.my_study_participant_ids()));
create policy "Researchers can delete schedules" on public.schedules
  for delete using (participant_id in (select public.my_study_participant_ids()));

-- chat_messages
create policy "Participants can read own chat" on public.chat_messages
  for select using (participant_id in (select id from public.participants where auth_id = auth.uid()));
create policy "Participants can insert own chat" on public.chat_messages
  for insert with check (participant_id in (select id from public.participants where auth_id = auth.uid()));
create policy "Researchers can read chat_messages" on public.chat_messages
  for select using (participant_id in (select public.my_study_participant_ids()));
create policy "Researchers can insert chat_messages" on public.chat_messages
  for insert with check (participant_id in (select public.my_study_participant_ids()));
create policy "Researchers can update chat_messages" on public.chat_messages
  for update using (participant_id in (select public.my_study_participant_ids()))
  with check (participant_id in (select public.my_study_participant_ids()));

-- Grants ----------------------------------------------------------------------------
-- Supabase grants table access to the API roles by default; RLS above decides
-- which rows. Functions are closed by default and opened one by one.

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;

revoke all on all functions in schema public from public;
grant execute on function
  public.is_researcher(),
  public.my_study_ids(),
  public.my_owned_study_ids(),
  public.my_study_participant_ids(),
  public.my_study_survey_ids(),
  public.my_participant_study_ids(),
  public.my_participant_survey_ids(),
  public.is_participant_researcher(uuid),
  public.survey_has_responses(uuid),
  public.question_has_responses(uuid),
  public.participant_has_responses(uuid),
  public.study_join_info(text),
  public.register_anonymous_participant(text, uuid, text),
  public.link_anonymous_participant(text, uuid),
  public.set_web_push_subscription(uuid, jsonb),
  public.schedule_pre_intervention(uuid, date),
  public.schedule_post_intervention(uuid, timestamptz)
to anon, authenticated;
grant execute on function
  public.create_study(text, text),
  public.study_team(uuid),
  public.add_study_member(uuid, text, text)
to authenticated;

-- Researchers see new chat messages live (Supabase Realtime), where available.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;
