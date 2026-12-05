'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { ArrowLeft, Plus, Pencil, Trash2, Clock, Calendar, Repeat, Timer } from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';
import StudyTeam from '@/components/StudyTeam/StudyTeam';
import StudyTexts from '@/components/StudyTexts/StudyTexts';
import StudyBrandingSafety from '@/components/StudyBrandingSafety/StudyBrandingSafety';
import { useFeedback } from '@/components/UI/FeedbackProvider';
import { logAudit } from '@/utils/audit';
import { InfoGuide, FieldHelp } from '@/components/UI/InfoGuide';
import { SegmentedControl } from '@/components/UI/SegmentedControl';
import { Switch } from '@/components/UI/Switch';
import styles from './page.module.css';

// Store & display pure participant-local wall-clock time (HH:mm) so PostgreSQL AT TIME ZONE
// handles DST transitions and each participant's IANA timezone accurately.
function formatTimeFromDB(localTime: string | null) {
  if (!localTime) return '';
  return `${localTime.slice(0, 5)} (local)`;
}

function parseTimeToDB(localTime: string | null) {
  if (!localTime) return null;
  return localTime.length === 5 ? `${localTime}:00` : localTime;
}


function ScheduleSimulator({ rules }: { rules: Rule[] }) {
  const [open, setOpen] = useState(false);
  const enrollmentRules = rules.filter((r) => r.phase === 'enrollment');
  const horizon = Math.max(
    14,
    ...enrollmentRules.map((r) => r.offset_days + 1 + (r.recurrence !== 'none' ? r.recurrence_end_offset_days ?? 14 : 0))
  );
  const days = Array.from({ length: Math.min(horizon, 120) }, (_, i) => i);
  const countFor = (day: number) =>
    enrollmentRules.reduce((sum, r) => {
      const rel = day - r.offset_days;
      if (rel < 0) return sum;
      if (r.recurrence === 'none') return sum + (rel === 0 ? 1 : 0);
      const end = r.recurrence_end_offset_days ?? 14;
      if (rel > end) return sum;
      if (r.recurrence === 'weekly') return sum + (rel % 7 === 0 ? 1 : 0);
      if (r.recurrence === 'monthly') return sum + (rel % 30 === 0 ? 1 : 0);
      return sum + (r.prompts_per_day && r.prompts_per_day > 1 ? r.prompts_per_day : 1);
    }, 0);
  const counts = days.map(countFor);
  const total = counts.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...counts);

  return (
    <div style={{ marginBottom: 'var(--space-4)' }}>
      <button type="button" className="btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <Calendar size={15} /> {open ? 'Hide timeline preview' : 'Preview participant timeline'}
      </button>
      {open && (
        <div className="bento-card" style={{ marginTop: 'var(--space-2)', padding: 'var(--space-4) var(--space-5)' }}>
          <p style={{ margin: '0 0 var(--space-3)', fontSize: 'var(--text-sm)' }}>
            A participant who joins today would receive <strong>{total} prompts</strong> over{' '}
            <strong>{days.length} days</strong> (max {max}/day). Each bar is one day (Day 1 on the left).
          </p>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 70, overflowX: 'auto' }} role="img" aria-label={`${total} prompts over ${days.length} days`}>
            {counts.map((c, i) => (
              <div key={i} title={`Day ${i + 1}: ${c} prompt${c === 1 ? '' : 's'}`} style={{ flex: '1 0 6px', minWidth: 6, height: c === 0 ? 3 : `${(c / max) * 100}%`, background: c === 0 ? 'var(--border-strong)' : 'var(--accent-sage-deep)', borderRadius: 2 }} />
            ))}
          </div>
          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--foreground-muted)', marginTop: 'var(--space-2)' }}>
            Preview covers rules that start on enrollment. Event-based rules depend on each participant&apos;s event date.
          </div>
        </div>
      )}
    </div>
  );
}

interface Rule {
  id: string;
  phase: 'enrollment' | 'pre_intervention' | 'post_intervention';
  survey_id: string;
  offset_days: number;
  time_of_day: string | null;
  window_start: string | null;
  window_end: string | null;
  recurrence: string;
  recurrence_end_offset_days: number | null;
  prompts_per_day?: number | null;
  min_gap_minutes?: number | null;
  expiry_minutes: number | null;
  surveys?: { title: string };
}

