-- Database tests: who can see and do what. Run by scripts/test-db.sh on a
-- fresh database after the migrations and the example seed. Any failed check
-- raises an exception and stops the run.
\set ON_ERROR_STOP on
begin;

-- People --------------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values
  ('a0000000-0000-0000-0000-00000000000a', 'owner@example.org', now()),
  ('b0000000-0000-0000-0000-00000000000b', 'other-lab@example.org', now()),
  ('a1000000-0000-0000-0000-0000000000a1', 'pi@example.org', now()),
  ('c0000000-0000-0000-0000-00000000000c', 'newcomer@example.org', null);  -- never confirmed the email
insert into auth.users (id, is_anonymous) values
  ('d0000000-0000-0000-0000-00000000000d', true),   -- participant
  ('e0000000-0000-0000-0000-00000000000e', true);   -- stranger
insert into public.researchers (user_id) values
  ('a0000000-0000-0000-0000-00000000000a'),
  ('b0000000-0000-0000-0000-00000000000b');
-- The seeded example study belongs to the owner.
insert into public.study_researchers (study_id, user_id, role)
values ('10000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner');

-- Signed in with the second step (aal2), as researchers must be to see data.
create function pg_temp.as_user(p_sub text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
$$;
-- Signed in with the password only.
create function pg_temp.as_user_aal1(p_sub text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Function privileges ----------------------------------------------------------------
-- Only the functions the apps call (and the RLS helpers) are open to the API
-- roles. Everything else, such as the purge and the trigger functions, is closed.
select pg_temp.check(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and has_function_privilege('anon', p.oid, 'execute')
    and p.proname not in ('study_join_info', 'is_researcher', 'my_study_ids', 'my_owned_study_ids',
      'my_study_participant_ids', 'my_study_survey_ids', 'my_participant_study_ids',
      'my_participant_survey_ids', 'is_participant_researcher')
), 'anon can run only the joining check and the RLS helpers');
select pg_temp.check(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and has_function_privilege('authenticated', p.oid, 'execute')
    and (p.proname like 'purge%' or p.proname like 'guard%' or p.proname like 'refuse%'
      or p.proname like 'cancel%' or p.proname like 'handle%' or p.proname like 'new_participant%'
      or p.proname in ('add_study_creator_as_owner', 'study_keeps_an_owner'))
), 'no API role can run the purge, code generator or trigger functions');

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
select set_config('t.other_study', (select id::text from public.studies where clinic_code = 'OTHER-LAB-1'), true);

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
-- 10 characters without look-alikes (no 0/O, 1/I/L), shown as two groups of five.
select pg_temp.check((select access_code from public.participants) ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$',
  'participant codes are long and unambiguous');
select set_config('t.d_code', (select access_code from public.participants), true);
select pg_temp.check((select count(*) from public.surveys) = 3, 'a participant sees their study''s surveys');
select pg_temp.check((select count(*) from public.questions) = 9, 'a participant sees their study''s questions');
select public.schedule_from_enrollment((select id from public.participants));
select pg_temp.check((select count(*) from public.schedules) >= 2, 'the enrollment protocol is scheduled');

-- Answering the daily check queues the next one
select set_config('t.daily', (select id::text from public.schedules
  where survey_id = '20000000-0000-0000-0000-000000000001' and status = 'pending'
  order by trigger_time limit 1), true);
select set_config('t.other_schedule', (select id::text from public.schedules
  where id <> current_setting('t.daily')::uuid and status = 'pending'
  order by trigger_time limit 1), true);
-- A participant cannot mark a schedule done without answering it, nor move it.
do $$ begin
  update public.schedules set status = 'completed' where id = current_setting('t.other_schedule')::uuid;
  raise exception 'FAILED: completed a schedule without answers';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a schedule is completed only with answers';
end $$;
do $$ begin
  update public.schedules set status = 'missed' where id = current_setting('t.other_schedule')::uuid;
  raise exception 'FAILED: marked a schedule that has not expired as missed';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: only expired schedules can be marked missed';
