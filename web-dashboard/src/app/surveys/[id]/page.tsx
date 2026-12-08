'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Download, Trash2, LayoutList, MessageSquareText, Edit3 } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { formatDateTime } from '@/utils/format';
import { useFeedback } from '@/components/UI/FeedbackProvider';
import type { SurveyRow } from '@/types/ema';
import styles from './page.module.css';

interface SurveyQuestionDetail {
  id: string;
  order_index: number;
  text: string;
  text_fi?: string | null;
  question_type: string;
  required?: boolean;
  options?: {
    min?: number;
    max?: number;
    minLabel?: string;
    maxLabel?: string;
    choices?: string[];
    [key: string]: unknown;
  } | null;
  options_fi?: {
    minLabel?: string;
    maxLabel?: string;
    choices?: string[];
    [key: string]: unknown;
  } | null;
  translations?: Record<string, { text?: string; options?: { minLabel?: string; maxLabel?: string; choices?: string[] } }> | null;
}

interface SurveyResponseDetail {
  id: string;
  created_at: string;
  participant_id: string;
  question_id: string;
  answer_value: unknown;
  paradata?: Record<string, unknown> | null;
  participants?: { access_code?: string } | null;
  questions?: { text?: string; question_type?: string; options?: SurveyQuestionDetail['options'] } | null;
}

