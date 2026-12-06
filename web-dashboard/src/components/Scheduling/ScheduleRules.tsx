'use client';

import { useRef, useState } from 'react';
import { Plus, Pencil, Trash2, Clock, Calendar, Timer, Repeat, Send } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { logAudit } from '@/utils/audit';
import { applyPreset, describeRule, presetOf, rulesForMode, windowProblem, type RulePhase, type RulePreset, type ScheduleRule } from '@/utils/scheduling';
import { SegmentedControl } from '@/components/UI/SegmentedControl';
import { useFeedback } from '@/components/UI/FeedbackProvider';
import { InfoGuide, FieldHelp } from '@/components/UI/InfoGuide';
import { Switch } from '@/components/UI/Switch';
import type { ScheduleMode } from '@/types/ema';
import styles from './rules.module.css';

// Store pure participant-local wall-clock time (HH:mm) so PostgreSQL AT TIME ZONE
// handles DST transitions and each participant's IANA timezone accurately.
function parseTimeToDB(localTime: string | null) {
  if (!localTime) return null;
  return localTime.length === 5 ? `${localTime}:00` : localTime;
}

interface ScheduleRulesProps {
  studyId: string;
  surveyId: string;
  scheduleMode: ScheduleMode;
  anchorLabel: string;
  /** This survey's automatic schedules. */
  rules: ScheduleRule[];
  onChange: (rules: ScheduleRule[]) => void;
  /** The single-send form, which lives outside this component. */
  sendOpen: boolean;
  onSendOpenChange: (open: boolean) => void;
}