end $$;
do $$ begin
  update public.schedules set trigger_time = now() - interval '1 day' where id = current_setting('t.other_schedule')::uuid;
  raise exception 'FAILED: a participant moved a schedule';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a participant cannot move a schedule';
end $$;

insert into public.responses (participant_id, survey_id, question_id, schedule_id, answer_value, created_at)
select p.id, q.survey_id, q.id, current_setting('t.daily')::uuid, '{"value": 50}', '2020-01-01'
from public.participants p
join public.questions q on q.survey_id = '20000000-0000-0000-0000-000000000001';
select pg_temp.check((select bool_and(created_at > now() - interval '1 minute') from public.responses),
  'an answer''s time is set by the server');
update public.schedules set status = 'completed' where id = current_setting('t.daily')::uuid;
select pg_temp.check((select count(*) from public.schedules where survey_id = '20000000-0000-0000-0000-000000000001' and status = 'pending') >= 1,
  'answering early queues the next daily check');

-- Answers: the value can be corrected for 24 hours, nothing else changes.
update public.responses set answer_value = '{"value": 55}';
select pg_temp.check((select bool_and(answer_value->>'value' = '55') from public.responses), 'a participant corrects a fresh answer');
do $$ begin
  update public.responses set created_at = '2020-01-01';
  raise exception 'FAILED: a participant backdated an answer';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: an answer''s time cannot be changed';
end $$;
reset role;
update public.responses set created_at = now() - interval '2 days'
where id = (select id from public.responses order by id limit 1);
select pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
set local role authenticated;
do $$ begin
  update public.responses set answer_value = '{"value": 1}' where created_at < now() - interval '1 day';
  raise exception 'FAILED: a participant changed a two-day-old answer';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: old answers cannot be changed';
end $$;

-- Own profile: only device settings, consent once, and withdrawing.
do $$ begin
  update public.participants set estimated_session_date = current_date;
  raise exception 'FAILED: a participant changed a protected field directly';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a participant cannot change the session date directly';
end $$;
update public.participants set timezone = 'Europe/Stockholm', language = 'fi';
select pg_temp.check((select timezone from public.participants) = 'Europe/Stockholm', 'a participant updates their timezone');
do $$ begin
  update public.participants set push_token = 'https://example.com/hook';
  raise exception 'FAILED: stored a push token that is not an Expo token';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: push tokens must be Expo tokens';
end $$;
do $$ begin
  perform public.set_web_push_subscription((select id from public.participants),
    '{"endpoint": "https://attacker.example/collect", "keys": {"p256dh": "x", "auth": "y"}}');
  raise exception 'FAILED: stored a web push address on an unknown host';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: web push goes only to the browsers'' push services';
end $$;
do $$ begin
  update public.participants set web_push_subscription = '{"endpoint": "https://fcm.googleapis.com.attacker.example/x"}';
  raise exception 'FAILED: stored a look-alike web push address directly';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: look-alike push hosts are refused';
end $$;
select public.set_web_push_subscription((select id from public.participants),
  '{"endpoint": "https://fcm.googleapis.com/fcm/send/abc123", "keys": {"p256dh": "x", "auth": "y"}}');
select pg_temp.check((select web_push_subscription->>'endpoint' from public.participants) like 'https://fcm.googleapis.com/%',
  'a real web push subscription is saved');

savepoint withdraw;
update public.participants set status = 'withdrawn', withdrawal_reason = 'busy', withdrawn_at = '2020-01-01';
select pg_temp.check((select withdrawn_at > now() - interval '1 minute' from public.participants), 'a participant withdraws (time set by the server)');
do $$ begin
  update public.participants set status = 'active';
  raise exception 'FAILED: a participant undid their withdrawal';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a withdrawal cannot be undone from the app';
end $$;
rollback to savepoint withdraw;

