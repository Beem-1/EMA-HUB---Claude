-- GDPR tools for study owners: erase one participant's data on request, and
-- close a study (no new participants, no more notifications) with a date
-- after which all its participant data is deleted.

-- Schedules can be cancelled: the push scheduler marks duplicates as
-- cancelled, and closing a study cancels everything still pending.
alter table public.schedules drop constraint schedules_status_check;
alter table public.schedules add constraint schedules_status_check
  check (status in ('pending', 'sent', 'completed', 'missed', 'cancelled'));

alter table public.studies
  add column closed_at timestamptz,
  add column delete_data_after date,
  add column data_deleted_at timestamptz;

comment on column public.studies.closed_at is 'Set by close_study(): no new participants, answers or notifications.';
comment on column public.studies.delete_data_after is 'purge_closed_studies() deletes all participant data of a closed study on or after this date.';
comment on column public.studies.data_deleted_at is 'When purge_closed_studies() deleted the participant data.';

-- A record that an erasure happened, without anything that identifies the
-- participant.
create table public.participant_erasures (
  id bigint generated always as identity primary key,
  study_id uuid not null references public.studies(id) on delete cascade,
  erased_at timestamptz not null default now(),
  erased_by uuid references auth.users(id) on delete set null,
  answers_deleted integer not null,
  reason text
);
alter table public.participant_erasures enable row level security;
create policy "Members can read their study's erasures" on public.participant_erasures
  for select to authenticated using (study_id in (select public.my_study_ids()));
grant select on public.participant_erasures to authenticated;

-- Erase one participant: their row, answers, schedules and chat. Only the
-- study's owners, and only by typing the participant's code, so it cannot
-- happen by accident. Returns the number of answers deleted.
create function public.erase_participant(p_participant_id uuid, p_access_code text, p_reason text default null)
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
  delete from public.participants where id = p_participant_id;  -- answers, schedules and chat cascade
  insert into public.participant_erasures (study_id, erased_by, answers_deleted, reason)
  values (v_study, auth.uid(), v_answers, nullif(trim(p_reason), ''));
  return v_answers;
end;
$$;

-- Close a study, or change the deletion date of a closed one.
create function public.close_study(p_study_id uuid, p_delete_data_after date)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.my_owned_study_ids() s where s = p_study_id) then
    raise exception 'Only the study''s owners can close it.';
  end if;
  if p_delete_data_after is null or p_delete_data_after < current_date then
    raise exception 'Choose a date, today or later, after which the participant data is deleted.';
  end if;
  update public.studies
  set closed_at = coalesce(closed_at, now()), delete_data_after = p_delete_data_after
  where id = p_study_id and data_deleted_at is null;
  if not found then
    raise exception 'This study''s data has already been deleted.';
  end if;
  update public.schedules set status = 'cancelled'
  where status = 'pending'
    and participant_id in (select id from public.participants where study_id = p_study_id);
end;
$$;

-- Open a closed study again (before its data is deleted). Cancelled
-- schedules stay cancelled; participants are rescheduled when they next set
-- their session date.
create function public.reopen_study(p_study_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.my_owned_study_ids() s where s = p_study_id) then
    raise exception 'Only the study''s owners can reopen it.';
  end if;
  update public.studies set closed_at = null, delete_data_after = null
  where id = p_study_id and data_deleted_at is null;
  if not found then
    raise exception 'This study''s data has already been deleted; it cannot be reopened.';
  end if;
end;
$$;

-- Deletes the participant data of closed studies whose date has come. Run it
-- daily with pg_cron (see README); not callable from the API.
create function public.purge_closed_studies()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_study record;
  v_count integer := 0;
begin
  for v_study in
    select id from public.studies
    where closed_at is not null and delete_data_after <= current_date and data_deleted_at is null
  loop
    delete from public.participants where study_id = v_study.id;  -- answers, schedules and chat cascade
    update public.studies set data_deleted_at = now() where id = v_study.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- A closed study takes no new participants and no new answers.
create or replace function public.study_join_info(p_code text)
returns table (id uuid, name text, participant_texts jsonb)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.participant_texts from public.studies s
  where s.clinic_code = upper(trim(p_code)) and s.closed_at is null;
$$;

create function public.refuse_answers_to_closed_study()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from public.participants p join public.studies s on s.id = p.study_id
    where p.id = new.participant_id and s.closed_at is not null
  ) then
    raise exception 'This study is closed and no longer takes answers.';
  end if;
  return new;
end;
$$;
create trigger responses_refuse_closed_study
before insert on public.responses
for each row execute function public.refuse_answers_to_closed_study();

create or replace function public.register_anonymous_participant(clinic_code text, p_auth_id uuid, p_language text default 'en')
returns json language plpgsql security definer set search_path = public as $$
declare
  new_code text;
  v_study_id uuid;
begin
  if p_auth_id is distinct from auth.uid() then
    raise exception 'auth id must be the caller';
  end if;
  select id into v_study_id from public.studies
  where public.studies.clinic_code = register_anonymous_participant.clinic_code and closed_at is null;
  if v_study_id is null then
    raise exception 'Invalid clinic code';
  end if;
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

revoke all on function public.erase_participant(uuid, text, text) from public;
revoke all on function public.close_study(uuid, date) from public;
revoke all on function public.reopen_study(uuid) from public;
revoke all on function public.purge_closed_studies() from public;
revoke all on function public.refuse_answers_to_closed_study() from public;
grant execute on function public.erase_participant(uuid, text, text) to authenticated;
grant execute on function public.close_study(uuid, date) to authenticated;
grant execute on function public.reopen_study(uuid) to authenticated;
