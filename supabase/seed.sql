-- Example study, to try EMA Hub end to end. Participants join with the clinic
-- code EXAMPLE-2027. Replace or delete it before running a real study.
--
-- Questionnaires: PHQ-8 and GAD-7 (Pfizer: free to use, no permission
-- needed) and a short daily check written for this example. Add licensed
-- instruments yourself, under your own licence.

insert into public.studies (id, name, clinic_code, participant_texts) values (
  '10000000-0000-0000-0000-000000000001', 'Example study', 'EXAMPLE-2027',
  $json${
    "en": {
      "consent_title": "Example study\nInformed consent",
      "consent_body": "This is an example consent text. Replace it in the dashboard (Protocols → your study → Participant texts) with your study's approved consent: what the study is about, who runs it, what participants do and for how long, that taking part is voluntary and can be stopped at any time, and whom to contact.\n\nBy pressing \"I accept\" below, I confirm that I have read this text and the privacy notice and want to take part.",
      "privacy_button": "Read the privacy notice",
      "accept_button": "I accept",
      "cancel_button": "Cancel",
      "privacy_title": "Privacy notice",
      "privacy_body": "This is an example privacy notice. Replace it with your study's notice: the data controller and contact person, the purpose and legal basis of processing, what data is collected, where it is stored and for how long, who it is shared with, and participants' rights under the GDPR.",
      "session_date_subtitle": "Select the estimated date of your session. The app uses it to schedule your questionnaires before and after it."
    },
    "fi": {
      "consent_title": "Esimerkkitutkimus\nTietoon perustuva suostumus",
      "consent_body": "Tämä on esimerkki suostumustekstistä. Korvaa se hallintapaneelissa (Protocols → tutkimuksesi → Participant texts) tutkimuksesi hyväksytyllä suostumustekstillä: mitä tutkimus koskee, kuka sen toteuttaa, mitä osallistujat tekevät ja kuinka pitkään, että osallistuminen on vapaaehtoista ja sen voi keskeyttää milloin tahansa, sekä keneen voi ottaa yhteyttä.\n\nPainamalla \"Hyväksyn\" vahvistan, että olen lukenut tämän tekstin ja tietosuojailmoituksen ja haluan osallistua.",
      "privacy_button": "Lue tietosuojailmoitus",
      "accept_button": "Hyväksyn",
      "cancel_button": "Peruuta",
      "privacy_title": "Tietosuojailmoitus",
      "privacy_body": "Tämä on esimerkki tietosuojailmoituksesta. Korvaa se tutkimuksesi ilmoituksella: rekisterinpitäjä ja yhteyshenkilö, käsittelyn tarkoitus ja oikeusperuste, kerättävät tiedot, säilytyspaikka ja -aika, kenelle tietoja luovutetaan sekä osallistujan oikeudet tietosuoja-asetuksen mukaan.",
      "session_date_subtitle": "Valitse sessiosi arvioitu päivämäärä. Sovellus ajoittaa sen perusteella kyselysi ennen sessiota ja sen jälkeen."
    }
  }$json$::jsonb
);

-- Surveys -------------------------------------------------------------------------

insert into public.surveys (id, study_id, title, description, trigger_type, event_label, translations) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'Daily check', 'Three quick questions about right now.', 'scheduled', null,
   '{"fi": {"title": "Päivän tuntemukset", "description": "Kolme nopeaa kysymystä tästä hetkestä."}}'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   'Questionnaire', 'Depression (PHQ-8) and anxiety (GAD-7).', 'scheduled', null, '{}'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001',
   'After the session', 'Fill this in when your session is over.', 'event', 'Session completed',
   '{"fi": {"title": "Session jälkeen", "description": "Täytä tämä, kun sessiosi on päättynyt."}}');