export default function SurveyResponsesPage() {
  const { id } = useParams();
  const router = useRouter();
  const { toast, confirm } = useFeedback();
  const [survey, setSurvey] = useState<SurveyRow | null>(null);
  const [responses, setResponses] = useState<SurveyResponseDetail[]>([]);
  const [questions, setQuestions] = useState<SurveyQuestionDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'questions' | 'responses'>('questions');
  const [lang, setLang] = useState<'en' | 'fi'>('en');

  useEffect(() => {
    async function loadData() {
      const { data: surveyData } = await supabase
        .from('surveys')
        .select('*')
        .eq('id', id)
        .single();

      setSurvey(surveyData);

      const { data: qData } = await supabase
        .from('questions')
        .select('*')
        .eq('survey_id', id)
        .order('order_index', { ascending: true });

      if (qData) setQuestions(qData);

      const [{ data: responseData, error }] = await Promise.all([
        supabase
          .from('responses')
          .select(
            `
            id,
            created_at,
            participant_id,
            question_id,
            answer_value,
            paradata,
            participants(access_code),
            questions(text, question_type, options)
          `
          )
          .eq('survey_id', id)
          .order('created_at', { ascending: false }),
      ]);

      if (error) console.error(error);
      else setResponses((responseData || []) as unknown as SurveyResponseDetail[]);

      setLoading(false);
    }

    if (id) loadData();
  }, [id]);

  const handleDelete = async () => {
    if (responses.length > 0) {
      toast(
        'This survey already has participant answers and cannot be deleted. Edit to archive it instead.',
        'error'
      );
      return;
    }
    const ok = await confirm({
      title: 'Delete survey instrument?',
      description: 'This permanently deletes the survey and all of its questions.',
      confirmLabel: 'Delete Survey',
      danger: true,
    });
    if (!ok) return;

    const { data, error } = await supabase.from('surveys').delete().eq('id', id).select('id');
    if (error) {
      toast(`Failed to delete survey: ${error.message}`, 'error');
    } else if (!data || data.length === 0) {
      toast('Survey could not be deleted because answers exist or permissions are restricted.', 'error');
    } else {
      toast('Survey deleted.', 'success');
      router.push('/surveys');
    }
  };

  const handleRouteToEdit = async () => {
    if (responses.length > 0) {
      const proceed = await confirm({
        title: 'Create versioned copy?',
        description:
          'Participants have already answered this survey. Saving edits will safely publish a new active version and archive this historical version so existing data remains intact.',
        confirmLabel: 'Continue to Editor',
      });
      if (!proceed) return;
    }
    router.push(`/surveys/${id}/edit`);
  };

  return (
    <div className="fade-in">
      <header className={styles.header} style={{ marginBottom: 'var(--space-6)', flexWrap: 'wrap', gap: 'var(--space-4)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
          <Link href="/surveys" className="btn" aria-label="Back to surveys">
            <ArrowLeft size={17} />
          </Link>
          <div>
            <h1 className={styles.title} style={{ fontSize: 'var(--text-2xl)' }}>
              {lang === 'en'
                ? survey?.title || 'Loading Survey...'
                : survey?.translations?.fi?.title || survey?.title || 'Loading Survey...'}
            </h1>
            <span style={{ color: 'var(--foreground-muted)', fontSize: 'var(--text-sm)', fontFamily: 'var(--font-mono)' }}>
              {questions.length} items · {responses.length} logged answers
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={handleRouteToEdit}>
            <Edit3 size={16} />
            <span>Edit Instrument</span>
          </button>
          <button type="button" className="btn btn-danger" onClick={handleDelete}>
            <Trash2 size={16} />
            <span>Delete</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={() => router.push('/export')}>
            <Download size={16} />
            <span>Export CSV</span>
          </button>
        </div>
      </header>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-5)', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <button
            type="button"
            className={`btn ${activeTab === 'questions' ? 'btn-primary' : ''}`}
            onClick={() => setActiveTab('questions')}
          >
            <LayoutList size={16} />
            <span>Questions ({questions.length})</span>
          </button>
          <button
            type="button"
            className={`btn ${activeTab === 'responses' ? 'btn-primary' : ''}`}
            onClick={() => setActiveTab('responses')}
          >
            <MessageSquareText size={16} />
            <span>Participant Answers ({responses.length})</span>
          </button>
        </div>

        {activeTab === 'questions' && (
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button
              type="button"
              className={`btn ${lang === 'en' ? 'btn-primary' : ''}`}
              style={{ padding: 'var(--space-2) var(--space-3)', fontSize: 'var(--text-sm)' }}
              onClick={() => setLang('en')}
            >
              EN · English
            </button>
            <button
              type="button"
              className={`btn ${lang === 'fi' ? 'btn-primary' : ''}`}
              style={{ padding: 'var(--space-2) var(--space-3)', fontSize: 'var(--text-sm)' }}
              onClick={() => setLang('fi')}
            >
              FI · Suomi
            </button>
          </div>
        )}
      </div>

      <div className={`${styles.tableContainer} bento-card`} style={{ overflowX: 'auto' }}>
        {activeTab === 'questions' && (
          <table className={styles.table}>
            <thead>
              <tr>
                <th style={{ width: '80px' }}>Order</th>
                <th style={{ width: '160px' }}>Type</th>
                <th>Question Prompt</th>
                <th>Scale / Options</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--foreground-muted)' }}>
                    Loading structure...
                  </td>
                </tr>
              ) : questions.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--foreground-muted)' }}>
                    This survey has no questions defined.
                  </td>
                </tr>
              ) : (
                questions.map((q, index) => (
                  <tr key={q.id}>
                    <td style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-sage-deep)' }}>
                      #{index + 1}
                    </td>
                    <td>
                      <span className="code-chip" style={{ textTransform: 'capitalize' }}>
                        {q.options?.is_instruction ? 'instruction' : q.question_type.replace('_', ' ')}
                      </span>
                    </td>
                    <td style={{ fontWeight: 500 }}>
                      {lang === 'en'
                        ? q.text
                        : q.translations?.fi?.text || (
                            <span style={{ color: 'var(--foreground-muted)' }}>
                              {q.text} <em>(EN fallback)</em>
                            </span>
                          )}
                    </td>
                    <td style={{ color: 'var(--foreground-muted)', fontSize: 'var(--text-sm)', fontFamily: 'var(--font-mono)' }}>
                      <div>
                        {q.options?.choices
                          ? q.options.choices.join(' · ')
                          : q.options?.scale !== undefined
                          ? `1 – ${q.options.scale} scale`
                          : q.options?.min !== undefined
                          ? `${q.options.min} – ${q.options.max}`
                          : q.options?.is_instruction
                          ? 'Read-only prompt'
                          : 'Free text'}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {activeTab === 'responses' && (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Participant</th>
                <th>Question</th>
                <th>Answer Logged</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--foreground-muted)' }}>
                    Loading answers...
                  </td>
                </tr>
              ) : responses.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--foreground-muted)' }}>
                    No participant answers recorded yet.
                  </td>
                </tr>
              ) : (
                responses.map((r) => {
                  const answerObj =
                    typeof r.answer_value === 'object' && r.answer_value !== null
                      ? (r.answer_value as { value?: unknown })
                      : null;
                  const rawAnswer = answerObj
                    ? answerObj.value ?? JSON.stringify(r.answer_value)
                    : r.answer_value;
                  return (
                    <tr
                      key={r.id}
                    >
                      <td style={{ color: 'var(--foreground-muted)', fontSize: 'var(--text-sm)' }} className="tabular-nums">
                        {formatDateTime(r.created_at)}
                      </td>
                      <td>
                        <span className="code-chip">{r.participants?.access_code || 'Unknown'}</span>
                      </td>
                      <td style={{ maxWidth: '340px' }}>{r.questions?.text || 'Question'}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                          <span className="code-chip">
                            {String(rawAnswer)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