/** The automatic schedules of one survey: list, add, edit and delete. */
export function ScheduleRules({ studyId, surveyId, scheduleMode, anchorLabel, rules, onChange, sendOpen, onSendOpenChange }: ScheduleRulesProps) {
  const { toast, confirm } = useFeedback();
  const [showForm, setShowForm] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [formPhase, setFormPhase] = useState<RulePhase>(scheduleMode === 'enrollment' ? 'enrollment' : 'post_intervention');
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

  const [moreOpen, setMoreOpen] = useState(false);

  const eventTitle = anchorLabel.trim() || 'Anchor Event';
  const preset = presetOf(formRecurrence, formPromptsPerDay);
  const choosePreset = (next: RulePreset) => {
    if (next === 'custom') return;
    const values = applyPreset(next, formPromptsPerDay);
    setFormRecurrence(values.recurrence);
    setFormPromptsPerDay(values.promptsPerDay);
    // Several sends a day are spread over a window.
    if (next === 'several') setFormUseWindow(true);
  };
  const summary = describeRule(
    {
      phase: scheduleMode === 'enrollment' ? 'enrollment' : formPhase,
      offset_days: formOffsetDays,
      time_of_day: formUseWindow ? null : formTime,
      window_start: formUseWindow ? formWindowStart : null,
      window_end: formUseWindow ? formWindowEnd : null,
      recurrence: formRecurrence,
      recurrence_end_offset_days: formRecurrenceEnd,
      prompts_per_day: formPromptsPerDay,
      min_gap_minutes: formMinGapMinutes,
      expiry_minutes: formExpiryMinutes ? Number(formExpiryMinutes) : null,
    },
    eventTitle
  );
  const offsetField = (
    <div className={styles.formGroup}>
      <label htmlFor="rule-offset">
        {scheduleMode === 'enrollment' ? 'Starts this many days after joining (0 = same day)' : `Days from ${eventTitle}`}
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
  );

  const handleDeleteRule = async (ruleId: string, surveyId: string) => {
    const { count } = await supabase
      .from('responses')
      .select('*', { count: 'exact', head: true })
      .eq('survey_id', surveyId);

    if (count && count > 0) {
      toast('Cannot delete schedule: responses already exist for this survey.', 'error');
      return;
    }

    const ok = await confirm({
      title: 'Delete this schedule?',
      description: 'New participants no longer get this automatically. Sends already queued stay in the list.',
      confirmLabel: 'Delete schedule',
      danger: true,
    });
    if (!ok) return;

    const { error: delErr } = await supabase.from('study_protocols').delete().eq('id', ruleId);
    if (delErr) {
      toast(`Failed to delete schedule: ${delErr.message}`, 'error');
      return;
    }
    onChange(rules.filter((r) => r.id !== ruleId));
    if (editingRuleId === ruleId) closeForm();
    void logAudit(studyId, 'Schedule rule deleted');
    toast('Schedule deleted.', 'success');
  };

  const resetForm = () => {
    setEditingRuleId(null);
    setFormPhase(scheduleMode === 'enrollment' ? 'enrollment' : 'post_intervention');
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
    setMoreOpen(false);
  };

  const closeForm = () => {
    setShowForm(false);
    resetForm();
  };

  const openEditForm = (rule: ScheduleRule) => {
    setEditingRuleId(rule.id);
    setFormPhase(rule.phase);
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
    // Open the folded options when this schedule uses them.
    setMoreOpen(
      (rule.phase === 'enrollment' && rule.offset_days !== 0) ||
        rule.expiry_minutes !== 90 ||
        presetOf(rule.recurrence, rule.prompts_per_day || 1) === 'custom'
    );
    setShowForm(true);
    // The form sits above the rule list: bring it to the person.
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ block: 'start' });
      formRef.current?.querySelector<HTMLElement>('select, input')?.focus({ preventScroll: true });
    });
  };

  const handleSaveRule = async () => {
    if (formUseWindow) {
      const problem = windowProblem(
        formWindowStart,
        formWindowEnd,
        formRecurrence === 'daily' ? formPromptsPerDay : 1,
        formRecurrence === 'daily' && formPromptsPerDay > 1 ? formMinGapMinutes : null
      );
      if (problem) {
        toast(problem, 'error');
        return;
      }
    }
    setSaving(true);

    const activePhase = scheduleMode === 'enrollment' ? 'enrollment' : formPhase;
    const payload = {
      study_id: studyId,
      phase: activePhase,
      survey_id: surveyId,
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
      toast(`Error saving schedule: ${error.message}`, 'error');
    } else if (!data) {
      toast('Permission denied: you cannot change this schedule.', 'error');
    } else {
      const others = rules.filter((r) => r.id !== data.id);
      onChange([...others, data].sort((a, b) => a.offset_days - b.offset_days));
      void logAudit(
        studyId,
        editingRuleId ? 'Schedule rule edited' : 'Schedule rule added',
        `${data.surveys?.title || 'Survey'} · ${data.recurrence}`
      );
      toast(editingRuleId ? 'Schedule updated.' : 'Schedule saved.', 'success');
      closeForm();
    }
    setSaving(false);
  };


  const renderRuleCard = (rule: ScheduleRule) => {
    const text = describeRule(rule, eventTitle);
    return (
      <li key={rule.id} className={styles.ruleCard}>
        <div className={styles.ruleHeader}>
          <h3 className={styles.ruleSurvey}>{text.repeat}</h3>
          <div className={styles.ruleActions}>
            <button type="button" className={styles.editBtn} onClick={() => openEditForm(rule)} aria-label={`Edit schedule: ${text.repeat}`} title="Edit schedule">
              <Pencil size={16} />
            </button>
            <button type="button" className={styles.iconBtn} onClick={() => handleDeleteRule(rule.id, rule.survey_id)} aria-label={`Delete schedule: ${text.repeat}`} title="Delete schedule">
              <Trash2 size={16} />
            </button>
          </div>
        </div>
        <div className={styles.ruleDetails}>
          <span className={styles.detailTag}><Calendar size={14} />{text.when}</span>
          <span className={styles.detailTag}><Clock size={14} />{text.time}</span>
          {text.expiry && <span className={styles.detailTag}><Timer size={13} />{text.expiry}</span>}
        </div>
      </li>
    );
  };

  const toggleForm = () => {
    if (showForm) return closeForm();
    onSendOpenChange(false);
    setShowForm(true);
  };

  const toggleSend = () => {
    if (!sendOpen) closeForm();
    onSendOpenChange(!sendOpen);
  };

  const phases: { phase: RulePhase; title: string | null }[] =
    scheduleMode === 'anchor_event'
      ? [
          { phase: 'pre_intervention', title: `Before ${eventTitle}` },
          { phase: 'post_intervention', title: `After ${eventTitle}` },
        ]
      : [{ phase: 'enrollment', title: null }];
  const visible = rulesForMode(rules, scheduleMode);
  // Nothing scheduled yet: offer the two ways to reach people as an explained choice.
  const choosing = scheduleMode !== 'manual' && visible.length === 0;
  const unused = scheduleMode === 'manual' ? 0 : rules.length - visible.length;

  return (
    <div className={styles.stack}>
      {scheduleMode === 'manual' ? (
        <p className={styles.note}>
          This study sends prompts only by hand, so there are no automatic schedules. Change this under Studies, your
          study, Schedule.
        </p>
      ) : choosing ? (
        <div className={styles.choices} role="group" aria-label="How should this survey reach people?">
          <button type="button" className={styles.choice} onClick={toggleForm} aria-expanded={showForm}>
            <Repeat size={20} aria-hidden="true" />
            <strong>Send automatically</strong>
            <span>
              {scheduleMode === 'anchor_event'
                ? `Set when it goes out before or after ${eventTitle}. It then happens by itself.`
                : 'Everyone who joins gets it on the schedule you set, for example every day.'}
            </span>
            <span className={styles.choiceAction}>{showForm ? 'Close' : 'Set up schedule'}</span>
          </button>
          <button type="button" className={styles.choice} onClick={toggleSend} aria-expanded={sendOpen}>
            <Send size={20} aria-hidden="true" />
            <strong>Send now</strong>
            <span>Send it once to people already in the study, right away or at a time you pick.</span>
            <span className={styles.choiceAction}>{sendOpen ? 'Close' : 'Send once'}</span>
          </button>
        </div>
      ) : (
        phases.map(({ phase, title }) => {
          const list = visible.filter((r) => r.phase === phase);
          if (list.length === 0) return null;
          return (
            <section key={phase} className={styles.stack}>
              {title && <h3 className={styles.phaseTitle}>{title}</h3>}
              <ul className={styles.rulesList}>{list.map(renderRuleCard)}</ul>
            </section>
          );
        })
      )}

      {unused > 0 && (
        <p className={styles.note}>
          {unused === 1 ? '1 schedule was' : `${unused} schedules were`} made for another way of starting the study and{' '}
          {unused === 1 ? 'is' : 'are'} not in use.
        </p>
      )}

      {!choosing && (
        <div className={styles.toolbar}>
          {scheduleMode !== 'manual' && (
            <button type="button" className="btn btn-primary" onClick={toggleForm} aria-expanded={showForm}>
              <Plus size={16} />
              <span>{showForm ? 'Close' : 'Add schedule'}</span>
            </button>
          )}
          <button type="button" className={`btn ${scheduleMode === 'manual' ? 'btn-primary' : ''}`} onClick={toggleSend} aria-expanded={sendOpen}>
            <Send size={16} />
            <span>{sendOpen ? 'Close' : 'Send once'}</span>
          </button>
        </div>
      )}

      {showForm && scheduleMode !== 'manual' && (
            <div ref={formRef} className={`${styles.formCard} bento-card fade-in`}>
              <h2 style={{ marginTop: 0 }}>{editingRuleId ? 'Edit schedule' : 'New schedule'}</h2>
              {editingRuleId && (
                <p style={{ margin: '0 0 var(--space-4)', fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
                  Participants who joined earlier keep their old schedule until you apply the new one. Single sends already
                  queued can be edited in the list below.
                </p>
              )}

              <div className={`${styles.formGroup} ${styles.often}`}>
                <span className={styles.legend}>How often?</span>
                <SegmentedControl
                  ariaLabel="How often"
                  variant="pill"
                  value={preset}
                  onChange={choosePreset}
                  options={[
                    { value: 'once', label: 'Once' },
                    { value: 'daily', label: 'Daily' },
                    { value: 'several', label: 'Several times a day' },
                    ...(preset === 'custom' ? [{ value: 'custom' as const, label: 'Other' }] : []),
                  ]}
                />
              </div>

              <div className={styles.grid2}>
                {scheduleMode === 'anchor_event' && (
                  <>
                    <div className={styles.formGroup}>
                      <label htmlFor="rule-phase">Before or after {eventTitle}</label>
                      <select
                        id="rule-phase"
                        className="ema-select"
                        value={formPhase}
                        onChange={(e) => setFormPhase(e.target.value as RulePhase)}
                      >
                        <option value="pre_intervention">Before {eventTitle}</option>
                        <option value="post_intervention">After {eventTitle}</option>
                      </select>
                    </div>
                    {offsetField}
                  </>
                )}

                {preset === 'several' && (
                  <div className={styles.formGroup}>
                    <label htmlFor="rule-prompts-per-day">
                      Times a day
                      <FieldHelp
                        title="Several times a day"
                        body="The survey goes out at random moments inside your daily window, so you capture how things change during the day."
                        example="4 times a day between 09:00 and 21:00, at least 90 minutes apart."
                      />
                    </label>
                    <select
                      id="rule-prompts-per-day"
                      className="ema-select"
                      value={formPromptsPerDay}
                      onChange={(e) => setFormPromptsPerDay(Number(e.target.value))}
                    >
                      {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <option key={n} value={n}>
                          {n} times a day
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {formRecurrence !== 'none' && (
                  <div className={styles.formGroup}>
                    <label htmlFor="id-duration-end-day-offset">Runs for (days)</label>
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

              <div className={styles.timeBlock}>
                <div className={styles.timeHead}>
                  <h3>Time of day (participant&apos;s local time)</h3>
                  {preset !== 'several' && (
                    <div className={styles.switchRow}>
                      <Switch ariaLabel="Random time within a window" checked={formUseWindow} onCheckedChange={setFormUseWindow} />
                      <span>Random time within a window</span>
                    </div>
                  )}
                </div>

                {formUseWindow ? (
                  <div className={styles.grid2}>
                    <div className={styles.formGroup}>
                      <label htmlFor="id-window-start">Earliest</label>
                      <input
                        id="id-window-start"
                        type="time"
                        className="ema-input"
                        value={formWindowStart}
                        onChange={(e) => setFormWindowStart(e.target.value)}
                      />
                    </div>
                    <div className={styles.formGroup}>
                      <label htmlFor="id-window-end">Latest</label>
                      <input
                        id="id-window-end"
                        type="time"
                        className="ema-input"
                        value={formWindowEnd}
                        onChange={(e) => setFormWindowEnd(e.target.value)}
                      />
                    </div>
                  </div>
                ) : (
                  <div className={styles.formGroup} style={{ maxWidth: '260px' }}>
                    <label htmlFor="id-fixed-time-of-day">At</label>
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

              <details className={styles.more} open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
                <summary>More options</summary>
                <div className={styles.grid2}>
                  {scheduleMode !== 'anchor_event' && offsetField}

                  <div className={styles.formGroup}>
                    <label htmlFor="id-response-window-expiry">Time limit to answer</label>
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

                  <div className={styles.formGroup}>
                    <label htmlFor="id-repeat-cadence">Repeats</label>
                    <select
                      id="id-repeat-cadence"
                      className="ema-select"
                      value={formRecurrence}
                      onChange={(e) => {
                        setFormRecurrence(e.target.value);
                        if (e.target.value !== 'daily') setFormPromptsPerDay(1);
                      }}
                    >
                      <option value="none">Once</option>
                      <option value="hourly">Hourly</option>
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                    </select>
                  </div>

                  {preset === 'several' && (
                    <div className={styles.formGroup}>
                      <label htmlFor="id-minimum-gap-between-prompts">Shortest gap between two sends</label>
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
              </details>

              {/* Everything chosen, including what is folded away. */}
              <p className={styles.summary} aria-live="polite">
                {[summary.when, summary.repeat, summary.time, summary.expiry ?? 'No time limit'].join(' · ')}
              </p>

              <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-5)' }}>
                <button type="button" className="btn btn-primary" onClick={handleSaveRule} disabled={saving}>
                  {saving ? 'Saving...' : editingRuleId ? 'Save changes' : 'Save schedule'}
                </button>
                <button type="button" className="btn" onClick={closeForm}>
                  Cancel
                </button>
              </div>
            </div>
      )}

      {scheduleMode !== 'manual' && (
        <InfoGuide
            storageKey="study_timing_rules"
            title="How automatic schedules work"
            summary="A schedule sends this survey to every participant automatically. Everyone who joins the study gets the same schedule."
            examples={[
              {
                label: 'Fixed Morning Diary',
                text: 'Send "Morning Sleep Log" at 07:30 every day for 14 days, expiring after 3 hours.',
              },
              {
                label: 'Several times a day (3–6×)',
                text: 'Send "Momentary Mood Check-in" 4× per day at random times between 09:00 and 21:00 with at least 90 minutes between prompts, expiring after 45–60 minutes.',
              },
              {
                label: 'Why Expiry Matters',
                text: 'Closing a survey after 60–90 minutes ensures you capture genuine in-the-moment experiences rather than retrospective guesses at bedtime.',
              },
            ]}
        />
      )}
    </div>
  );
}
