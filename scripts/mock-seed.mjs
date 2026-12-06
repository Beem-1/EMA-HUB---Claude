/** Seed data for the local mock Supabase server (domain-neutral demo study). */

import crypto from 'node:crypto';

const uuid = () => crypto.randomUUID();
const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString();
const hoursFromNow = (h) => new Date(Date.now() + h * 3600_000).toISOString();


export const STUDY_ID = '10000000-0000-0000-0000-000000000001';
const SURVEY_DAILY_ID = '20000000-0000-0000-0000-000000000001';
const SURVEY_SLEEP_ID = '20000000-0000-0000-0000-000000000002';
const SURVEY_EVENT_ID = '20000000-0000-0000-0000-000000000003';
export const RESEARCHER_USER_ID = '30000000-0000-0000-0000-000000000001';
const PARTICIPANT_1_ID = '40000000-0000-0000-0000-000000000001';
const PARTICIPANT_2_ID = '40000000-0000-0000-0000-000000000002';

const Q_MOOD_ID = '50000000-0000-0000-0000-000000000001';
const Q_ENERGY_ID = '50000000-0000-0000-0000-000000000002';
const Q_STRESS_ID = '50000000-0000-0000-0000-000000000003';
const Q_STRESS_NOTE_ID = '50000000-0000-0000-0000-000000000004';

