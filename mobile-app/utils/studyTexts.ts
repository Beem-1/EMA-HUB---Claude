import { supabase } from './supabase';

// Participant-facing texts a study can set for itself (studies.participant_texts,
// {"fi": {...}, "en": {...}}). Anything a study leaves empty falls back to the
// texts built into the app, so studies that never set them see no change.
export type StudyTextKey =
  | 'consent_title'
  | 'consent_body'
  | 'privacy_button'
  | 'accept_button'
  | 'cancel_button'
  | 'privacy_title'
  | 'privacy_body'
  | 'session_date_subtitle';

export type StudyTexts = Partial<Record<StudyTextKey, string>>;
type AllTexts = Record<string, StudyTexts>;

/** The study's text for `key` in `lang`, or `fallback` when it has none. */
export function studyText(all: AllTexts | null | undefined, lang: string, key: StudyTextKey, fallback: string): string {
  const value = all?.[lang]?.[key];
  return typeof value === 'string' && value.trim() !== '' ? value : fallback;
}

/** Before sign-in: the texts of the study a clinic code belongs to. */
export async function textsForClinicCode(code: string | undefined | null): Promise<AllTexts> {
  if (!code) return {};
  const { data, error } = await supabase.rpc('study_join_info', { p_code: code });
  if (error || !Array.isArray(data) || data.length === 0) return {};
  return (data[0].participant_texts as AllTexts) ?? {};
}

/** Signed in as a participant: the texts of their own study. */
export async function textsForOwnStudy(): Promise<AllTexts> {
  const { data: participant } = await supabase.from('participants').select('study_id').maybeSingle();
  if (!participant?.study_id) return {};
  const { data: study } = await supabase
    .from('studies')
    .select('participant_texts')
    .eq('id', participant.study_id)
    .maybeSingle();
  return (study?.participant_texts as AllTexts) ?? {};
}