-- Chat: a participant sends as themselves, never as the researcher
insert into public.chat_messages (participant_id, sender_type, text)
values ((select id from public.participants limit 1), 'participant', 'hello');
select pg_temp.check((select count(*) from public.chat_messages) = 1, 'a participant sends a chat message');
do $$ begin
  insert into public.chat_messages (participant_id, sender_type, text)
  values ((select id from public.participants limit 1), 'researcher', 'spoofed');
  raise exception 'FAILED: a participant spoofed a researcher chat message';
exception when insufficient_privilege then
  raise notice 'ok: a participant cannot spoof researcher chat messages';
end $$;

-- A participant cannot move themselves to another study or toggle is_test
do $$ begin
  update public.participants set study_id = current_setting('t.other_study')::uuid;
  raise exception 'FAILED: a participant changed their study';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a participant cannot change their study';
end $$;

do $$ begin
  update public.participants set is_test = true;
  raise exception 'FAILED: a participant toggled is_test';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a participant cannot toggle is_test';
end $$;

-- A participant cannot inject a safety alert into another study
do $$ begin
  insert into public.safety_alerts (study_id, participant_id, trigger_value)
  values (current_setting('t.other_study')::uuid, (select id from public.participants limit 1), '9');
  raise exception 'FAILED: a participant injected a cross-study safety alert';
exception when insufficient_privilege then
  raise notice 'ok: a participant cannot inject cross-study safety alerts';
end $$;
reset role;

-- Guessing participant codes -------------------------------------------------------------
-- A wrong code is refused without an error the caller could time, five wrong
-- codes lock the caller out for a while, and the lock holds even for a right code.
insert into auth.users (id, is_anonymous) values
  ('e1000000-0000-0000-0000-0000000000e1', true),  -- guesser
  ('e2000000-0000-0000-0000-0000000000e2', true);  -- the participant's new phone
select pg_temp.as_user('e1000000-0000-0000-0000-0000000000e1');
set local role authenticated;
select pg_temp.check(
  (select bool_and(public.link_anonymous_participant('WRONG-' || g, 'e1000000-0000-0000-0000-0000000000e1')->>'error' = 'invalid_code')
   from generate_series(1, 5) g),
  'wrong participant codes are refused');
select pg_temp.check(
  public.link_anonymous_participant(current_setting('t.d_code'), 'e1000000-0000-0000-0000-0000000000e1')->>'error' = 'too_many_attempts',
  'after five wrong codes even the right code is refused');
reset role;
select pg_temp.check((select auth_id from public.participants where access_code = current_setting('t.d_code'))
  = 'd0000000-0000-0000-0000-00000000000d', 'the guesser did not take the participant over');

-- Moving to a new phone with the right code still works, also typed without the hyphen.
select pg_temp.as_user('e2000000-0000-0000-0000-0000000000e2');
set local role authenticated;
select pg_temp.check(
  public.link_anonymous_participant(lower(replace(current_setting('t.d_code'), '-', '')), 'e2000000-0000-0000-0000-0000000000e2')->>'participant_id' is not null,
  'the right code moves the participant to a new phone');
reset role;
select pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
set local role authenticated;
select public.link_anonymous_participant(current_setting('t.d_code'), 'd0000000-0000-0000-0000-00000000000d');
reset role;
select pg_temp.check((select auth_id from public.participants where access_code = current_setting('t.d_code'))
  = 'd0000000-0000-0000-0000-00000000000d', 'and back again');
select pg_temp.check(exists (select 1 from public.audit_log where action = 'participant.device_linked'),
  'moving a participant to a new phone is in the audit log');

-- Many wrong codes from everyone do not stop a participant moving to a new phone
-- (a global lock would let anyone block all participants).
insert into public.participant_link_attempts (auth_id, success)
select gen_random_uuid(), false from generate_series(1, 250);
select pg_temp.as_user('e2000000-0000-0000-0000-0000000000e2');
set local role authenticated;
select pg_temp.check(
  public.link_anonymous_participant(current_setting('t.d_code'), 'e2000000-0000-0000-0000-0000000000e2')->>'participant_id' is not null,
  'wrong codes from others do not lock out a participant');
