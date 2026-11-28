import { supabase } from '@/utils/supabase';

// Study data export: one row per answer (long format) plus a codebook.
// Everything is read with the signed-in researcher's own access, so the
// export contains exactly what the study's team may see.

type Row = Record<string, unknown>;

const PAGE = 1000; // PostgREST returns at most this many rows per request

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    if (data && data.length > PAGE) throw new Error('the server ignored paging; export stopped');
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

interface Question {
  id: string;
  survey_id: string;
  question_type: string;
  text: string;
  options: { choices?: string[]; min?: number; max?: number; allowMultiple?: boolean; is_instruction?: boolean } | null;
  order_index: number;
  translations: { fi?: { text?: string; options?: { choices?: string[] } } } | null;
}

interface Survey {
  id: string;
  title: string;
  is_active: boolean | null;
  trigger_type: string | null;
}

interface Participant {
  id: string;
  access_code: string;
  is_test: boolean | null;
  language: string | null;
  estimated_session_date: string | null;
  actual_session_date: string | null;
  created_at: string;
}

interface Response {
  id: string;
  participant_id: string;
  survey_id: string;
  question_id: string;
  schedule_id: string | null;
  answer_value: { value?: unknown } | null;
  created_at: string;
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'string' ? v : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: Row[]): string {
  // BOM so Excel opens UTF-8 (Finnish characters) correctly.
  return '﻿' + [header.join(','), ...rows.map((r) => header.map((h) => csvCell(r[h])).join(','))].join('\r\n') + '\r\n';
}

export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** 0-based position of a choice answer in the English or Finnish option list. */
function optionIndex(q: Question, value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const lists = [q.options?.choices, q.translations?.fi?.options?.choices];
  for (const list of lists) {
    const i = list?.indexOf(value) ?? -1;
    if (i >= 0) return i;
  }
  return null;
}

function daysBetween(fromDate: string | null, at: string): number | null {
  if (!fromDate) return null;
  const start = Date.parse(`${fromDate}T00:00:00Z`);
  const day = Date.parse(at.slice(0, 10) + 'T00:00:00Z');
  return Math.round((day - start) / 86400000);
}

export interface StudyExport {
  answers: string;
  codebook: string;
  answerCount: number;
  participantCount: number;
}

export async function buildStudyExport(studyId: string, includeTest: boolean): Promise<StudyExport> {
  const surveys = await fetchAll<Survey>((a, b) =>
    supabase.from('surveys').select('id, title, is_active, trigger_type').eq('study_id', studyId).order('created_at').range(a, b)
  );
  const surveyIds = surveys.map((s) => s.id);
  const surveyById = new Map(surveys.map((s) => [s.id, s]));

  const questions = surveyIds.length
    ? await fetchAll<Question>((a, b) =>
        supabase
          .from('questions')
          .select('id, survey_id, question_type, text, options, order_index, translations')
          .in('survey_id', surveyIds)
          .order('survey_id')
          .order('order_index')
          .range(a, b)
      )
    : [];
  const questionById = new Map(questions.map((q) => [q.id, q]));

  let participants = await fetchAll<Participant>((a, b) =>
    supabase
      .from('participants')
      .select('id, access_code, is_test, language, estimated_session_date, actual_session_date, created_at')
      .eq('study_id', studyId)
      .order('created_at')
      .range(a, b)
  );
  if (!includeTest) participants = participants.filter((p) => !p.is_test);
  const participantById = new Map(participants.map((p) => [p.id, p]));

  const responses = surveyIds.length
    ? await fetchAll<Response>((a, b) =>
        supabase
          .from('responses')
          .select('id, participant_id, survey_id, question_id, schedule_id, answer_value, created_at')
          .in('survey_id', surveyIds)
          .order('created_at')
          .order('id')
          .range(a, b)
      )
    : [];

  const answerRows: Row[] = [];
  for (const r of responses) {
    const p = participantById.get(r.participant_id);
    if (!p) continue; // test participant left out, or not in this study
    const q = questionById.get(r.question_id);
    const s = surveyById.get(r.survey_id);
    const value = r.answer_value?.value;
    const sessionDate = p.actual_session_date ?? p.estimated_session_date;
    const isChoice = q?.question_type === 'multiple_choice';
    answerRows.push({
      participant: p.access_code,
      is_test: p.is_test ? 1 : 0,
      participant_language: p.language,
      survey: s?.title,
      survey_id: r.survey_id,
      question_id: r.question_id,
      question_order: q?.order_index,
      question_type: q?.question_type,
      question_text: q?.text,
      answer: Array.isArray(value) ? value.join(' | ') : value,
      answer_number: typeof value === 'number' ? value : isChoice ? optionIndex(q!, value) : null,
      answered_at_utc: r.created_at,
      session_date: sessionDate,
      session_date_is_actual: p.actual_session_date ? 1 : 0,
      day_relative_to_session: daysBetween(sessionDate, r.created_at),
      schedule_id: r.schedule_id,
    });
  }

  const codebookRows: Row[] = questions.map((q) => {
    const s = surveyById.get(q.survey_id);
    const choices = q.options?.choices ?? [];
    const fiChoices = q.translations?.fi?.options?.choices ?? [];
    return {
      survey: s?.title,
      survey_id: q.survey_id,
      survey_active: s?.is_active ? 1 : 0,
      survey_trigger: s?.trigger_type,
      question_id: q.id,
      question_order: q.order_index,
      question_type: q.question_type,
      instruction_only: q.options?.is_instruction ? 1 : 0,
      text_en: q.text,
      text_fi: q.translations?.fi?.text,
      answer_number_means:
        q.question_type === 'slider'
          ? `slider value ${q.options?.min ?? 0}-${q.options?.max ?? 100}`
          : q.question_type === 'multiple_choice'
            ? choices.map((c, i) => `${i} = ${c}${fiChoices[i] ? ` / ${fiChoices[i]}` : ''}`).join('; ')
            : '',
      multiple_answers_allowed: q.options?.allowMultiple ? 1 : 0,
    };
  });

  return {
    answers: toCsv(
      [
        'participant', 'is_test', 'participant_language', 'survey', 'survey_id', 'question_id', 'question_order',
        'question_type', 'question_text', 'answer', 'answer_number', 'answered_at_utc', 'session_date',
        'session_date_is_actual', 'day_relative_to_session', 'schedule_id',
      ],
      answerRows
    ),
    codebook: toCsv(
      [
        'survey', 'survey_id', 'survey_active', 'survey_trigger', 'question_id', 'question_order', 'question_type',
        'instruction_only', 'text_en', 'text_fi', 'answer_number_means', 'multiple_answers_allowed',
      ],
      codebookRows
    ),
    answerCount: answerRows.length,
    participantCount: new Set(answerRows.map((r) => r.participant)).size,
  };
}