export default function ProtocolBuilder() {
  const { id } = useParams();
  const { setActiveStudy } = useStudy();
  const { toast, confirm } = useFeedback();

  const [protocolName, setProtocolName] = useState('');
  const [clinicCode, setClinicCode] = useState('');
  const [scheduleMode, setScheduleMode] = useState<'enrollment' | 'anchor_event' | 'manual'>('enrollment');
  const [anchorLabel, setAnchorLabel] = useState('');
  const [rules, setRules] = useState<Rule[]>([]);
  const [surveys, setSurveys] = useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [sectionTab, setSectionTab] = useState<'timeline' | 'texts' | 'branding' | 'team'>(
    initialTab === 'texts' || initialTab === 'team' || initialTab === 'timeline' || initialTab === 'branding'
      ? initialTab
      : 'timeline'
  );

  const [showForm, setShowForm] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [formPhase, setFormPhase] = useState<'enrollment' | 'pre_intervention' | 'post_intervention'>('enrollment');
  const [formSurveyId, setFormSurveyId] = useState('');
  const [formOffsetDays, setFormOffsetDays] = useState(0);
  const [formUseWindow, setFormUseWindow] = useState(true);
  const [formTime, setFormTime] = useState('09:00');
  const [formWindowStart, setFormWindowStart] = useState('09:00');
  const [formWindowEnd, setFormWindowEnd] = useState('20:00');
  const [formRecurrence, setFormRecurrence] = useState('daily');
  const [formRecurrenceEnd, setFormRecurrenceEnd] = useState(14);
  const [formPromptsPerDay, setFormPromptsPerDay] = useState(1);
  const [formMinGapMinutes, setFormMinGapMinutes] = useState(90);
  const [formExpiryMinutes, setFormExpiryMinutes] = useState<string>('90');

  useEffect(() => {
    async function loadData() {
      if (!id) return;

      const { data: study } = await supabase.from('studies').select('*').eq('id', id).single();
      if (study) {
        const mode = (study.schedule_mode as 'enrollment' | 'anchor_event' | 'manual') || 'enrollment';
        setProtocolName(study.name);
        setClinicCode(study.clinic_code || '');
        setScheduleMode(mode);
        setAnchorLabel(study.anchor_label || '');
        setFormPhase(mode === 'enrollment' ? 'enrollment' : 'post_intervention');
        setActiveStudy(study);
      }

      const { data: surveysData } = await supabase.from('surveys').select('id, title').eq('study_id', id);
      if (surveysData) setSurveys(surveysData);

      const { data: rulesData } = await supabase
        .from('study_protocols')
        .select('*, surveys(title)')
        .eq('study_id', id)
        .order('offset_days', { ascending: true });

      if (rulesData) setRules(rulesData);
      setLoading(false);
    }
    loadData();
  }, [id, setActiveStudy]);

  const handleSaveScheduleMode = async (
    nextMode: 'enrollment' | 'anchor_event' | 'manual',
    nextAnchor: string
  ) => {
    const { data: updated, error } = await supabase
      .from('studies')
      .update({
        schedule_mode: nextMode,
        anchor_label: nextMode === 'anchor_event' ? nextAnchor.trim() || 'Anchor Event' : null,
      })
      .eq('id', id)
      .select('id');

    if (error) {
      toast(`Failed to update scheduling mode: ${error.message}`, 'error');
    } else if (!updated || updated.length === 0) {
      toast('Permission denied: only study owners or PIs can change scheduling mode.', 'error');
    } else {
      setScheduleMode(nextMode);
      setFormPhase(nextMode === 'enrollment' ? 'enrollment' : 'post_intervention');
      toast('Updated study scheduling mode.', 'success');
    }
  };

  const handleDeleteRule = async (ruleId: string, surveyId: string) => {
    const { count } = await supabase
      .from('responses')
      .select('*', { count: 'exact', head: true })
      .eq('survey_id', surveyId);

    if (count && count > 0) {
      toast('Cannot delete rule: responses already exist for this survey.', 'error');
      return;
    }

    const ok = await confirm({
      title: 'Delete schedule rule?',
      description: 'Future automatic prompts from this rule will stop for new participants.',
      confirmLabel: 'Delete Rule',
      danger: true,
    });
    if (!ok) return;

    const { error: delErr } = await supabase.from('study_protocols').delete().eq('id', ruleId);
    if (delErr) {
      toast(`Failed to delete rule: ${delErr.message}`, 'error');
      return;
    }
    setRules(rules.filter((r) => r.id !== ruleId));
    if (editingRuleId === ruleId) closeForm();
    void logAudit(String(id), 'Schedule rule deleted');
    toast('Rule deleted.', 'success');
  };

  const resetForm = () => {
    setEditingRuleId(null);
    setFormPhase(scheduleMode === 'enrollment' ? 'enrollment' : 'post_intervention');
    setFormSurveyId('');
    setFormOffsetDays(0);
    setFormUseWindow(true);
    setFormTime('09:00');
    setFormWindowStart('09:00');
    setFormWindowEnd('20:00');
    setFormRecurrence('daily');
    setFormRecurrenceEnd(14);
    setFormPromptsPerDay(1);
    setFormMinGapMinutes(90);
    setFormExpiryMinutes('90');
  };

  const closeForm = () => {
    setShowForm(false);
    resetForm();
  };

  const openEditForm = (rule: Rule) => {
    setEditingRuleId(rule.id);
    setFormPhase(rule.phase);
    setFormSurveyId(rule.survey_id);
    setFormOffsetDays(rule.offset_days);
    setFormUseWindow(!rule.time_of_day);
    setFormTime(rule.time_of_day?.slice(0, 5) || '09:00');
    setFormWindowStart(rule.window_start?.slice(0, 5) || '09:00');
    setFormWindowEnd(rule.window_end?.slice(0, 5) || '20:00');
    setFormRecurrence(rule.recurrence);
    setFormRecurrenceEnd(rule.recurrence_end_offset_days ?? 14);
    setFormPromptsPerDay(rule.prompts_per_day || 1);
    setFormMinGapMinutes(rule.min_gap_minutes ?? 90);
    setFormExpiryMinutes(rule.expiry_minutes ? String(rule.expiry_minutes) : '');
    setShowForm(true);
    // The form sits above the rule list: bring it to the person.
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ block: 'start' });
      formRef.current?.querySelector('select')?.focus({ preventScroll: true });
    });
  };

  const handleSaveRule = async () => {
    if (!formSurveyId) {
      toast('Select a survey first.', 'error');
      return;
    }
    setSaving(true);

    const activePhase = scheduleMode === 'enrollment' ? 'enrollment' : formPhase;
    const payload = {
      study_id: id,
      phase: activePhase,
      survey_id: formSurveyId,
      offset_days: formOffsetDays,
      time_of_day: formUseWindow ? null : parseTimeToDB(formTime),
      window_start: formUseWindow ? parseTimeToDB(formWindowStart) : null,
      window_end: formUseWindow ? parseTimeToDB(formWindowEnd) : null,
      recurrence: formRecurrence,
      recurrence_end_offset_days: formRecurrence !== 'none' ? formRecurrenceEnd : null,
      prompts_per_day: formUseWindow && formRecurrence === 'daily' ? formPromptsPerDay : 1,
      min_gap_minutes:
        formUseWindow && formRecurrence === 'daily' && formPromptsPerDay > 1
          ? formMinGapMinutes
          : null,
      expiry_minutes: formExpiryMinutes ? Number(formExpiryMinutes) : null,
    };

    const table = supabase.from('study_protocols');
    const { data, error } = await (editingRuleId ? table.update(payload).eq('id', editingRuleId) : table.insert([payload]))
      .select('*, surveys(title)')
      .maybeSingle();

    if (error) {
      toast(`Error saving rule: ${error.message}`, 'error');
    } else if (!data) {
      toast('Permission denied: you cannot change this rule.', 'error');
    } else {
      const others = rules.filter((r) => r.id !== data.id);
      setRules([...others, data].sort((a, b) => a.offset_days - b.offset_days));
      void logAudit(
        String(id),
        editingRuleId ? 'Schedule rule edited' : 'Schedule rule added',
        `${data.surveys?.title || 'Survey'} · ${data.recurrence}`
      );
      toast(editingRuleId ? 'Rule updated.' : 'Schedule rule saved.', 'success');
      closeForm();
    }
    setSaving(false);
  };

  const eventTitle = anchorLabel.trim() || 'Anchor Event';

  const renderRuleCard = (rule: Rule) => {
    const isEnrollment = rule.phase === 'enrollment';
    const dayLabel = isEnrollment
      ? rule.offset_days === 0
        ? 'Starts on Enrollment (Day 1)'
        : `Starts Day ${rule.offset_days + 1} after enrollment`
      : rule.offset_days === 0
      ? `On ${eventTitle}`
      : rule.offset_days < 0
      ? `${Math.abs(rule.offset_days)}d before ${eventTitle}`
      : `+${rule.offset_days}d after ${eventTitle}`;

    return (
      <div key={rule.id} className={styles.ruleCard}>
        <div className={styles.ruleHeader}>
          <h3 className={styles.ruleSurvey}>{rule.surveys?.title || 'Survey'}</h3>
          <div className={styles.ruleActions}>
            <button
              type="button"
              className={styles.editBtn}
              onClick={() => openEditForm(rule)}
              aria-label={`Edit rule for ${rule.surveys?.title || 'survey'}`}
              title="Edit rule"
            >
              <Pencil size={16} />
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => handleDeleteRule(rule.id, rule.survey_id)}
              aria-label={`Delete rule for ${rule.surveys?.title || 'survey'}`}
              title="Delete rule"
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>

        <div className={styles.ruleDetails}>
          <div className={styles.detailTag}>
            <Calendar size={14} />
            {dayLabel}
          </div>

          <div className={styles.detailTag}>
            <Clock size={14} />
            {rule.time_of_day
              ? `At ${formatTimeFromDB(rule.time_of_day)}`
              : `Random ${formatTimeFromDB(rule.window_start)} – ${formatTimeFromDB(rule.window_end)}`}
          </div>

          {rule.recurrence !== 'none' && (
            <div
              className={styles.detailTag}
              style={{ background: 'var(--accent-sage-subtle)', color: 'var(--accent-sage-deep)' }}
            >
              <Repeat size={13} />
              {rule.prompts_per_day && rule.prompts_per_day > 1
                ? `${rule.prompts_per_day}×/day (min ${rule.min_gap_minutes ?? 90}m gap) · ${rule.recurrence_end_offset_days ?? 14} days`
                : `${rule.recurrence} · ${rule.recurrence_end_offset_days ?? 14} days`}
            </div>
          )}

          {rule.expiry_minutes && (
            <div className={styles.detailTag}>
              <Timer size={13} />
              Expires after {rule.expiry_minutes} min
            </div>
          )}
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="bento-card" style={{ padding: 'var(--space-12)', textAlign: 'center', color: 'var(--foreground-muted)' }}>
        Loading study configuration...
      </div>
    );
  }

  return (
    <div className={`fade-in ${styles.container}`}>
      <header className={styles.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-4)', flexWrap: 'wrap' }}>
          <Link href="/protocols" className="btn" aria-label="Back to studies">
            <ArrowLeft size={17} />
          </Link>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
              <h1 className={styles.title}>{protocolName}</h1>
              {clinicCode && <span className="code-chip">{clinicCode}</span>}
            </div>
            <span style={{ color: 'var(--foreground-muted)', fontSize: 'var(--text-md)' }}>
              Configure scheduling mode, automated prompt rules, consent texts, and team permissions
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          {sectionTab === 'timeline' && scheduleMode !== 'manual' && (
            <button type="button" className="btn btn-primary" onClick={() => (showForm ? closeForm() : setShowForm(true))}>
              <Plus size={17} />
              <span>{showForm ? 'Close Rule Builder' : 'Add Schedule Rule'}</span>
            </button>
          )}
        </div>
      </header>

      <div style={{ marginBottom: 'var(--space-5)' }}>
        <SegmentedControl
          ariaLabel="Study configuration sections"
          variant="pill"
          value={sectionTab}
          onChange={setSectionTab}
          options={[
            { value: 'timeline', label: 'Schedule & Rules', count: rules.length },
            { value: 'texts', label: 'Consent & GDPR Texts' },
            { value: 'branding', label: 'Branding & Safety' },
            { value: 'team', label: 'Research Team' },
          ]}
        />
      </div>

      {sectionTab === 'timeline' && (
        <>
          {rules.length > 0 && <ScheduleSimulator rules={rules} />}
          <InfoGuide
            storageKey="study_timing_rules"
            title="How Automated Timing Rules & Multi-Prompt ESM Work"
            summary="Rules tell the platform when to send surveys to each participant automatically. You can combine a fixed morning diary with multiple randomized daytime check-ins."
            examples={[
              {
                label: 'Fixed Morning Diary',
                text: 'Send "Morning Sleep Log" at 07:30 every day for 14 days, expiring after 3 hours.',
              },
              {
                label: 'Multi-Prompt ESM (3–6×/day)',
                text: 'Send "Momentary Mood Check-in" 4× per day at random times between 09:00 and 21:00 with at least 90 minutes between prompts, expiring after 45–60 minutes.',
              },
              {
                label: 'Why Expiry Matters',
                text: 'Closing a prompt after 60–90 minutes ensures you capture genuine in-the-moment experiences rather than retrospective guesses at bedtime.',
              },
            ]}
          />

          {/* Scheduling Architecture Selector Card */}
          <section className="bento-card" style={{ padding: 'var(--space-6)', marginBottom: 'var(--space-6)' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 'var(--space-4)', alignItems: 'end' }}>
              <div className={styles.formGroup}>
                <label htmlFor="id-scheduling-mode">Scheduling Mode</label>
                <select
                  id="id-scheduling-mode"
                  className="ema-select"
                  value={scheduleMode}
                  onChange={(e) => {
                    const next = e.target.value as 'enrollment' | 'anchor_event' | 'manual';
                    handleSaveScheduleMode(next, anchorLabel);
                  }}
                >
                  <option value="enrollment">Start on Enrollment (Day 1 → Day N) — Standard EMA</option>
                  <option value="anchor_event">Around an Anchor Event Date (Before &amp; After)</option>
                  <option value="manual">Manual Prompts Only</option>
                </select>
              </div>

              {scheduleMode === 'anchor_event' && (
                <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'flex-end' }}>
                  <div className={styles.formGroup} style={{ flex: 1 }}>
                    <label htmlFor="id-anchor-event-name">Anchor Event Name</label>
                    <input
                      id="id-anchor-event-name"
                      className="ema-input"
                      placeholder="e.g. Exam Day, Workshop, Study Visit"
                      value={anchorLabel}
                      onChange={(e) => setAnchorLabel(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => handleSaveScheduleMode('anchor_event', anchorLabel)}
                  >
                    Save Label
                  </button>
                </div>
              )}
            </div>
          </section>

          {showForm && scheduleMode !== 'manual' && (
            <div ref={formRef} className={`${styles.formCard} bento-card fade-in`}>
              <h2 style={{ marginTop: 0 }}>{editingRuleId ? 'Edit Schedule Rule' : 'New Automated Schedule Rule'}</h2>
              {editingRuleId && (
                <p style={{ margin: '0 0 var(--space-4)', fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
                  Changes apply to participants scheduled from now on. Prompts already in the queue stay as they are; edit
                  those on the <Link href="/schedules" style={{ textDecoration: 'underline' }}>Scheduling</Link> page.
                </p>
              )}

              <div className={styles.grid2}>
                <div className={styles.formGroup}>
                  <label htmlFor="id-survey-instrument">Survey</label>
                  <select
                    id="id-survey-instrument"
                    className="ema-select"
                    value={formSurveyId}
                    onChange={(e) => setFormSurveyId(e.target.value)}
                  >
                    <option value="">-- Select a survey --</option>
                    {surveys.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>

                {scheduleMode === 'anchor_event' && (
                  <div className={styles.formGroup}>
                    <label htmlFor="rule-phase">Phase Relative to {eventTitle}</label>
                    <select
                      id="rule-phase"
                      className="ema-select"
                      value={formPhase}
                      onChange={(e) => setFormPhase(e.target.value as 'enrollment' | 'pre_intervention' | 'post_intervention')}
                    >
                      <option value="pre_intervention">Before {eventTitle}</option>
                      <option value="post_intervention">After {eventTitle}</option>
                    </select>
                  </div>
                )}

                <div className={styles.formGroup}>
                  <label htmlFor="rule-offset">
                    {scheduleMode === 'enrollment'
                      ? 'Start Offset (0 = Enrollment Day)'
                      : `Offset Days from ${eventTitle}`}
                  </label>
                  <input
                    id="rule-offset"
                    type="number"
                    min={scheduleMode === 'enrollment' ? 0 : undefined}
                    className="ema-input"
                    value={formOffsetDays}
                    onChange={(e) => setFormOffsetDays(Number(e.target.value))}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="id-response-window-expiry">Response Window Expiry</label>
                  <select
                    id="id-response-window-expiry"
                    className="ema-select"
                    value={formExpiryMinutes}
                    onChange={(e) => setFormExpiryMinutes(e.target.value)}
                  >
                    <option value="30">30 minutes (strict momentary)</option>
                    <option value="60">60 minutes</option>
                    <option value="90">90 minutes</option>
                    <option value="180">3 hours</option>
                    <option value="">Does not expire</option>
                    {!['', '30', '60', '90', '180'].includes(formExpiryMinutes) && (
                      <option value={formExpiryMinutes}>{formExpiryMinutes} minutes</option>
                    )}
                  </select>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--surface-border)', margin: 'var(--space-5) 0', paddingTop: 'var(--space-5)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)', marginBottom: 'var(--space-4)', flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: 'var(--text-base)' }}>Daily Timing (Participant Local Time)</h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', fontSize: 'var(--text-sm)' }}>
                    <Switch
                      ariaLabel="Randomize time within window"
                      checked={formUseWindow}
                      onCheckedChange={setFormUseWindow}
                    />
                    <span>Randomize time within window</span>
                  </div>
                </div>

                {formUseWindow ? (
                  <>
                    <div className={styles.grid2}>
                      <div className={styles.formGroup}>
                        <label htmlFor="id-window-start">Window Start</label>
                        <input
                          id="id-window-start"
                          type="time"
                          className="ema-input"
                          value={formWindowStart}
                          onChange={(e) => setFormWindowStart(e.target.value)}
                        />
                      </div>
                      <div className={styles.formGroup}>
                        <label htmlFor="id-window-end">Window End</label>
                        <input
                          id="id-window-end"
                          type="time"
                          className="ema-input"
                          value={formWindowEnd}
                          onChange={(e) => setFormWindowEnd(e.target.value)}
                        />
                      </div>
                    </div>

                    {formRecurrence === 'daily' && (
                      <div className={styles.grid2} style={{ marginTop: 'var(--space-3)' }}>
                        <div className={styles.formGroup}>
                          <label htmlFor="rule-prompts-per-day">
                            Prompts per Day (ESM Frequency)
                            <FieldHelp
                              title="Multi-Prompt ESM"
                              body="Sends multiple semi-random prompts inside your daily window so you capture within-day fluctuations."
                              example="4 prompts/day between 09:00 and 21:00 with a 90-minute minimum gap."
                            />
                          </label>
                          <select
                            id="rule-prompts-per-day"
                            className="ema-select"
                            value={formPromptsPerDay}
                            onChange={(e) => setFormPromptsPerDay(Number(e.target.value))}
                          >
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                              <option key={n} value={n}>
                                {n === 1 ? '1× per day' : `${n}× per day (staggered random)`}
                              </option>
                            ))}
                          </select>
                        </div>

                        {formPromptsPerDay > 1 && (
                          <div className={styles.formGroup}>
                            <label htmlFor="id-minimum-gap-between-prompts">Minimum Gap Between Prompts</label>
                            <select
                              id="id-minimum-gap-between-prompts"
                              className="ema-select"
                              value={formMinGapMinutes}
                              onChange={(e) => setFormMinGapMinutes(Number(e.target.value))}
                            >
                              <option value={45}>45 minutes</option>
                              <option value={60}>60 minutes</option>
                              <option value={90}>90 minutes (recommended)</option>
                              <option value={120}>2 hours</option>
                              <option value={180}>3 hours</option>
                              {![45, 60, 90, 120, 180].includes(formMinGapMinutes) && (
                                <option value={formMinGapMinutes}>{formMinGapMinutes} minutes</option>
                              )}
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className={styles.formGroup} style={{ maxWidth: '260px' }}>
                    <label htmlFor="id-fixed-time-of-day">Fixed Time of Day</label>
                    <input
                      id="id-fixed-time-of-day"
                      type="time"
                      className="ema-input"
                      value={formTime}
                      onChange={(e) => setFormTime(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div className={styles.grid2}>
                <div className={styles.formGroup}>
                  <label htmlFor="id-repeat-cadence">Repeat Cadence</label>
                  <select
                    id="id-repeat-cadence"
                    className="ema-select"
                    value={formRecurrence}
                    onChange={(e) => setFormRecurrence(e.target.value)}
                  >
                    <option value="none">Single prompt</option>
                    <option value="hourly">Hourly</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>

                {formRecurrence !== 'none' && (
                  <div className={styles.formGroup}>
                    <label htmlFor="id-duration-end-day-offset">Duration (End Day Offset)</label>
                    <input
                      id="id-duration-end-day-offset"
                      type="number"
                      className="ema-input"
                      value={formRecurrenceEnd}
                      onChange={(e) => setFormRecurrenceEnd(Number(e.target.value))}
                    />
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-5)' }}>
                <button type="button" className="btn btn-primary" onClick={handleSaveRule} disabled={saving}>
                  {saving ? 'Saving...' : editingRuleId ? 'Save Changes' : 'Save Schedule Rule'}
                </button>
                <button type="button" className="btn" onClick={closeForm}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {scheduleMode === 'manual' ? (
            <div className="bento-card" style={{ padding: 'var(--space-10)', textAlign: 'center', color: 'var(--foreground-muted)' }}>
              This study uses <strong>manual scheduling only</strong>. Send prompts to one or all participants from the{' '}
              <Link href="/schedules" style={{ color: 'var(--accent-sage-deep)', fontWeight: 600, textDecoration: 'underline' }}>
                Scheduling
              </Link>{' '}
              page.
            </div>
          ) : scheduleMode === 'enrollment' ? (
            <div className={styles.timelineContainer}>
              <div className={styles.phaseSection}>
                <h2 className={styles.phaseTitle}>Enrollment Schedule (Day 1 → Day N)</h2>
                <div className={styles.rulesList}>
                  {rules.filter((r) => r.phase === 'enrollment').length === 0 ? (
                    <div className={styles.emptyState}>
                      No enrollment rules yet. Click &ldquo;Add Schedule Rule&rdquo; to schedule automatic prompts starting when each participant joins.
                    </div>
                  ) : (
                    rules.filter((r) => r.phase === 'enrollment').map(renderRuleCard)
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className={styles.timelineContainer}>
              <div className={styles.phaseSection}>
                <h2 className={styles.phaseTitle}>Before {eventTitle}</h2>
                <div className={styles.rulesList}>
                  {rules.filter((r) => r.phase === 'pre_intervention').length === 0 ? (
                    <div className={styles.emptyState}>No pre-event rules defined.</div>
                  ) : (
                    rules.filter((r) => r.phase === 'pre_intervention').map(renderRuleCard)
                  )}
                </div>
              </div>

              <div className={styles.sessionDivider}>
                <span>{eventTitle.toUpperCase()}</span>
              </div>

              <div className={styles.phaseSection}>
                <h2 className={styles.phaseTitle}>After {eventTitle}</h2>
                <div className={styles.rulesList}>
                  {rules.filter((r) => r.phase === 'post_intervention').length === 0 ? (
                    <div className={styles.emptyState}>No post-event rules defined.</div>
                  ) : (
                    rules.filter((r) => r.phase === 'post_intervention').map(renderRuleCard)
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {sectionTab === 'texts' && typeof id === 'string' && <StudyTexts studyId={id} />}
      {sectionTab === 'branding' && typeof id === 'string' && <StudyBrandingSafety studyId={id} />}
      {sectionTab === 'team' && typeof id === 'string' && <StudyTeam studyId={id} />}
    </div>
  );
}