reset role;
select pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
set local role authenticated;
select public.link_anonymous_participant(current_setting('t.d_code'), 'd0000000-0000-0000-0000-00000000000d');
reset role;

-- A survey with nothing required can be sent without answers and still count as done.
insert into public.surveys (id, study_id, title)
values ('2f000000-0000-0000-0000-00000000002f', '10000000-0000-0000-0000-000000000001', 'Optional check');
insert into public.questions (survey_id, question_type, text, options, order_index) values
  ('2f000000-0000-0000-0000-00000000002f', 'open_text', 'Read this first', '{"is_instruction": true}', 0),
  ('2f000000-0000-0000-0000-00000000002f', 'open_text', 'Anything to add?', '{"is_optional": true}', 1);
insert into public.schedules (id, participant_id, survey_id, trigger_time)
select '3f000000-0000-0000-0000-00000000003f', id, '2f000000-0000-0000-0000-00000000002f', now()
from public.participants where access_code = current_setting('t.d_code');
-- A push address saved before the push rules does not block other changes.
update public.participants set push_token = 'legacy-token'
where access_code = current_setting('t.d_code');
select pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
set local role authenticated;
update public.schedules set status = 'completed' where id = '3f000000-0000-0000-0000-00000000003f';
select pg_temp.check((select status from public.schedules where id = '3f000000-0000-0000-0000-00000000003f') = 'completed',
  'a survey with nothing required is completed without answers');
update public.participants set timezone = 'Europe/Helsinki';
select pg_temp.check((select timezone from public.participants) = 'Europe/Helsinki',
  'an old push address does not block other changes');
do $$ begin
  update public.participants set push_token = 'another-bad-token';
  raise exception 'FAILED: saved a new invalid push token';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a new push token must still be valid';
end $$;
reset role;
update public.participants set push_token = null where access_code = current_setting('t.d_code');
delete from public.surveys where id = '2f000000-0000-0000-0000-00000000002f';

-- Another lab cannot take a participant's code as its join code, even
-- though it cannot see that participant.
select pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
set local role authenticated;
do $$ begin
  update public.studies set clinic_code = current_setting('t.d_code') where id = current_setting('t.other_study')::uuid;
  raise exception 'FAILED: a join code reused a participant code from another study';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: join codes never equal a participant code';
end $$;
reset role;

-- A stranger with an anonymous account ---------------------------------------------------
select pg_temp.as_user('e0000000-0000-0000-0000-00000000000e');
set local role authenticated;
select pg_temp.check((select count(*) from public.participants) + (select count(*) from public.responses)
  + (select count(*) from public.surveys) + (select count(*) from public.questions) + (select count(*) from public.studies) = 0,
  'a stranger sees nothing');
reset role;
-- The participant is invisible to the stranger, so pass the id directly.
select set_config('t.d_pid', (select id::text from public.participants where auth_id = 'd0000000-0000-0000-0000-00000000000d'), true);
select pg_temp.as_user('e0000000-0000-0000-0000-00000000000e');
set local role authenticated;
do $$ begin
  perform public.schedule_from_enrollment(current_setting('t.d_pid')::uuid);
  raise exception 'FAILED: a stranger rescheduled a participant';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a stranger cannot reschedule anyone';
end $$;
reset role;

-- Researchers -----------------------------------------------------------------------------
-- Without the second sign-in step a researcher sees and changes nothing.
select pg_temp.as_user_aal1('a0000000-0000-0000-0000-00000000000a');
set local role authenticated;
select pg_temp.check((select count(*) from public.studies) + (select count(*) from public.participants)
  + (select count(*) from public.responses) + (select count(*) from public.study_researchers)
  + (select count(*) from public.chat_messages) + (select count(*) from public.audit_log) = 0,
  'a researcher without two-step sign-in sees nothing');
