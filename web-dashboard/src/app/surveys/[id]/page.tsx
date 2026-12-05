'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Download, Trash2, Edit3, AlertTriangle, Send } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { formatDateTime } from '@/utils/format';
import { describePipedText } from '@/utils/readableText';
import { useFeedback } from '@/components/UI/FeedbackProvider';
import { useStudy } from '@/components/StudyContext/StudyContext';
import { SegmentedControl } from '@/components/UI/SegmentedControl';
import { StudyPath } from '@/components/Scheduling/StudyPath';
import { EmptyState } from '@/components/UI/EmptyState';
import { SurveyScheduleTab } from '@/components/Scheduling/SurveyScheduleTab';
import { useSendTargets } from '@/components/Scheduling/useSendTargets';
import { ParticipationSummary } from '@/components/Surveys/ParticipationSummary';
import { fetchAll } from '@/utils/fetchAll';
import { summarizeParticipation } from '@/utils/participation';
import { rulesForMode, type ScheduleRule } from '@/utils/scheduling';
import type { StudySummary, SurveyRow } from '@/types/ema';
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
    safety_threshold?: { operator?: string; value?: number };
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
  schedule_id?: string | null;
  answer_value: unknown;
  paradata?: {
    safety_popup_triggered?: boolean;
    lowered_after_popup?: boolean;
    [key: string]: unknown;
  } | null;
  participants?: { access_code?: string } | null;
  questions?: { text?: string; question_type?: string; options?: SurveyQuestionDetail['options'] } | null;
}

interface SurveySafetyAlert {
  id: string;
  participant_id: string;
  question_id?: string | null;
  status: string;
  created_at: string;
}