-- Daily check: sliders 0–100
insert into public.questions (survey_id, question_type, text, options, order_index, translations) values
  ('20000000-0000-0000-0000-000000000001', 'slider', 'Right now, my mood is good.', '{"min": 0, "max": 100}', 1,
   '{"fi": {"text": "Juuri nyt mielialani on hyvä.", "options": {"min": 0, "max": 100}}}'),
  ('20000000-0000-0000-0000-000000000001', 'slider', 'Right now, I feel anxious.', '{"min": 0, "max": 100}', 2,
   '{"fi": {"text": "Juuri nyt tunnen itseni ahdistuneeksi.", "options": {"min": 0, "max": 100}}}'),
  ('20000000-0000-0000-0000-000000000001', 'slider', 'Right now, I feel connected to other people.', '{"min": 0, "max": 100}', 3,
   '{"fi": {"text": "Juuri nyt tunnen yhteyttä muihin ihmisiin.", "options": {"min": 0, "max": 100}}}');

-- PHQ-8 and GAD-7 (English)
insert into public.questions (survey_id, question_type, text, options, order_index)
select '20000000-0000-0000-0000-000000000002', q.type, q.text, q.options::jsonb, q.ord
from (values
  ('open_text', 'Over the last 2 weeks, how often have you been bothered by any of the following problems?', '{"is_instruction": true}', 1),
  ('multiple_choice', 'Little interest or pleasure in doing things', null, 2),
  ('multiple_choice', 'Feeling down, depressed, or hopeless', null, 3),
  ('multiple_choice', 'Trouble falling or staying asleep, or sleeping too much', null, 4),
  ('multiple_choice', 'Feeling tired or having little energy', null, 5),
  ('multiple_choice', 'Poor appetite or overeating', null, 6),
  ('multiple_choice', 'Feeling bad about yourself — or that you are a failure or have let yourself or your family down', null, 7),
  ('multiple_choice', 'Trouble concentrating on things, such as reading the newspaper or watching television', null, 8),
  ('multiple_choice', 'Moving or speaking so slowly that other people could have noticed? Or the opposite — being so fidgety or restless that you have been moving around a lot more than usual', null, 9),
  ('open_text', 'Over the last 2 weeks, how often have you been bothered by the following problems?', '{"is_instruction": true}', 10),
  ('multiple_choice', 'Feeling nervous, anxious or on edge', null, 11),
  ('multiple_choice', 'Not being able to stop or control worrying', null, 12),
  ('multiple_choice', 'Worrying too much about different things', null, 13),
  ('multiple_choice', 'Trouble relaxing', null, 14),
  ('multiple_choice', 'Being so restless that it is hard to sit still', null, 15),
  ('multiple_choice', 'Becoming easily annoyed or irritable', null, 16),
  ('multiple_choice', 'Feeling afraid as if something awful might happen', null, 17)
) as q(type, text, options, ord);

update public.questions
set options = '{"choices": ["Not at all", "Several days", "More than half the days", "Nearly every day"], "allowMultiple": false}'
where survey_id = '20000000-0000-0000-0000-000000000002' and question_type = 'multiple_choice';

-- After the session
insert into public.questions (survey_id, question_type, text, options, order_index, translations) values
  ('20000000-0000-0000-0000-000000000003', 'slider', 'How intense was your experience overall?', '{"min": 0, "max": 100}', 1,
   '{"fi": {"text": "Kuinka voimakas kokemuksesi oli kaiken kaikkiaan?", "options": {"min": 0, "max": 100}}}'),
  ('20000000-0000-0000-0000-000000000003', 'open_text', 'Anything you want to tell the research team? (optional)', null, 2,
   '{"fi": {"text": "Haluatko kertoa tutkimusryhmälle jotain? (vapaaehtoinen)"}}');

-- Protocol (times in UTC) ---------------------------------------------------------------
-- Before the session: the questionnaire 14 days before, and the daily check
-- every day from then on at a random time between 06:00 and 18:00.
-- The participant marks the session done by answering "After the session";
-- the post-session rules then replace the remaining ones: the daily check for
-- 30 more days and the questionnaire after 7 and 30 days.
insert into public.study_protocols (study_id, survey_id, phase, offset_days, time_of_day, window_start, window_end, recurrence, recurrence_end_offset_days) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'pre_intervention', -14, '07:00', null, null, 'none', null),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'pre_intervention', -14, null, '06:00', '18:00', 'daily', 0),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'post_intervention', 1, null, '06:00', '18:00', 'daily', 30),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'post_intervention', 7, '07:00', null, null, 'none', null),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'post_intervention', 30, '07:00', null, null, 'none', null);