export const db = {
  studies: [
    {
      id: STUDY_ID,
      name: 'Daily Wellbeing & Sleep Study',
      institution_name: 'University Research Centre',
      plan_tier: 'research_group',
      retention_delete_at: '2028-06-30',
      clinic_code: 'EXAMPLE-2027',
      schedule_mode: 'enrollment',
      anchor_label: null,
      consent_version: 'v1.0',
      theme: {
        preset: 'botanical-sage',
        brandName: 'EMA Hub',
        orgName: 'University Research Centre',
        primaryColor: '#46632E',
        accentColor: '#8BA66B',
      },
      safety_config: {
        mode: 'clinical_alert',
        crisisTitle_en: 'Immediate Support Available',
        crisisBody_en:
          'You reported a high distress level. If you feel overwhelmed or unsafe, please reach out for immediate confidential support.',
        crisisTitle_fi: 'Välitöntä tukea on saatavilla',
        crisisBody_fi:
          'Ilmoitit korkean kuormitustason. Jos tunnet olosi ylikuormittuneeksi tai turvattomaksi, ota rohkeasti yhteyttä kriisiapuun.',
        crisisPhone: '09 2525 0111 (MIELI Kriisipuhelin) / 112',
        cooldownHours: 12,
      },
      created_at: hoursAgo(240),
      participant_texts: {
        en: {
          consent_title: 'Daily Wellbeing & Sleep Study\nInformed Consent',
          consent_body:
            'This is an example informed consent notice for a longitudinal EMA research study. Replace it in the dashboard (Protocols → your study → Consent & GDPR Texts) with your institution\'s ethics-approved text describing the study purpose, duration, voluntary participation, right to withdraw at any time, and investigator contact details.\n\nBy pressing "I accept" below, I confirm that I have read the study information and privacy notice and consent to participate.',
          privacy_button: 'Read the GDPR privacy notice',
          accept_button: 'I accept',
          cancel_button: 'Cancel',
          privacy_title: 'Privacy Notice (GDPR)',
          privacy_body:
            'Replace this notice with your institution\'s data protection statement: controller identity, DPO contact, legal basis, de-identified storage under anonymous participant codes, retention period, and participant rights.',
        },
        fi: {
          consent_title: 'Arjen hyvinvointi- ja uniseurantatutkimus\nTietoon perustuva suostumus',
          consent_body:
            'Tämä on esimerkki pitkittäisen EMA-päiväkirjatutkimuksen suostumustekstistä. Korvaa se hallintapaneelissa tutkimuksesi hyväksytyllä tiedotteella.\n\nPainamalla "Hyväksyn" vahvistan lukeneeni tiedotteen ja tietosuojailmoituksen sekä haluavani osallistua.',
          privacy_button: 'Lue tietosuojailmoitus',
          accept_button: 'Hyväksyn',
          cancel_button: 'Peruuta',
          privacy_title: 'Tietosuojailmoitus',
          privacy_body:
            'Korvaa tämä teksti organisaatiosi tietosuojailmoituksella: rekisterinpitäjä, yhteyshenkilö, käsittelyn oikeusperuste, anonyymi tunnistekoodi, säilytysaika ja tutkittavan oikeudet.',
        },
      },
    },
  ],

  surveys: [
    {
      id: SURVEY_DAILY_ID,
      study_id: STUDY_ID,
      title: 'Daily Momentary Check-in',
      description: 'Quick check-in on your mood, energy, and stress right now.',
      trigger_type: 'scheduled',
      event_label: null,
      is_active: true,
      translations: {
        fi: {
          title: 'Päivän vireys- ja mielialakysely',
          description: 'Nopea kysely tämänhetkisestä mielialasta, vireydestä ja kuormituksesta.',
        },
      },
      created_at: hoursAgo(200),
    },
    {
      id: SURVEY_SLEEP_ID,
      study_id: STUDY_ID,
      title: 'Morning Sleep & Recovery Log',
      description: 'Short morning diary on sleep duration and restfulness.',
      trigger_type: 'scheduled',
      event_label: null,
      is_active: true,
      translations: {
        fi: {
          title: 'Aamuinen uni- ja palautumispäiväkirja',
          description: 'Lyhyt aamukysely unen kestosta ja palautumisesta.',
        },
      },
      created_at: hoursAgo(199),
    },
    {
      id: SURVEY_EVENT_ID,
      study_id: STUDY_ID,
      title: 'Log Momentary Note',
      description: 'Record a notable event, context, or observation whenever it occurs.',
      trigger_type: 'event',
      event_label: 'Log Momentary Note',
      is_active: true,
      translations: {
        fi: {
          title: 'Kirjaa oma havainto',
          description: 'Tallenna merkittävä arjen tilanne tai havainto silloin kun se tapahtuu.',
          event_label: 'Kirjaa oma havainto',
        },
      },
      created_at: hoursAgo(198),
    },
  ],

  questions: [
    {
      id: Q_MOOD_ID,
      survey_id: SURVEY_DAILY_ID,
      question_type: 'slider',
      text: 'How positive is your mood right now?',
      options: { short_label: 'Mood', min: 0, max: 100, minLabel: 'Very low', maxLabel: 'Very positive' },
      order_index: 0,
      translations: {
        fi: {
          text: 'Kuinka hyvä mielialasi on juuri nyt?',
          options: { short_label: 'Mieliala', min: 0, max: 100, minLabel: 'Erittäin matala', maxLabel: 'Erittäin hyvä' },
        },
      },
      created_at: hoursAgo(200),
    },
    {
      id: Q_ENERGY_ID,
      survey_id: SURVEY_DAILY_ID,
      question_type: 'slider',
      text: 'How energetic and focused do you feel?',
      options: { short_label: 'Focus', min: 0, max: 100, minLabel: 'Exhausted', maxLabel: 'Fully alert' },
      order_index: 1,
      translations: {
        fi: {
          text: 'Kuinka virkeäksi ja keskittyneeksi tunnet olosi?',
          options: { short_label: 'Keskittyminen', min: 0, max: 100, minLabel: 'Uupunut', maxLabel: 'Täysin virkeä' },
        },
      },
      created_at: hoursAgo(200),
    },
    {
      id: Q_STRESS_ID,
      survey_id: SURVEY_DAILY_ID,
      question_type: 'likert',
      text: 'Right now, I feel stressed or overloaded.',
      options: { short_label: 'Stress',
        scale: 5,
        minLabel: 'Strongly disagree',
        maxLabel: 'Strongly agree',
        safety_threshold: { operator: 'gte', value: 5 },
      },
      order_index: 2,
      translations: {
        fi: {
          text: 'Tunnen itseni juuri nyt kuormittuneeksi tai stressaantuneeksi.',
          options: { short_label: 'Kuormitus', scale: 5, minLabel: 'Täysin eri mieltä', maxLabel: 'Täysin samaa mieltä' },
        },
      },
      created_at: hoursAgo(200),
    },
    {
      id: Q_STRESS_NOTE_ID,
      survey_id: SURVEY_DAILY_ID,
      question_type: 'open_text',
      text: 'You rated your stress {{q3}}/5. What is contributing most to it right now?',
      options: {
        is_optional: true,
        show_if: { question_order: 2, operator: 'gte', value: 4 },
      },
      order_index: 3,
      translations: {
        fi: {
          text: 'Arvioit stressitasoksesi {{q3}}/5. Mikä kuormittaa sinua tällä hetkellä eniten?',
        },
      },
      created_at: hoursAgo(200),
    },
    {
      id: '50000000-0000-0000-0000-000000000101',
      survey_id: SURVEY_SLEEP_ID,
      question_type: 'number',
      text: 'Approximately how many hours did you sleep last night?',
      options: { short_label: 'Sleep', min: 0, max: 16, unit: 'h' },
      order_index: 0,
      translations: {
        fi: {
          text: 'Kuinka monta tuntia nukuit suurin piirtein viime yönä?',
          options: { short_label: 'Uni', min: 0, max: 16, unit: 'h' },
        },
      },
      created_at: hoursAgo(199),
    },
    {
      id: '50000000-0000-0000-0000-000000000102',
      survey_id: SURVEY_SLEEP_ID,
      question_type: 'rating',
      text: 'How restorative was your sleep overall?',
      options: { short_label: 'Sleep quality', scale: 5, minLabel: 'Poor', maxLabel: 'Restorative' },
      order_index: 1,
      translations: {
        fi: {
          text: 'Kuinka palauttavaa unesi oli kokonaisuutena?',
          options: { short_label: 'Unen laatu', scale: 5, minLabel: 'Heikko', maxLabel: 'Erittäin palauttava' },
        },
      },
      created_at: hoursAgo(199),
    },
    {
      id: '50000000-0000-0000-0000-000000000103',
      survey_id: SURVEY_SLEEP_ID,
      question_type: 'multiple_choice',
      text: 'Did you wake up during the night?',
      options: { choices: ['No awakenings', 'Once briefly', 'Several times'], allowMultiple: false },
      order_index: 2,
      translations: {
        fi: {
          text: 'Heräilitkö yön aikana?',
          options: { choices: ['En heräillyt', 'Kerran lyhyesti', 'Useita kertoja'], allowMultiple: false },
        },
      },
      created_at: hoursAgo(199),
    },
    {
      id: '50000000-0000-0000-0000-000000000201',
      survey_id: SURVEY_EVENT_ID,
      question_type: 'multiple_choice',
      text: 'Where are you right now?',
      options: {
        choices: ['Home', 'Work / Campus', 'Commuting / Outdoors', 'Social setting'],
        allowMultiple: false,
      },
      order_index: 0,
      translations: {
        fi: {
          text: 'Missä olet tällä hetkellä?',
          options: {
            choices: ['Kotona', 'Töissä / Kampuksella', 'Matkalla / Ulkona', 'Sosiaalisessa tilanteessa'],
            allowMultiple: false,
          },
        },
      },
      created_at: hoursAgo(198),
    },
    {
      id: '50000000-0000-0000-0000-000000000202',
      survey_id: SURVEY_EVENT_ID,
      question_type: 'open_text',
      text: 'Briefly describe what happened or what you noticed:',
      options: { is_optional: false },
      order_index: 1,
      translations: {
        fi: { text: 'Kuvaile lyhyesti tilannetta tai havaintoasi:' },
      },
      created_at: hoursAgo(198),
    },
  ],

  study_protocols: [
    {
      id: uuid(),
      study_id: STUDY_ID,
      survey_id: SURVEY_SLEEP_ID,
      phase: 'enrollment',
      offset_days: 0,
      time_of_day: '07:00',
      window_start: null,
      window_end: null,
      recurrence: 'daily',
      recurrence_end_offset_days: 14,
      prompts_per_day: 1,
      min_gap_minutes: null,
      expiry_minutes: 180,
      created_at: hoursAgo(190),
    },
    {
      id: uuid(),
      study_id: STUDY_ID,
      survey_id: SURVEY_DAILY_ID,
      phase: 'enrollment',
      offset_days: 0,
      time_of_day: null,
      window_start: '09:00',
      window_end: '20:00',
      recurrence: 'daily',
      recurrence_end_offset_days: 14,
      prompts_per_day: 3,
      min_gap_minutes: 120,
      expiry_minutes: 120,
      created_at: hoursAgo(190),
    },
  ],

  participants: [
    {
      id: PARTICIPANT_1_ID,
      study_id: STUDY_ID,
      access_code: 'DEMO-1001',
      status: 'active',
      auth_id: null,
      language: 'en',
      timezone: 'Europe/Helsinki',
      consent_version: 'v1.0',
      consented_at: hoursAgo(96),
      is_test: false,
      estimated_session_date: null,
      actual_session_date: null,
      push_token: null,
      web_push_subscription: null,
      created_at: hoursAgo(96),
    },
    {
      id: PARTICIPANT_2_ID,
      study_id: STUDY_ID,
      access_code: 'DEMO-1002',
      status: 'active',
      auth_id: null,
      language: 'fi',
      timezone: 'Europe/Helsinki',
      consent_version: 'v1.0',
      consented_at: hoursAgo(48),
      is_test: true,
      estimated_session_date: null,
      actual_session_date: null,
      push_token: null,
      web_push_subscription: null,
      created_at: hoursAgo(48),
    },
  ],

  schedules: [
    {
      id: '60000000-0000-0000-0000-000000000001',
      participant_id: PARTICIPANT_1_ID,
      survey_id: SURVEY_DAILY_ID,
      trigger_time: hoursAgo(48),
      status: 'completed',
      expiry_minutes: 90,
      expires_at: hoursAgo(46.5),
      created_at: hoursAgo(72),
    },
    {
      id: '60000000-0000-0000-0000-000000000005',
      participant_id: PARTICIPANT_1_ID,
      survey_id: SURVEY_DAILY_ID,
      trigger_time: hoursAgo(24),
      status: 'completed',
      expiry_minutes: 90,
      expires_at: hoursAgo(22.5),
      created_at: hoursAgo(48),
    },
    {
      id: '60000000-0000-0000-0000-000000000002',
      participant_id: PARTICIPANT_1_ID,
      survey_id: SURVEY_DAILY_ID,
      trigger_time: hoursAgo(0.3),
      status: 'pending',
      expiry_minutes: 90,
      expires_at: hoursFromNow(1.2),
      created_at: hoursAgo(12),
    },
    {
      id: '60000000-0000-0000-0000-000000000003',
      participant_id: PARTICIPANT_1_ID,
      survey_id: SURVEY_SLEEP_ID,
      trigger_time: hoursAgo(0.5),
      status: 'pending',
      expiry_minutes: 180,
      expires_at: hoursFromNow(2.5),
      created_at: hoursAgo(12),
    },
    {
      id: '60000000-0000-0000-0000-000000000004',
      participant_id: PARTICIPANT_2_ID,
      survey_id: SURVEY_DAILY_ID,
      trigger_time: hoursFromNow(3),
      status: 'pending',
      expiry_minutes: 90,
      expires_at: hoursFromNow(4.5),
      created_at: hoursAgo(12),
    },
  ],

  responses: [
    {
      id: uuid(),
      participant_id: PARTICIPANT_1_ID,
      survey_id: SURVEY_DAILY_ID,
      question_id: Q_MOOD_ID,
      schedule_id: '60000000-0000-0000-0000-000000000001',
      answer_value: { value: 64 },
      created_at: hoursAgo(47.8),
    },
    {
      id: uuid(),
      participant_id: PARTICIPANT_1_ID,
      survey_id: SURVEY_DAILY_ID,
      question_id: Q_ENERGY_ID,
      schedule_id: '60000000-0000-0000-0000-000000000001',
      answer_value: { value: 58 },
      created_at: hoursAgo(47.8),
    },
    {
      id: uuid(),
      participant_id: PARTICIPANT_1_ID,
      survey_id: SURVEY_DAILY_ID,
      question_id: Q_STRESS_ID,
      schedule_id: '60000000-0000-0000-0000-000000000001',
      answer_value: { value: 3 },
      created_at: hoursAgo(47.8),
    },
    {
      id: uuid(),
      participant_id: PARTICIPANT_1_ID,
      survey_id: SURVEY_DAILY_ID,
      question_id: Q_MOOD_ID,
      schedule_id: '60000000-0000-0000-0000-000000000005',
      answer_value: { value: 78 },
      created_at: hoursAgo(23.7),
    },
    {
      id: uuid(),
      participant_id: PARTICIPANT_1_ID,
      survey_id: SURVEY_DAILY_ID,
      question_id: Q_ENERGY_ID,
      schedule_id: '60000000-0000-0000-0000-000000000005',
      answer_value: { value: 74 },
      created_at: hoursAgo(23.7),
    },
    {
      id: uuid(),
      participant_id: PARTICIPANT_1_ID,
      survey_id: SURVEY_DAILY_ID,
      question_id: Q_STRESS_ID,
      schedule_id: '60000000-0000-0000-0000-000000000005',
      answer_value: { value: 2 },
      created_at: hoursAgo(23.7),
    },
  ],

  audit_log: [
    {
      id: uuid(),
      study_id: STUDY_ID,
      actor_email: 'researcher@example.com',
      action: 'study.published',
      detail: 'Consent v1.0 & 3x/day ESM protocol activated',
      created_at: hoursAgo(180),
    },
  ],
  safety_alerts: [],
  chat_messages: [
    {
      id: uuid(),
      participant_id: PARTICIPANT_1_ID,
      sender_type: 'researcher',
      text: 'Welcome to the Daily Wellbeing & Sleep Study! Message the research team here anytime.',
      is_read: false,
      created_at: hoursAgo(6),
    },
  ],

  study_researchers: [
    {
      study_id: STUDY_ID,
      user_id: RESEARCHER_USER_ID,
      email: 'researcher@example.com',
      role: 'owner',
      created_at: hoursAgo(240),
    },
  ],
};
