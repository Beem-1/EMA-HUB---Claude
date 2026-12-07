'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Download, Trash2, MoreHorizontal, Edit3, Send } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { useFeedback } from '@/components/UI/FeedbackProvider';
import { SegmentedControl } from '@/components/UI/SegmentedControl';
import { StudyPath } from '@/components/Scheduling/StudyPath';
import { EmptyState } from '@/components/UI/EmptyState';
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from '@/components/UI/ActionMenu';
import { SubmissionList } from '@/components/Surveys/SubmissionList';
import { QuestionsTable } from '@/components/Surveys/QuestionsTable';
import { useSurveyData } from '@/components/Surveys/useSurveyData';
import { SurveyScheduleTab } from '@/components/Scheduling/SurveyScheduleTab';
import { useSendTargets } from '@/components/Scheduling/useSendTargets';
import { ParticipationSummary } from '@/components/Surveys/ParticipationSummary';
import { fetchAll } from '@/utils/fetchAll';
import { summarizeParticipation } from '@/utils/participation';
import { rulesForMode } from '@/utils/scheduling';
import styles from './page.module.css';

import { tx, txn } from '@/utils/i18n';
export default function SurveyResponsesPage() {
  const { id } = useParams();
  const router = useRouter();
  const { toast, confirm } = useFeedback();
  const { survey, study, rules, setRules, questions, responses, safetyAlerts, loading, loadError } = useSurveyData(id);
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const activeTab = requestedTab === 'schedule' || requestedTab === 'responses' ? requestedTab : 'questions';
  // The tab lives in the address, so links can open it; Next keeps useSearchParams in step.
  const setActiveTab = (tab: 'questions' | 'schedule' | 'responses') =>
    window.history.replaceState(null, '', `?tab=${tab}`);
  const [sentCount, setSentCount] = useState(0);
  // null until read, so the page never claims "nothing sent" too early.
  const [sends, setSends] = useState<{ participant_id: string; status: string }[] | null>(null);
  const [startSending, setStartSending] = useState(false);
  const [participantId, setParticipantId] = useState<string | null>(null);
  const { surveys, participants, loaded: targetsLoaded, failed: targetsFailed } = useSendTargets(survey?.study_id);
  const [lang, setLang] = useState<'en' | 'fi'>('en');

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

  const answersUnknown = () => {
    toast(tx("The answers could not be loaded, so this is not safe to do now. Reload the page and try again."), 'error');
  };

  const handleDelete = async () => {
    if (loadError) return answersUnknown();
    if (responses.length > 0) {
      toast(
        tx("This survey already has participant answers and cannot be deleted. Edit to archive it instead."),
        'error'
      );
      return;
    }
    const ok = await confirm({
      title: tx("Delete survey?"),
      description: tx("This permanently deletes the survey and all of its questions."),
      confirmLabel: tx("Delete Survey"),
      danger: true,
    });
    if (!ok) return;

    const { data, error } = await supabase.from('surveys').delete().eq('id', id).select('id');
    if (error) {
      toast(tx("Failed to delete survey: {message}", { message: error.message }), 'error');
    } else if (!data || data.length === 0) {
      toast(tx("Survey could not be deleted because answers exist or permissions are restricted."), 'error');
    } else {
      toast(tx("Survey deleted."), 'success');
      router.push('/surveys');
    }
  };

  const handleRouteToEdit = async () => {
    if (loadError) return answersUnknown();
    if (responses.length > 0) {
      const proceed = await confirm({
        title: tx("Create versioned copy?"),
        description:
          tx("Participants have already answered this survey. Saving edits will safely publish a new active version and archive this historical version so existing data remains intact."),
        confirmLabel: tx("Continue to Editor"),
      });
      if (!proceed) return;
    }
    router.push(`/surveys/${id}/edit`);
  };

  const participation = summarizeParticipation(participants, sends ?? [], responses);
  const shownResponses = participantId ? responses.filter((r) => r.participant_id === participantId) : responses;
  const activeRules = rulesForMode(rules, study?.schedule_mode);
  const noAnswers = activeTab === 'responses' && !loading && !loadError && targetsLoaded && sends !== null && responses.length === 0;
  const ownRuleCount = activeRules.filter((r) => r.survey_id === id).length;

  return (
    <div className="fade-in">
      {loadError && (
        <p role="alert" className="bento-card" style={{ marginBottom: 'var(--space-4)', color: 'var(--danger)' }}>
          {tx("This survey could not be loaded completely, so what is shown may be missing answers. Reload the page to try again.")}
        </p>
      )}

      <header className={styles.header} style={{ marginBottom: 'var(--space-6)', flexWrap: 'wrap', gap: 'var(--space-4)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-4)' }}>
          <Link href="/surveys" className="btn" aria-label={tx("Back to surveys")}>
            <ArrowLeft size={17} />
          </Link>
          <div>
            <h1 className={styles.title} style={{ fontSize: 'var(--text-2xl)' }}>
              {lang === 'en'
                ? survey?.title || tx("Loading Survey...")
                : survey?.translations?.fi?.title || survey?.title || tx("Loading Survey...")}
            </h1>
            <span style={{ color: 'var(--foreground-muted)', fontSize: 'var(--text-sm)', fontFamily: 'var(--font-mono)' }}>
              {txn(questions.length, '{n} question', '{n} questions')} · {txn(responses.length, '{n} answer', '{n} answers')}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={handleRouteToEdit}>
            <Edit3 size={16} />
            <span>{tx("Edit Survey")}</span>
          </button>
          <button type="button" className="btn" onClick={() => router.push('/export')}>
            <Download size={16} />
            <span>{tx("Export CSV")}</span>
          </button>
          <MenuRoot>
            <MenuTrigger className="btn" aria-label={tx("More survey actions")}>
              <MoreHorizontal size={16} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent>
              <MenuItem danger onClick={handleDelete}>
                <Trash2 size={15} aria-hidden="true" />
                <span>{tx("Delete survey")}</span>
              </MenuItem>
            </MenuContent>
          </MenuRoot>
        </div>
      </header>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-5)', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <SegmentedControl
          ariaLabel={tx("Survey sections")}
          variant="pill"
          value={activeTab}
          onChange={(tab) => {
            setStartSending(false);
            setActiveTab(tab);
          }}
          options={[
            { value: 'questions', label: tx("Questions"), count: questions.length },
            { value: 'schedule', label: tx("Schedule"), count: ownRuleCount },
            { value: 'responses', label: tx("Answers") },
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
              {tx("EN · English")}
            </button>
            <button
              type="button"
              className={`btn ${lang === 'fi' ? 'btn-primary' : ''}`}
              style={{ padding: 'var(--space-2) var(--space-3)', fontSize: 'var(--text-sm)' }}
              onClick={() => setLang('fi')}
            >
              {tx("FI · Suomi")}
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
          <p style={{ color: 'var(--foreground-muted)' }}>{loading ? tx("Loading schedule...") : targetsFailed ? tx("This study's participants could not be loaded. Reload the page to try again.") : tx("This survey could not be loaded.")}</p>
        ))}

      {activeTab === 'responses' && !loading && targetsLoaded && participation.length > 0 && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <ParticipationSummary rows={participation} selectedId={participantId} onSelect={setParticipantId} />
        </div>
      )}

      {noAnswers && participation.length === 0 && (
        <EmptyState title={tx("No one has joined yet")} text={tx("Answers can arrive once people are in the study.")}>
          <Link href="/participants" className="btn btn-primary">
            {tx("Invite participants")}
          </Link>
        </EmptyState>
      )}

      {noAnswers && participation.length > 0 && (
        <EmptyState
          title={tx("Waiting for the first answer")}
          text={
            !survey?.is_active
              ? tx("This survey is archived and got no answers.")
              : sends && sends.length > 0
              ? tx("It has been sent or scheduled. Answers appear here as soon as someone replies.")
              : tx("Nobody has been sent this survey yet.")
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
              <span>{tx("Send now")}</span>
            </button>
          )}
        </EmptyState>
      )}

      {activeTab === 'responses' && !noAnswers && (
        <SubmissionList
          rows={shownResponses}
          alerts={safetyAlerts}
          questionOrder={questions.map((q) => q.id)}
          emptyText={loading ? tx("Loading answers...") : participantId ? tx("No answers from this participant yet.") : tx("No answers recorded yet.")}
        />
      )}

      {activeTab === 'questions' && <QuestionsTable questions={questions} loading={loading} lang={lang} />}
    </div>
  );
}
