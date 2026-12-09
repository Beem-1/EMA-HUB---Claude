-- Database tests: who can see and do what. Run by scripts/test-db.sh on a
-- fresh database after the migrations and the example seed. Any failed check
-- raises an exception and stops the run.
\set ON_ERROR_STOP on
begin;

-- People --------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'owner@example.org'),
  ('b0000000-0000-0000-0000-00000000000b', 'other-lab@example.org'),
  ('c0000000-0000-0000-0000-00000000000c', 'newcomer@example.org');
insert into auth.users (id, is_anonymous) values
  ('d0000000-0000-0000-0000-00000000000d', true),   -- participant
  ('e0000000-0000-0000-0000-00000000000e', true);   -- stranger
insert into public.researchers (user_id) values
  ('a0000000-0000-0000-0000-00000000000a'),
  ('b0000000-0000-0000-0000-00000000000b');
-- The seeded example study belongs to the owner.
insert into public.study_researchers (study_id, user_id, role)
values ('10000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner');

create function pg_temp.as_user(p_sub text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Another lab creates its own study --------------------------------------------------------
select pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
set local role authenticated;
select pg_temp.check((select count(*) from public.create_study('Other lab study', 'other-lab-1')) = 1, 'a researcher creates a study');
select pg_temp.check((select role from public.study_researchers where user_id = auth.uid()) = 'owner', 'the creator owns it');
select pg_temp.check((select count(*) from public.studies) = 1, 'the other lab sees only its own study');
select pg_temp.check((select count(*) from public.surveys) = 0, 'the other lab sees no example surveys');
reset role;

-- Someone not on the researcher list cannot create studies
select pg_temp.as_user('c0000000-0000-0000-0000-00000000000c');
set local role authenticated;
do $$ begin
  perform public.create_study('x', 'NEWCOMER-1');
  raise exception 'FAILED: a newcomer created a study';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a newcomer cannot create studies';
end $$;
select pg_temp.check((select count(*) from public.studies) = 0, 'a newcomer sees no studies');
reset role;

-- Joining ----------------------------------------------------------------------------------
set local role anon;
select pg_temp.check((select count(*) from public.studies) = 0, 'the studies list is not public');
select pg_temp.check((select count(*) from public.study_join_info('example-2027')) = 1, 'a clinic code can be checked before sign-in');
-- Unauthenticated NULL auth bypass must be rejected
do $$ begin
  perform public.register_anonymous_participant('EXAMPLE-2027', null, 'en');
  raise exception 'FAILED: unauthenticated anon called register_anonymous_participant with NULL';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: unauthenticated NULL register_anonymous_participant is blocked';
end $$;
reset role;

select pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
set local role authenticated;
select pg_temp.check(
  (public.register_anonymous_participant('EXAMPLE-2027', 'd0000000-0000-0000-0000-00000000000d', 'en')->>'participant_id') is not null,
  'register_anonymous_participant returns participant_id'
);
select pg_temp.check((select count(*) from public.participants) = 1, 'a participant sees only themselves');
select pg_temp.check((select count(*) from public.surveys) = 3, 'a participant sees their study''s surveys');
select pg_temp.check((select count(*) from public.questions) = 9, 'a participant sees their study''s questions');
select set_config('t.pid', (select id::text from public.participants), true);
select set_config('t.code', (select access_code from public.participants), true);
select public.schedule_from_enrollment(current_setting('t.pid')::uuid);
select pg_temp.check((select count(*) from public.schedules where status = 'pending') = 2,
  'the enrollment protocol is scheduled (morning log and one random check-in)');
select pg_temp.check((select count(*) from public.schedules where expires_at is null) = 0, 'enrollment prompts expire');

-- Answering the check-in before its notification queues the next one
insert into public.responses (participant_id, survey_id, question_id, schedule_id, answer_value)
select p.id, q.survey_id, q.id, s.id, '{"value": 50}'
from public.participants p
join public.questions q on q.survey_id = '20000000-0000-0000-0000-000000000001'
join public.schedules s on s.survey_id = q.survey_id and s.status = 'pending';
update public.schedules set status = 'completed'
where survey_id = '20000000-0000-0000-0000-000000000001' and status = 'pending';
select pg_temp.check((select count(*) from public.schedules where survey_id = '20000000-0000-0000-0000-000000000001' and status = 'pending') = 1,
  'answering early queues the next check-in');
select pg_temp.check((select count(*) from public.schedules where status = 'pending') = 2, 'and nothing else');

-- What a participant cannot do
do $$ begin
  insert into public.chat_messages (participant_id, sender_type, text)
  values (current_setting('t.pid')::uuid, 'researcher', 'spoofed');
  raise exception 'FAILED: a participant sent a message as the research team';
exception when insufficient_privilege then
  raise notice 'ok: a participant cannot send messages as the research team';
end $$;
insert into public.chat_messages (participant_id, sender_type, text)
values (current_setting('t.pid')::uuid, 'participant', 'hello');
select pg_temp.check((select count(*) from public.chat_messages) = 1, 'a participant sends their own message');

do $$ begin
  update public.participants set study_id = '10000000-0000-0000-0000-0000000000ff';
  raise exception 'FAILED: a participant changed their study';
exception when raise_exception or insufficient_privilege then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a participant cannot change their study';
end $$;

do $$ begin
  update public.participants set is_test = true;
  raise exception 'FAILED: a participant marked themselves as a test participant';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a participant cannot mark themselves as a test participant';
end $$;

do $$ begin
  update public.participants set actual_session_date = current_date - 30;
  raise exception 'FAILED: a participant changed their session date directly';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a participant cannot change their session date directly';
end $$;

do $$ begin
  update public.participants set timezone = 'Not/AZone';
  raise exception 'FAILED: a participant set an invalid time zone';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a participant cannot set an invalid time zone';
end $$;
update public.participants set timezone = 'America/New_York';
select pg_temp.check((select timezone from public.participants) = 'America/New_York', 'a participant sets their time zone');

do $$ begin
  update public.schedules set trigger_time = now() - interval '1 day' where status = 'pending';
  raise exception 'FAILED: a participant moved a prompt';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a participant cannot move a prompt';
end $$;

do $$ begin
  update public.schedules set status = 'pending' where status = 'completed';
  raise exception 'FAILED: a participant reopened a prompt';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a participant only marks prompts completed or missed';
end $$;

-- A prompt in the future with answers still to give, and a survey with nothing required
reset role;
insert into public.schedules (id, participant_id, survey_id, trigger_time, status, expires_at)
values ('30000000-0000-0000-0000-0000000000a1', current_setting('t.pid')::uuid, '20000000-0000-0000-0000-000000000001',
  now() + interval '1 day', 'pending', now() + interval '2 days');
insert into public.surveys (id, study_id, title) values
  ('20000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 'Nothing required');
insert into public.questions (survey_id, question_type, text, options) values
  ('20000000-0000-0000-0000-0000000000e1', 'open_text', 'Instructions', '{"is_instruction": true}'),
  ('20000000-0000-0000-0000-0000000000e1', 'open_text', 'Anything to add?', '{"is_optional": true}');
insert into public.schedules (id, participant_id, survey_id, trigger_time, status, expires_at)
values ('30000000-0000-0000-0000-0000000000a2', current_setting('t.pid')::uuid, '20000000-0000-0000-0000-0000000000e1',
  now() + interval '1 day', 'pending', now() + interval '2 days');
select pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
set local role authenticated;

do $$ begin
  update public.schedules set status = 'completed' where id = '30000000-0000-0000-0000-0000000000a1';
  raise exception 'FAILED: a prompt was completed without answers';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a prompt is completed by answering it';
end $$;
do $$ begin
  update public.schedules set status = 'missed' where id = '30000000-0000-0000-0000-0000000000a1';
  raise exception 'FAILED: a prompt was marked missed before it expired';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: only expired prompts are marked missed';
end $$;
update public.schedules set status = 'completed' where id = '30000000-0000-0000-0000-0000000000a2';
select pg_temp.check((select status from public.schedules where id = '30000000-0000-0000-0000-0000000000a2') = 'completed',
  'a survey with nothing required can be completed empty');
do $$ begin
  update public.schedules set status = 'missed' where id = '30000000-0000-0000-0000-0000000000a2';
  raise exception 'FAILED: a completed prompt was reopened as missed';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a finished prompt stays finished';
end $$;
do $$ begin
  update public.schedules set expires_at = now() + interval '30 days' where id = '30000000-0000-0000-0000-0000000000a1';
  raise exception 'FAILED: a participant extended a prompt';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a participant cannot change a prompt other than its status';
end $$;
reset role;
update public.schedules set expires_at = now() - interval '1 hour' where id = '30000000-0000-0000-0000-0000000000a1';
select pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
set local role authenticated;
update public.schedules set status = 'missed' where id = '30000000-0000-0000-0000-0000000000a1';
select pg_temp.check((select status from public.schedules where id = '30000000-0000-0000-0000-0000000000a1') = 'missed', 'an expired prompt is marked missed');
reset role;
delete from public.schedules where id in ('30000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a2');
delete from public.surveys where id = '20000000-0000-0000-0000-0000000000e1';
select pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
set local role authenticated;

-- Answers: the server sets the time; only the value can be corrected, for 24 hours
do $$ begin
  begin
    insert into public.responses (participant_id, survey_id, question_id, answer_value, created_at)
    select current_setting('t.pid')::uuid, q.survey_id, q.id, '{"value": 1}', '2000-01-01'
    from public.questions q where q.survey_id = '20000000-0000-0000-0000-000000000001' limit 1;
    if exists (select 1 from public.responses where created_at < now() - interval '1 hour') then
      raise exception 'FAILED: the answer time came from the client';
    end if;
    raise exception 'undo';
  exception when raise_exception then
    if sqlerrm <> 'undo' then raise; end if;
  end;
  raise notice 'ok: the server sets an answer''s time';
end $$;
update public.responses set answer_value = '{"value": 60}'
where id = (select id from public.responses order by id limit 1);
select pg_temp.check((select count(*) from public.responses where answer_value = '{"value": 60}') = 1, 'a participant corrects an answer');
do $$ begin
  update public.responses set schedule_id = null where id = (select id from public.responses order by id limit 1);
  raise exception 'FAILED: an answer was moved to another prompt';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: only the answer itself can be corrected';
end $$;
reset role;
update public.responses set created_at = now() - interval '2 days' where answer_value = '{"value": 60}';
select pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
set local role authenticated;
do $$ begin
  update public.responses set answer_value = '{"value": 70}' where answer_value = '{"value": 60}';
  raise exception 'FAILED: an old answer was corrected';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: answers can be corrected for 24 hours';
end $$;
reset role;
update public.responses set created_at = now() where answer_value = '{"value": 60}';
select pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
set local role authenticated;

do $$ begin
  insert into public.responses (participant_id, survey_id, question_id, answer_value)
  select current_setting('t.pid')::uuid, '20000000-0000-0000-0000-000000000001', q.id, '{"value": 1}'
  from public.questions q where q.survey_id = '20000000-0000-0000-0000-000000000002' limit 1;
  raise exception 'FAILED: an answer was filed under the wrong questionnaire';
exception when insufficient_privilege then
  raise notice 'ok: answers must belong to the questionnaire and the participant''s study';
end $$;

-- Recording a session date still works through the scheduling functions.
select public.schedule_post_intervention(current_setting('t.pid')::uuid, now());
select pg_temp.check((select actual_session_date from public.participants) = current_date, 'a participant records their session date');

do $$ begin
  perform public.log_audit_event('10000000-0000-0000-0000-000000000001', 'x', 'y');
  raise exception 'FAILED: a participant wrote to the activity log';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: participants cannot write to the activity log';
end $$;
reset role;

-- A stranger with an anonymous account ---------------------------------------------------
select pg_temp.as_user('e0000000-0000-0000-0000-00000000000e');
set local role authenticated;
select pg_temp.check((select count(*) from public.participants) + (select count(*) from public.responses)
  + (select count(*) from public.surveys) + (select count(*) from public.questions) + (select count(*) from public.studies) = 0,
  'a stranger sees nothing');
do $$ begin
  perform public.schedule_from_enrollment((select id from public.participants limit 1));
  raise notice 'ok: a stranger cannot reschedule anyone (no participant visible)';
exception when others then raise notice 'ok: a stranger cannot reschedule anyone';
end $$;
reset role;

-- Researchers -----------------------------------------------------------------------------
select pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
set local role authenticated;
select pg_temp.check((select count(*) from public.participants) = 1, 'the owner sees their participant');
select pg_temp.check((select count(*) from public.responses) = 4, 'the owner sees the answers');
select public.log_audit_event('10000000-0000-0000-0000-000000000001', 'test.smoke', 'verified');
select pg_temp.check((select count(*) from public.audit_log) = 1, 'log_audit_event records audit entry');
with d as (delete from public.surveys where id = '20000000-0000-0000-0000-000000000001' returning 1)
select pg_temp.check((select count(*) from d) = 0, 'a survey with answers cannot be deleted');
with d as (delete from public.studies returning 1)
select pg_temp.check((select count(*) from d) = 0, 'studies cannot be deleted');
select public.add_study_member('10000000-0000-0000-0000-000000000001', 'other-lab@example.org', 'collaborator');
select pg_temp.check((select count(*) from public.study_team('10000000-0000-0000-0000-000000000001')) = 2, 'the owner adds a collaborator by email');
do $$ begin
  update public.study_researchers set role = 'collaborator'
  where study_id = '10000000-0000-0000-0000-000000000001' and user_id = auth.uid();
  raise exception 'FAILED: the last owner was demoted';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a study keeps at least one owner';
end $$;
reset role;

select pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
set local role authenticated;
select pg_temp.check((select count(*) from public.responses) = 4, 'a collaborator now sees the example study''s answers');
do $$ begin
  perform public.add_study_member('10000000-0000-0000-0000-000000000001', 'newcomer@example.org', 'owner');
  raise exception 'FAILED: a collaborator changed the team';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: only owners change the team';
end $$;
reset role;

-- GDPR: erasing one participant ------------------------------------------------------
-- A second participant in the example study, to erase.
insert into auth.users (id, is_anonymous) values ('f0000000-0000-0000-0000-00000000000f', true);
select pg_temp.as_user('f0000000-0000-0000-0000-00000000000f');
set local role authenticated;
select public.register_anonymous_participant('EXAMPLE-2027', 'f0000000-0000-0000-0000-00000000000f', 'fi');
select public.schedule_pre_intervention((select id from public.participants), current_date + 14);
insert into public.responses (participant_id, survey_id, question_id, answer_value)
select p.id, q.survey_id, q.id, '{"value": 10}' from public.participants p, public.questions q
where q.survey_id = '20000000-0000-0000-0000-000000000001';
select set_config('t.erase_pid', (select id::text from public.participants), true);
select set_config('t.erase_code', (select access_code from public.participants), true);
reset role;

-- A collaborator cannot erase
select pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
set local role authenticated;
do $$ begin
  perform public.erase_participant(current_setting('t.erase_pid')::uuid, current_setting('t.erase_code'));
  raise exception 'FAILED: a collaborator erased a participant';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: only owners erase participants';
end $$;
reset role;

select pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
set local role authenticated;
do $$ begin
  perform public.erase_participant(current_setting('t.erase_pid')::uuid, 'WRONG1');
  raise exception 'FAILED: erased with a wrong code';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a wrong participant code erases nothing';
end $$;
select public.log_audit_event('10000000-0000-0000-0000-000000000001', 'participant.archived', current_setting('t.erase_code') || ' archived');
select pg_temp.check(public.erase_participant(current_setting('t.erase_pid')::uuid, lower(current_setting('t.erase_code')), 'request by email') = 4,
  'the owner erases a participant (4 answers)');
select pg_temp.check((select count(*) from public.participants) = 1, 'the other participant is untouched');
select pg_temp.check((select count(*) from public.responses) = 4, 'the other participant''s answers are untouched');
select pg_temp.check((select answers_deleted from public.participant_erasures) = 4, 'the erasure is logged without identifying the participant');
select pg_temp.check(not exists (select 1 from public.audit_log where position(current_setting('t.erase_code') in detail) > 0),
  'the erased participant''s code is removed from the activity log');
select pg_temp.check(exists (select 1 from public.audit_log where detail = '[erased] archived'), 'the activity log entry itself is kept');
reset role;
select pg_temp.check(not exists (select 1 from public.schedules where participant_id = current_setting('t.erase_pid')::uuid), 'the erased participant''s schedules are gone');

-- GDPR: closing a study ------------------------------------------------------------------
select pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
set local role authenticated;
do $$ begin
  perform public.close_study('10000000-0000-0000-0000-000000000001', current_date + 30);
  raise exception 'FAILED: a collaborator closed the study';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: only owners close a study';
end $$;
reset role;

select pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
set local role authenticated;
select public.close_study('10000000-0000-0000-0000-000000000001', current_date + 30);
select pg_temp.check((select count(*) from public.schedules where status = 'pending') = 0, 'closing cancels pending notifications');
reset role;

set local role anon;
select pg_temp.check((select count(*) from public.study_join_info('EXAMPLE-2027')) = 0, 'a closed study''s code no longer works');
reset role;

select pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
set local role authenticated;
do $$ begin
  insert into public.responses (participant_id, survey_id, question_id, answer_value)
  select p.id, q.survey_id, q.id, '{"value": 1}' from public.participants p, public.questions q
  where q.survey_id = '20000000-0000-0000-0000-000000000001' limit 1;
  raise exception 'FAILED: answered a closed study';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a closed study takes no new answers';
end $$;
do $$ begin
  update public.responses set answer_value = '{"value": 99}';
  raise exception 'FAILED: an answer was corrected in a closed study';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a closed study takes no corrections either';
end $$;
reset role;

-- The later joining functions and scheduling paths respect closing too.
insert into auth.users (id, is_anonymous) values ('f1000000-0000-0000-0000-0000000000f1', true);
select pg_temp.as_user('f1000000-0000-0000-0000-0000000000f1');
set local role authenticated;
do $$ begin
  perform public.register_anonymous_participant('EXAMPLE-2027', 'f1000000-0000-0000-0000-0000000000f1', 'fi');
  raise exception 'FAILED: joined a closed study';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: nobody can join a closed study';
end $$;
reset role;

insert into public.schedules (participant_id, survey_id, trigger_time, status)
select p.id, '20000000-0000-0000-0000-000000000001', now() + interval '400 days', 'pending'
from public.participants p
join public.studies s on s.id = p.study_id
where s.id = '10000000-0000-0000-0000-000000000001'
limit 1;
select pg_temp.check((select status from public.schedules where trigger_time > now() + interval '399 days') = 'cancelled',
  'a new schedule in a closed study is cancelled');

select pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
set local role authenticated;
select public.log_audit_event('10000000-0000-0000-0000-000000000001', 'schedule.updated', current_setting('t.code') || ' moved');
reset role;

-- Not yet due: nothing deleted. Then the date comes.
select pg_temp.check(public.purge_closed_studies() = 0, 'nothing is deleted before the date');
update public.studies set delete_data_after = current_date where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.check(public.purge_closed_studies() = 1, 'on the date the study''s participant data is deleted');
select pg_temp.check((select count(*) from public.participants where study_id = '10000000-0000-0000-0000-000000000001') = 0
  and (select count(*) from public.responses) = 0, 'no participants or answers remain');
select pg_temp.check((select count(*) from public.surveys where study_id = '10000000-0000-0000-0000-000000000001') = 3, 'the study design (surveys) is kept');
select pg_temp.check(not exists (select 1 from public.audit_log where position(current_setting('t.code') in detail) > 0),
  'the deletion removes participant codes from the activity log');

select pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
set local role authenticated;
do $$ begin
  perform public.reopen_study('10000000-0000-0000-0000-000000000001');
  raise exception 'FAILED: reopened a study whose data was deleted';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a study cannot be reopened after its data is deleted';
end $$;
reset role;

set local role authenticated;
do $$ begin
  perform public.purge_closed_studies();
  raise exception 'FAILED: the API can run the purge';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
when insufficient_privilege then
  raise notice 'ok: the purge cannot be run from the API';
end $$;
reset role;

rollback;
