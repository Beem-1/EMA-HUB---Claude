-- Security hardening, part 3: researchers must sign in with two steps.
--
-- Every researcher right comes through the helpers below, and each one now
-- needs a session that passed the second step (an authenticator app code):
-- the JWT's "aal" claim is "aal2". A password alone shows a researcher
-- nothing, whatever the dashboard does. Participants sign in anonymously and
-- are not affected.

create function public.has_mfa()
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select auth.jwt()->>'aal'), '') = 'aal2';
$$;

create or replace function public.my_study_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select study_id from public.study_researchers
  where user_id = (select auth.uid()) and public.has_mfa();
$$;

create or replace function public.my_owned_study_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select study_id from public.study_researchers
  where user_id = (select auth.uid())
    and role in ('owner', 'pi', 'institution_admin')
    and public.has_mfa();
$$;

create or replace function public.my_writable_study_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select study_id from public.study_researchers
  where user_id = (select auth.uid())
    and role in ('owner', 'pi', 'institution_admin', 'researcher', 'ra', 'data_manager')
    and public.has_mfa();
$$;

-- Studies where the caller has one of the given roles (safety alerts).
create function public.my_study_ids_with_role(p_roles text[])
returns setof uuid language sql stable security definer set search_path = '' as $$
  select study_id from public.study_researchers
  where user_id = (select auth.uid())
    and role = any (p_roles)
    and public.has_mfa();
$$;

create or replace function public.my_study_participant_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.participants p
  where p.study_id in (select public.my_study_ids());
$$;

create or replace function public.my_study_survey_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select s.id from public.surveys s
  where s.study_id in (select public.my_study_ids());
$$;

create or replace function public.my_messaging_participant_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.participants p
  where p.study_id in (select public.my_study_ids_with_role(array[
    'owner', 'pi', 'institution_admin', 'researcher', 'ra', 'data_manager', 'clinical_monitor']));
$$;

create or replace function public.is_participant_researcher(p_participant_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.participants p
    where p.id = p_participant_id and p.study_id in (select public.my_study_ids())
  );
$$;

create or replace function public.is_researcher()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_mfa()
    and exists (select 1 from public.researchers where user_id = (select auth.uid()));
$$;

-- Safety alerts named the team table directly; go through the helper instead.
drop policy "Clinical staff and study owners can read safety alerts" on public.safety_alerts;
create policy "Clinical staff and study owners can read safety alerts" on public.safety_alerts
  for select to authenticated
  using (study_id in (select public.my_study_ids_with_role(array[
    'owner', 'pi', 'institution_admin', 'clinical_monitor', 'researcher', 'collaborator'])));

drop policy "Clinical staff and study owners can acknowledge safety alerts" on public.safety_alerts;
create policy "Clinical staff and study owners can acknowledge safety alerts" on public.safety_alerts
  for update to authenticated
  using (study_id in (select public.my_study_ids_with_role(array['owner', 'pi', 'institution_admin', 'clinical_monitor'])))
  with check (study_id in (select public.my_study_ids_with_role(array['owner', 'pi', 'institution_admin', 'clinical_monitor'])));

grant execute on function public.has_mfa() to authenticated;
grant execute on function public.my_study_ids_with_role(text[]) to authenticated;