export default function SurveyResponsesPage() {
  const { id } = useParams();
  const router = useRouter();
  const { toast, confirm } = useFeedback();
  const [survey, setSurvey] = useState<SurveyRow | null>(null);
  const [responses, setResponses] = useState<SurveyResponseDetail[]>([]);
  const [questions, setQuestions] = useState<SurveyQuestionDetail[]>([]);
  const [safetyAlerts, setSafetyAlerts] = useState<SurveySafetyAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const activeTab = requestedTab === 'schedule' || requestedTab === 'responses' ? requestedTab : 'questions';
  // The tab lives in the address, so links can open it; Next keeps useSearchParams in step.
  const setActiveTab = (tab: 'questions' | 'schedule' | 'responses') =>
    window.history.replaceState(null, '', `?tab=${tab}`);
  const { setActiveStudy } = useStudy();
  const [study, setStudy] = useState<StudySummary | null>(null);
  const [sentCount, setSentCount] = useState(0);
  const [rules, setRules] = useState<ScheduleRule[]>([]);
  // null until read, so the page never claims "nothing sent" too early.
  const [sends, setSends] = useState<{ participant_id: string; status: string }[] | null>(null);
  const [startSending, setStartSending] = useState(false);
  const [participantId, setParticipantId] = useState<string | null>(null);
  const { surveys, participants, loaded: targetsLoaded } = useSendTargets(survey?.study_id);
  const [lang, setLang] = useState<'en' | 'fi'>('en');

  useEffect(() => {
    async function loadData() {
      const { data: surveyData } = await supabase
        .from('surveys')
        .select('*')
        .eq('id', id)
        .single();

      setSurvey(surveyData);

      if (surveyData?.study_id) {
        const [{ data: studyData }, { data: ruleData }] = await Promise.all([
          supabase.from('studies').select('*').eq('id', surveyData.study_id).single(),
          supabase
            .from('study_protocols')
            .select('*, surveys(title)')
            .eq('study_id', surveyData.study_id)
            .order('offset_days', { ascending: true }),
        ]);
        setStudy(studyData);
        setRules(ruleData || []);
        if (studyData) setActiveStudy(studyData);
      }

      const { data: qData } = await supabase
        .from('questions')
        .select('*')
        .eq('survey_id', id)
        .order('order_index', { ascending: true });

      if (qData) setQuestions(qData);

      const [responseRows, { data: alertData }] = await Promise.all([
        fetchAll<SurveyResponseDetail>((from, to) =>
          supabase
            .from('responses')
            .select(
              `
              id,
              created_at,
              participant_id,
              question_id,
              schedule_id,
              answer_value,
              paradata,
              participants(access_code),
              questions(text, question_type, options)
            `
            )
            .eq('survey_id', id)
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to) as unknown as PromiseLike<{ data: SurveyResponseDetail[] | null; error: { message: string } | null }>
        ).catch((error: unknown) => {
          console.error(error);
          return [] as SurveyResponseDetail[];
        }),
        supabase.from('safety_alerts').select('*').eq('survey_id', id),
      ]);

      setResponses(responseRows);
      setSafetyAlerts(alertData || []);

      setLoading(false);
    }

    if (id) loadData();
  }, [id, setActiveStudy]);

  // Prompt statuses change as people answer, so read them each time the answers are opened.
  useEffect(() => {
    if (activeTab !== 'responses') return;
    let cancelled = false;
    fetchAll<{ participant_id: string; status: string }>((from, to) =>
      supabase.from('schedules').select('participant_id, status').eq('survey_id', id).order('id').range(from, to)
    )
      .then((rows) => {
        if (!cancelled) setSends(rows);
      })
      .catch((error: unknown) => console.error(error));
    return () => {
      cancelled = true;
    };
  }, [id, activeTab]);

  const handleDelete = async () => {
    if (responses.length > 0) {
      toast(
        'This survey already has participant answers and cannot be deleted. Edit to archive it instead.',
        'error'
      );
      return;
    }
    const ok = await confirm({
      title: 'Delete survey?',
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

  const participation = summarizeParticipation(participants, sends ?? [], responses);
  const shownResponses = participantId ? responses.filter((r) => r.participant_id === participantId) : responses;
  const activeRules = rulesForMode(rules, study?.schedule_mode);
  const noAnswers = activeTab === 'responses' && !loading && targetsLoaded && sends !== null && responses.length === 0;
  const ownRuleCount = activeRules.filter((r) => r.survey_id === id).length;

  return (
    <div className="fade-in">
      <header className={styles.header} style={{ marginBottom: 'var(--space-6)', flexWrap: 'wrap', gap: 'var(--space-4)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-4)' }}>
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
            <span>Edit Survey</span>
          </button>
          <button type="button" className="btn btn-danger" onClick={handleDelete}>
            <Trash2 size={16} />
            <span>Delete</span>
          </button>
          <button type="button" className="btn" onClick={() => router.push('/export')}>
            <Download size={16} />
            <span>Export CSV</span>
          </button>
        </div>
      </header>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-5)', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <SegmentedControl
          ariaLabel="Survey sections"
          variant="pill"
          value={activeTab}
          onChange={(tab) => {
            setStartSending(false);
            setActiveTab(tab);
          }}
          options={[
            { value: 'questions', label: 'Questions', count: questions.length },
            { value: 'schedule', label: 'Schedule', count: ownRuleCount },
            { value: 'responses', label: 'Responses' },
          ]}
        />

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

      {/* Under the tabs, so it is seen at once and the tabs never move when it hides. */}
      {survey?.is_active && study && targetsLoaded && !loading && (
        <div style={{ marginBottom: 'var(--space-5)' }}>
          <StudyPath
            studyId={study.id}
            scheduleMode={study.schedule_mode}
            surveyId={survey.id}
            refreshKey={`${activeRules.length}-${participants.length}-${sentCount}`}
            currentHref={`/surveys/${survey.id}?tab=${activeTab}`}
          />
        </div>
      )}

      {activeTab === 'schedule' &&
        (survey && study && targetsLoaded ? (
          <SurveyScheduleTab
            key={survey.id}
            survey={survey}
            study={study}
            rules={rules}
            onRulesChange={setRules}
            onSent={() => setSentCount((c) => c + 1)}
            startSending={startSending}
            surveys={surveys}
            participants={participants}
          />
        ) : (
          <p style={{ color: 'var(--foreground-muted)' }}>{loading ? 'Loading schedule...' : 'This survey could not be loaded.'}</p>
        ))}

      {activeTab === 'responses' && !loading && targetsLoaded && participation.length > 0 && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <ParticipationSummary rows={participation} selectedId={participantId} onSelect={setParticipantId} />
        </div>
      )}

      {noAnswers && participation.length === 0 && (
        <EmptyState title="No one has joined yet" text="Answers can arrive once people are in the study.">
          <Link href="/participants" className="btn btn-primary">
            Invite participants
          </Link>
        </EmptyState>
      )}

      {noAnswers && participation.length > 0 && (
        <EmptyState
          title="Waiting for the first answer"
          text={
            !survey?.is_active
              ? 'This survey is archived and got no answers.'
              : sends && sends.length > 0
              ? 'Prompts are on their way. Answers appear here as soon as someone replies.'
              : 'Nobody has been sent this survey yet.'
          }
        >
          {survey?.is_active && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setStartSending(true);
                setActiveTab('schedule');
              }}
            >
              <Send size={16} aria-hidden="true" />
              <span>Send now</span>
            </button>
          )}
        </EmptyState>
      )}

      {activeTab !== 'schedule' && !noAnswers && (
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
                      {lang === 'en' ? (
                        describePipedText(q.text)
                      ) : q.translations?.fi?.text ? (
                        describePipedText(q.translations.fi.text)
                      ) : (
                        <span style={{ color: 'var(--foreground-muted)' }}>
                          {describePipedText(q.text)} <em>(EN fallback)</em>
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
                      {q.options?.safety_threshold && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 'var(--space-1)',
                            marginTop: 'var(--space-1)',
                            padding: '0.18rem var(--space-2)',
                            borderRadius: 'var(--radius-full)',
                            background: 'var(--danger-bg)',
                            color: 'var(--danger)',
                            fontSize: 'var(--text-xs)',
                            fontWeight: 700,
                            fontFamily: 'inherit',
                          }}
                        >
                          <AlertTriangle size={11} />
                          <span>
                            Clinical trigger {q.options.safety_threshold.operator === 'lte' ? '≤' : '≥'}{' '}
                            {q.options.safety_threshold.value}
                          </span>
                        </span>
                      )}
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
              ) : shownResponses.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--foreground-muted)' }}>
                    {participantId ? 'No answers from this participant yet.' : 'No participant answers recorded yet.'}
                  </td>
                </tr>
              ) : (
                shownResponses.map((r) => {
                  const answerObj =
                    typeof r.answer_value === 'object' && r.answer_value !== null
                      ? (r.answer_value as { value?: unknown })
                      : null;
                  const rawAnswer = answerObj
                    ? answerObj.value ?? JSON.stringify(r.answer_value)
                    : r.answer_value;
                  const threshold = r.questions?.options?.safety_threshold;
                  const numVal = Number(rawAnswer);
                  const crossedThreshold = Boolean(
                    threshold &&
                      !isNaN(numVal) &&
                      (threshold.operator === 'lte'
                        ? numVal <= Number(threshold.value)
                        : numVal >= Number(threshold.value))
                  );
                  const respMs = Date.parse(r.created_at);
                  const matchingAlert = safetyAlerts.find((a) => {
                    if (a.participant_id !== r.participant_id || a.question_id !== r.question_id) return false;
                    const alertMs = Date.parse(a.created_at);
                    return !Number.isNaN(respMs) && !Number.isNaN(alertMs) && Math.abs(alertMs - respMs) <= 60_000;
                  });
                  const triggeredSafety =
                    Boolean(r.paradata?.safety_popup_triggered) ||
                    Boolean(matchingAlert) ||
                    crossedThreshold;
                  const loweredAfterPopup = Boolean(r.paradata?.lowered_after_popup);

                  return (
                    <tr
                      key={r.id}
                      style={triggeredSafety ? { background: 'rgba(220, 38, 38, 0.04)' } : undefined}
                    >
                      <td style={{ color: 'var(--foreground-muted)', fontSize: 'var(--text-sm)' }} className="tabular-nums">
                        {formatDateTime(r.created_at)}
                      </td>
                      <td>
                        <span className="code-chip">{r.participants?.access_code || 'Unknown'}</span>
                      </td>
                      <td style={{ maxWidth: '340px' }}>{describePipedText(r.questions?.text || 'Question')}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                          <span
                            className="code-chip"
                            style={{
                              background: triggeredSafety ? 'var(--danger-bg)' : 'var(--surface-muted)',
                              color: triggeredSafety ? 'var(--danger)' : 'var(--foreground)',
                              fontWeight: triggeredSafety ? 700 : undefined,
                            }}
                          >
                            {String(rawAnswer)}
                          </span>
                          {triggeredSafety && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 'var(--space-1)',
                                padding: 'var(--space-1) var(--space-2)',
                                borderRadius: 'var(--radius-full)',
                                background: 'var(--danger-bg)',
                                color: 'var(--danger)',
                                fontSize: 'var(--text-xs)',
                                fontWeight: 700,
                              }}
                              title={
                                matchingAlert
                                  ? `Safety alert (${matchingAlert.status})`
                                  : 'Clinical safety threshold triggered'
                              }
                            >
                              <AlertTriangle size={12} />
                              <span>
                                Clinical Trigger
                                {threshold
                                  ? ` (${threshold.operator === 'lte' ? '≤' : '≥'} ${threshold.value})`
                                  : ''}
                              </span>
                            </span>
                          )}
                          {loweredAfterPopup && (
                            <span
                              style={{
                                fontSize: 'var(--text-xs)',
                                fontWeight: 600,
                                color: 'var(--warning)',
                              }}
                            >
                              Lowered after popup
                            </span>
                          )}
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
      )}

    </div>
  );
}