select pg_temp.check((select count(*) from public.study_team('10000000-0000-0000-0000-000000000001')) = 0,
  'nor the team');
with u as (update public.surveys set title = 'x' returning 1)
select pg_temp.check((select count(*) from u) = 0, 'nor changes surveys');
do $$ begin
  perform public.create_study('No MFA study', 'NO-MFA-2027');
  raise exception 'FAILED: created a study without two-step sign-in';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: creating a study needs two-step sign-in';
end $$;
reset role;

select pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
set local role authenticated;
select pg_temp.check((select count(*) from public.participants) = 1, 'the owner sees their participant');
select pg_temp.check((select count(*) from public.responses) = 4, 'the owner sees the answers');
select public.log_audit_event('10000000-0000-0000-0000-000000000001', 'test.smoke', 'verified');
select pg_temp.check((select count(*) from public.audit_log where action = 'test.smoke') = 1, 'log_audit_event records audit entry');
-- The database logs design changes itself, whoever makes them.
update public.surveys set title = title || ' ' where id = '20000000-0000-0000-0000-000000000001';
select pg_temp.check(exists (select 1 from public.audit_log where action = 'surveys.update' and actor_email = 'owner@example.org'),
  'survey changes are logged with who made them');
-- Closing and deleting go only through close_study / reopen_study.
do $$ begin
  update public.studies set delete_data_after = current_date where id = '10000000-0000-0000-0000-000000000001';
  raise exception 'FAILED: set a deletion date directly';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: closing dates change only through close_study';
end $$;
do $$ begin
  update public.studies set clinic_code = 'abc' where id = '10000000-0000-0000-0000-000000000001';
  raise exception 'FAILED: set a short clinic code';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: clinic codes are at least 8 characters';
end $$;
-- Acknowledging a safety alert records who did it from the session.
reset role;
insert into public.safety_alerts (study_id, participant_id, trigger_value)
values ('10000000-0000-0000-0000-000000000001', current_setting('t.d_pid')::uuid, '3');
select pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
set local role authenticated;
update public.safety_alerts set status = 'acknowledged', acknowledged_by = 'someone-else@example.org', acknowledged_at = '2020-01-01';
select pg_temp.check((select acknowledged_by = 'owner@example.org' and acknowledged_at > now() - interval '1 minute' from public.safety_alerts),
  'a safety alert records who acknowledged it');
with d as (delete from public.surveys where id = '20000000-0000-0000-0000-000000000001' returning 1)
select pg_temp.check((select count(*) from d) = 0, 'a survey with answers cannot be deleted');
with d as (delete from public.studies returning 1)
select pg_temp.check((select count(*) from d) = 0, 'studies cannot be deleted');
select public.add_study_member('10000000-0000-0000-0000-000000000001', 'other-lab@example.org', 'collaborator');
select pg_temp.check((select count(*) from public.study_team('10000000-0000-0000-0000-000000000001')) = 2, 'the owner adds a collaborator by email');
do $$ begin
  perform public.add_study_member('10000000-0000-0000-0000-000000000001', 'newcomer@example.org', 'collaborator');
  raise exception 'FAILED: added an account whose email is not confirmed';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: only accounts with a confirmed email can be added';
end $$;
do $$ begin
  perform public.add_study_member('10000000-0000-0000-0000-000000000001', 'other-lab@example.org', 'owner');
  raise exception 'FAILED: add_study_member changed an existing member''s role';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: adding someone already on the team changes nothing';
end $$;
select pg_temp.check((select role from public.study_team('10000000-0000-0000-0000-000000000001') t where t.email = 'other-lab@example.org') = 'collaborator',
  'the collaborator is still a collaborator');

-- The server, not the browser, makes participant codes.
savepoint weak_code;
insert into public.participants (study_id, access_code) values ('10000000-0000-0000-0000-000000000001', 'WEAK1');
select pg_temp.check(not exists (select 1 from public.participants where access_code = 'WEAK1'),
  'a code chosen by the dashboard is replaced with a strong one');
rollback to savepoint weak_code;

