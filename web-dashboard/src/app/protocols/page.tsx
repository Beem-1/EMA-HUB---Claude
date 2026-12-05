'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Calendar, ArrowUpRight, Copy, ChevronDown, LayoutTemplate } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { formatDate } from '@/utils/format';
import { useStudy } from '@/components/StudyContext/StudyContext';
import { Modal, useFeedback } from '@/components/UI/FeedbackProvider';
import { InfoGuide } from '@/components/UI/InfoGuide';
import { STUDY_TEMPLATES, type StudyTemplate } from '@/utils/studyTemplates';
import { logAudit } from '@/utils/audit';
import { nextStep } from '@/utils/nextStep';
import { isSchedulable, rulesForMode, timedFirst, type RulePhase } from '@/utils/scheduling';
import type { StudySummary, ScheduleMode } from '@/types/ema';
import styles from './page.module.css';

function localToDbTime(local: string) {
  const clean = local.trim();
  return clean.length >= 5 ? `${clean.slice(0, 5)}:00` : '09:00:00';
}

export default function ProtocolsPage() {
  const router = useRouter();
  const { activeStudy, setActiveStudy, retry } = useStudy();
  const { toast } = useFeedback();
  const [studies, setStudies] = useState<StudySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [contents, setContents] = useState<{
    surveys: { id: string; study_id: string; is_active?: boolean; trigger_type?: string | null }[];
    rules: { study_id: string; survey_id: string; phase: RulePhase }[];
    participants: { study_id: string; status?: string | null }[];
  } | null>(null);
  const [showAllWhenNone, setShowAllWhenNone] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [studyName, setStudyName] = useState('');
  const [clinicCode, setClinicCode] = useState('');
  const [scheduleMode, setScheduleMode] = useState<'enrollment' | 'anchor_event' | 'manual'>('enrollment');
  const [anchorLabel, setAnchorLabel] = useState('');
  const [creating, setCreating] = useState(false);
  const [template, setTemplate] = useState<StudyTemplate | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);

  const pickTemplate = (t: StudyTemplate | null) => {
    setTemplate(t);
    setShowTemplates(false);
    if (t) {
      setScheduleMode('enrollment');
      if (!studyName.trim()) setStudyName(t.suggestedStudyName);
      if (!clinicCode.trim()) setClinicCode(t.suggestedCode);
    }
  };

  const applyTemplate = async (studyId: string, t: StudyTemplate) => {
    const { data: survey, error: sErr } = await supabase
      .from('surveys')
      .insert([{ study_id: studyId, title: t.survey.title, description: t.survey.description, is_active: true, trigger_type: 'scheduled' }])
      .select()
      .single();
    if (sErr || !survey) return false;
    const rows = t.survey.questions.map((q, i) => ({
      survey_id: survey.id,
      question_type: q.type,
      text: q.text,
      options: q.optional ? { ...(q.options || {}), is_optional: true } : q.options || null,
      order_index: i,
    }));
    const { error: qErr } = await supabase.from('questions').insert(rows);
    if (qErr) return false;
    const { error: rErr } = await supabase.from('study_protocols').insert([
      {
        study_id: studyId,
        phase: 'enrollment',
        survey_id: survey.id,
        offset_days: t.rule.offset_days,
        time_of_day: null,
        window_start: localToDbTime(t.rule.window_start),
        window_end: localToDbTime(t.rule.window_end),
        recurrence: t.rule.recurrence,
        recurrence_end_offset_days: t.rule.recurrence_end_offset_days,
        prompts_per_day: t.rule.prompts_per_day,
        min_gap_minutes: t.rule.min_gap_minutes,
        expiry_minutes: t.rule.expiry_minutes,
      },
    ]);
    return !rErr;
  };

  useEffect(() => {
    async function fetchStudies() {
      const { data, error } = await supabase
        .from('studies')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) console.error('Error fetching studies:', error);
      else setStudies(data || []);
      setLoading(false);
    }
    fetchStudies();
  }, []);

  // What each study already contains, for the counts and the next step on its card.
  useEffect(() => {
    let cancelled = false;
    async function fetchContents() {
      const [surveys, rules, participants] = await Promise.all([
        supabase.from('surveys').select('id, study_id, is_active, trigger_type'),
        supabase.from('study_protocols').select('study_id, survey_id, phase'),
        supabase.from('participants').select('study_id, status'),
      ]);
      if (cancelled || surveys.error || rules.error || participants.error) return;
      setContents({ surveys: surveys.data || [], rules: rules.data || [], participants: participants.data || [] });
    }
    void fetchContents();
    return () => {
      cancelled = true;
    };
  }, [studies.length]);

  const describeStudy = (study: StudySummary) => {
    if (!contents) return null;
    const surveyIds = timedFirst(contents.surveys.filter((s) => s.study_id === study.id && s.is_active)).map((s) => s.id);
    const ownRules = rulesForMode(contents.rules.filter((r) => r.study_id === study.id), study.schedule_mode);
    const scheduledSurveyIds = ownRules.map((r) => r.survey_id);
    const participantCount = contents.participants.filter((p) => p.study_id === study.id && isSchedulable(p)).length;
    const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
    return {
      summary: [
        count(surveyIds.length, 'survey'),
        count(ownRules.length, 'schedule'),
        count(participantCount, 'participant'),
      ].join(' · '),
      next: nextStep({
        studyId: study.id,
        scheduleMode: study.schedule_mode || 'enrollment',
        surveyIds,
        scheduledSurveyIds,
        participantCount,
      }),
    };
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = studyName.trim();
    const formattedCode = clinicCode.trim().toUpperCase();

    if (!trimmedName) {
      toast('Please enter a study name.', 'error');
      return;
    }
    if (!/^[A-Z0-9-]{5,40}$/.test(formattedCode)) {
      toast('Join code must be 5–40 uppercase letters, digits, or hyphens.', 'error');
      return;
    }

    setCreating(true);
    const { data, error } = await supabase.rpc('create_study', {
      p_name: trimmedName,
      p_clinic_code: formattedCode,
      p_schedule_mode: scheduleMode,
      p_anchor_label: scheduleMode === 'anchor_event' ? anchorLabel.trim() || 'Anchor Event' : null,
    });
    const created = Array.isArray(data) ? data[0] : null;
    setCreating(false);

    if (error) {
      toast(`Failed to create study: ${error.message}`, 'error');
    } else if (created) {
      let templateOk = true;
      if (template) templateOk = await applyTemplate(created.id, template);
      void logAudit(created.id, 'Study created', template ? `${created.name} (template: ${template.name})` : created.name);
      setStudies([created, ...studies]);
      router.push(`/protocols/${created.id}`);
      setActiveStudy(created);
      retry();
      setModalOpen(false);
      setStudyName('');
      setClinicCode('');
      setScheduleMode('enrollment');
      setAnchorLabel('');
      setTemplate(null);
      setShowTemplates(false);
      if (template && !templateOk) {
        toast('Study created, but the template could not be fully applied. Add the survey manually.', 'error');
      } else {
        toast(
          template
            ? `Created "${created.name}" with survey and schedule from template.`
            : `Created study "${created.name}" (${created.clinic_code})`,
          'success'
        );
      }
    }
  };

  const copyCode = async (e: React.MouseEvent, code: string) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      toast(`Copied join code ${code}`, 'success');
    } catch {
      toast(`Join code: ${code}`, 'info');
    }
  };

  const modeBadgeLabel = (s: StudySummary) => {
    const mode = s.schedule_mode || 'enrollment';
    if (mode === 'enrollment') return 'Schedules start when a participant joins';
    if (mode === 'manual') return 'Surveys are sent by hand';
    return `Schedules run around ${s.anchor_label || 'an event date'}`;
  };

  return (
    <div className="fade-in">
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Studies</h1>
          <p style={{ margin: 'var(--space-1) 0 0', color: 'var(--foreground-muted)', fontSize: 'var(--text-md)' }}>
            A study holds its surveys, their schedules and its participants.
          </p>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="btn btn-primary">
          <Plus size={17} />
          <span>New Study</span>
        </button>
      </header>

      <InfoGuide
        storageKey="studies_list"
        title="What is a Research Study & which scheduling mode should I pick?"
        summary="Each study is a separate, GDPR-isolated workspace with its own join code, surveys, timing rules, and participant roster. Pick the scheduling mode that fits your research design:"
        examples={[
          {
            label: 'Start on Enrollment (Most Popular)',
            text: 'As soon as a participant joins on their phone, their Day 1 → Day 14 (or 30) survey schedule starts automatically. Ideal for sleep diaries, mood/stress tracking, workplace wellbeing, and student studies.',
          },
          {
            label: 'Around an Anchor Event',
            text: 'Schedules surveys before and after a specific date (e.g., 7 days before and 14 days after an Exam Day, Workshop, Marathon, or Lab Visit).',
          },
          {
            label: 'By Hand Only',
            text: 'No automatic schedules. You send each survey yourself from the survey, on its Schedule tab.',
          },
        ]}
      />

      {loading ? (
        <div className="bento-card" style={{ textAlign: 'center', padding: 'var(--space-12)', color: 'var(--foreground-muted)' }}>
          Loading studies...
        </div>
      ) : !activeStudy && !showAllWhenNone ? (
        <div className="bento-card fade-in" style={{ textAlign: 'center', padding: '4rem var(--space-8)' }}>
          <h3 style={{ marginTop: 0, marginBottom: 'var(--space-2)', fontSize: 'var(--text-xl)' }}>No Study Selected</h3>
          <p className="prose" style={{ color: 'var(--foreground-muted)', margin: '0 auto var(--space-6)' }}>
            Choose a study from the study menu at the top, or create a new study protocol to configure timelines, consent notices, and your research team.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setModalOpen(true)} className="btn btn-primary">
              <Plus size={17} />
              <span>New Study</span>
            </button>
            {studies.length > 0 && (
              <button type="button" onClick={() => setShowAllWhenNone(true)} className="btn">
                <span>Browse All Studies ({studies.length})</span>
              </button>
            )}
          </div>
        </div>
      ) : studies.length === 0 ? (
        <div className="bento-card" style={{ textAlign: 'center', padding: '4rem var(--space-8)' }}>
          <h3 style={{ marginTop: 0, marginBottom: 'var(--space-2)' }}>No Research Studies Yet</h3>
          <p style={{ color: 'var(--foreground-muted)', marginBottom: 'var(--space-7)' }}>
            Create a study to generate a participant join code and start building questionnaires.
          </p>
          <button type="button" onClick={() => setModalOpen(true)} className="btn btn-primary">
            <Plus size={17} />
            <span>Create First Study</span>
          </button>
        </div>
      ) : (
        <div className={styles.grid}>
          {studies.map((study) => {
            const info = describeStudy(study);
            return (
            <div
              key={study.id}
              role="button"
              tabIndex={0}
              className={`${styles.card} bento-card`}
              onClick={() => {
                setActiveStudy(study);
                router.push(`/protocols/${study.id}`);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActiveStudy(study);
                  router.push(`/protocols/${study.id}`);
                }
              }}
            >
              <div className={styles.cardHeader}>
                <h3 className={styles.cardTitle}>{study.name}</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexShrink: 0 }}>
                  {activeStudy?.id === study.id && (
                    <span className="code-chip" style={{ fontSize: 'var(--text-xs)' }}>Active</span>
                  )}
                  <ArrowUpRight size={18} style={{ color: 'var(--foreground-subtle)', flexShrink: 0 }} />
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', flex: 1 }}>
                <div>
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--foreground-muted)', marginBottom: 'var(--space-1)' }}>
                    Participant Join Code
                  </div>
                  <button
                    type="button"
                    onClick={(e) => copyCode(e, study.clinic_code)}
                    className="code-chip"
                    style={{ border: 'none', cursor: 'pointer' }}
                    title="Copy join code"
                  >
                    <span>{study.clinic_code}</span>
                    <Copy size={12} />
                  </button>
                </div>

                <div>
                  <span style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
                    {modeBadgeLabel(study)}
                  </span>
                </div>
                {info && (
                  <span className="tabular-nums" style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                    {info.summary}
                  </span>
                )}
              </div>

              <div className={styles.cardFooter}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                  <Calendar size={14} />
                  Created {formatDate(study.created_at)}
                </span>
                {info ? (
                  <Link
                    href={info.next.href}
                    className="btn btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveStudy(study);
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    {info.next.cta} →
                  </Link>
                ) : (
                  <span style={{ fontWeight: 600, color: 'var(--foreground)' }}>Open →</span>
                )}
              </div>
            </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Research Study"
        subtitle="Creates an isolated RLS-protected study workspace for any research domain."
        maxWidth="540px"
      >
        <form onSubmit={handleCreateSubmit}>
          {/* The empty study is the default and stays on top; templates open only when asked for. */}
          <div className={styles.templatePicker}>
            <button
              type="button"
              className={styles.templateOption}
              aria-pressed={template === null}
              onClick={() => pickTemplate(null)}
            >
              <strong>Empty study</strong>
              <span>Start from scratch and build your own surveys and schedule.</span>
            </button>

            {template && !showTemplates && (
              <button type="button" className={styles.templateOption} aria-pressed="true" onClick={() => setShowTemplates(true)}>
                <strong>{template.name}</strong>
                <span>{template.description}</span>
                <small>{template.meta}</small>
              </button>
            )}

            <button
              type="button"
              className={`btn ${styles.templateToggle}`}
              aria-expanded={showTemplates}
              aria-controls="study-templates"
              onClick={() => setShowTemplates((v) => !v)}
            >
              <LayoutTemplate size={16} aria-hidden="true" />
              <span>{showTemplates ? 'Hide templates' : template ? 'Change template' : 'Study templates'}</span>
              <ChevronDown size={15} aria-hidden="true" className={showTemplates ? styles.chevronOpen : undefined} />
            </button>

            {showTemplates && (
              <div id="study-templates" className={styles.templateList}>
                {STUDY_TEMPLATES.map((t) => (
                  <button
                    type="button"
                    key={t.id}
                    className={styles.templateOption}
                    aria-pressed={template?.id === t.id}
                    onClick={() => pickTemplate(t)}
                  >
                    <strong>{t.name}</strong>
                    <span>{t.description}</span>
                    <small>{t.meta}</small>
                  </button>
                ))}
              </div>
            )}
          </div>

          <label style={{ display: 'block', marginBottom: 'var(--space-4)' }}>
            <span style={{ display: 'block', fontSize: 'var(--text-sm)', fontWeight: 600, marginBottom: 'var(--space-1)' }}>
              Study Name
            </span>
            <input
              className="ema-input"
              placeholder="e.g. University Student Sleep & Wellbeing 2027"
              value={studyName}
              onChange={(e) => setStudyName(e.target.value)}
              autoFocus
            />
          </label>

          <label style={{ display: 'block', marginBottom: 'var(--space-4)' }}>
            <span style={{ display: 'block', fontSize: 'var(--text-sm)', fontWeight: 600, marginBottom: 'var(--space-1)' }}>
              Participant Join Code
            </span>
            <input
              className="ema-input"
              style={{ fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.06em' }}
              placeholder="e.g. SLEEP-LAB-2027"
              value={clinicCode}
              onChange={(e) => setClinicCode(e.target.value.toUpperCase())}
            />
          </label>

          <label style={{ display: 'block', marginBottom: 'var(--space-4)' }}>
            <span style={{ display: 'block', fontSize: 'var(--text-sm)', fontWeight: 600, marginBottom: 'var(--space-1)' }}>
              When do schedules start?
            </span>
            <select
              className="ema-select"
              value={scheduleMode}
              onChange={(e) => setScheduleMode(e.target.value as ScheduleMode)}
            >
              <option value="enrollment">
                When each participant joins (most studies)
              </option>
              <option value="anchor_event">
                Around an event date, before and after
              </option>
              <option value="manual">Never automatically: I send surveys by hand</option>
            </select>
          </label>

          {scheduleMode === 'anchor_event' && (
            <label style={{ display: 'block', marginBottom: 'var(--space-5)' }}>
              <span style={{ display: 'block', fontSize: 'var(--text-sm)', fontWeight: 600, marginBottom: 'var(--space-1)' }}>
                Event Label (shown to participants &amp; in timeline)
              </span>
              <input
                className="ema-input"
                placeholder="e.g. Exam Day, Workshop, Lab Visit"
                value={anchorLabel}
                onChange={(e) => setAnchorLabel(e.target.value)}
              />
            </label>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)', marginTop: 'var(--space-5)' }}>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating...' : 'Create Study'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