-- Chat: researchers send as researchers and can only mark messages read.
do $$ begin
  insert into public.chat_messages (participant_id, sender_type, text)
  values ((select id from public.participants limit 1), 'participant', 'put words in their mouth');
  raise exception 'FAILED: a researcher wrote as the participant';
exception when insufficient_privilege then
  raise notice 'ok: a researcher cannot write as the participant';
end $$;
update public.chat_messages set is_read = true where sender_type = 'participant';
select pg_temp.check((select bool_and(is_read) from public.chat_messages where sender_type = 'participant'), 'a researcher marks messages read');
do $$ begin
  update public.chat_messages set text = 'edited' where sender_type = 'participant';
  raise exception 'FAILED: a researcher edited a participant''s message';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: chat messages cannot be edited';
end $$;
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
-- Collaborators read; they do not change the study design or participants.
with u as (update public.surveys set title = 'changed by a collaborator' where study_id = '10000000-0000-0000-0000-000000000001' returning 1)
select pg_temp.check((select count(*) from u) = 0, 'a collaborator cannot change surveys');
do $$ begin
  insert into public.surveys (study_id, title) values ('10000000-0000-0000-0000-000000000001', 'x');
  raise exception 'FAILED: a collaborator added a survey';
exception when insufficient_privilege then
  raise notice 'ok: a collaborator cannot add surveys';
end $$;
with u as (update public.participants set status = 'archived' returning 1)
select pg_temp.check((select count(*) from u) = 0, 'a collaborator cannot change participants');
do $$ begin
  perform public.add_study_member('10000000-0000-0000-0000-000000000001', 'newcomer@example.org', 'owner');
  raise exception 'FAILED: a collaborator changed the team';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: only owners change the team';
end $$;
reset role;

-- A PI runs the team but cannot make owners or remove the owner.
savepoint pi_rights;
select set_config('request.jwt.claims', '{}', true);  -- as the database owner
insert into public.study_researchers (study_id, user_id, role)
values ('10000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-0000000000a1', 'pi');
select pg_temp.as_user('a1000000-0000-0000-0000-0000000000a1');
set local role authenticated;
do $$ begin
  update public.study_researchers set role = 'owner'
  where study_id = '10000000-0000-0000-0000-000000000001' and user_id = 'b0000000-0000-0000-0000-00000000000b';
  raise exception 'FAILED: a PI made someone an owner';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a PI cannot make owners';
end $$;
do $$ begin
  update public.study_researchers set role = 'collaborator'
  where study_id = '10000000-0000-0000-0000-000000000001' and user_id = 'a0000000-0000-0000-0000-00000000000a';
  raise exception 'FAILED: a PI demoted the owner';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: a PI cannot demote the owner';
end $$;
reset role;
rollback to savepoint pi_rights;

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
select pg_temp.check(public.erase_participant(current_setting('t.erase_pid')::uuid, lower(current_setting('t.erase_code')), 'request by email') = 4,
  'the owner erases a participant (4 answers)');
select pg_temp.check((select count(*) from public.participants) = 1, 'the other participant is untouched');
select pg_temp.check((select count(*) from public.responses) = 4, 'the other participant''s answers are untouched');
select pg_temp.check((select answers_deleted from public.participant_erasures) = 4, 'the erasure is logged without identifying the participant');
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

-- Not yet due: nothing deleted. Then the date comes.
select pg_temp.check(public.purge_closed_studies() = 0, 'nothing is deleted before the date');
update public.studies set delete_data_after = current_date where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.check(public.purge_closed_studies() = 1, 'on the date the study''s participant data is deleted');
select pg_temp.check((select count(*) from public.participants where study_id = '10000000-0000-0000-0000-000000000001') = 0
  and (select count(*) from public.responses) = 0, 'no participants or answers remain');
select pg_temp.check((select count(*) from public.surveys where study_id = '10000000-0000-0000-0000-000000000001') = 3, 'the study design (surveys) is kept');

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
