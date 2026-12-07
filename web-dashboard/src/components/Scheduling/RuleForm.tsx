'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/utils/supabase';
import { logAudit } from '@/utils/audit';
import { applyPreset, describeRule, presetOf, windowProblem, type RulePhase, type RulePreset, type ScheduleRule } from '@/utils/scheduling';
import { SegmentedControl } from '@/components/UI/SegmentedControl';
import { useFeedback } from '@/components/UI/FeedbackProvider';
import { FieldHelp } from '@/components/UI/InfoGuide';
import { Switch } from '@/components/UI/Switch';
import type { ScheduleMode } from '@/types/ema';
import styles from './rules.module.css';

import { tx } from '@/utils/i18n';
// Store pure participant-local wall-clock time (HH:mm) so PostgreSQL AT TIME ZONE
// handles DST transitions and each participant's IANA timezone accurately.
const toDbTime = (t: string | null) => (t ? (t.length === 5 ? `${t}:00` : t) : null);

interface FormState {
  phase: RulePhase;
  offsetDays: number;
  useWindow: boolean;
  time: string;
  windowStart: string;
  windowEnd: string;
  recurrence: string;
  recurrenceEnd: number;
  promptsPerDay: number;
  minGap: number;
  expiry: string;
}

function initialState(rule: ScheduleRule | null, scheduleMode: ScheduleMode): FormState {
  return {
    phase: rule?.phase ?? (scheduleMode === 'enrollment' ? 'enrollment' : 'post_intervention'),
    offsetDays: rule?.offset_days ?? 0,
    useWindow: rule ? !rule.time_of_day : true,
    time: rule?.time_of_day?.slice(0, 5) || '09:00',
    windowStart: rule?.window_start?.slice(0, 5) || '09:00',
    windowEnd: rule?.window_end?.slice(0, 5) || '20:00',
    recurrence: rule?.recurrence ?? 'daily',
    recurrenceEnd: rule?.recurrence_end_offset_days ?? 14,
    promptsPerDay: rule?.prompts_per_day || 1,
    minGap: rule?.min_gap_minutes ?? 90,
    expiry: rule ? (rule.expiry_minutes ? String(rule.expiry_minutes) : '') : '90',
  };
}

interface RuleFormProps {
  studyId: string;
  surveyId: string;
  scheduleMode: ScheduleMode;
  eventTitle: string;
  /** The schedule being edited, or null for a new one. */
  rule: ScheduleRule | null;
  onSaved: (saved: ScheduleRule) => void;
  onClose: () => void;
}

/** Add or edit one automatic schedule. Mounted fresh for each open, so it needs no reset. */
export function RuleForm({ studyId, surveyId, scheduleMode, eventTitle, rule, onSaved, onClose }: RuleFormProps) {
  const { toast } = useFeedback();
  const formRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState(() => initialState(rule, scheduleMode));
  const set = (patch: Partial<FormState>) => setF((s) => ({ ...s, ...patch }));
  // Open the folded options when this schedule uses them.
  const [moreOpen, setMoreOpen] = useState(
    () =>
      !!rule &&
      ((rule.phase === 'enrollment' && rule.offset_days !== 0) ||
        rule.expiry_minutes !== 90 ||
        presetOf(rule.recurrence, rule.prompts_per_day || 1) === 'custom')
  );

  // The form sits above the rule list: bring it to the person.
  useEffect(() => {
    if (!rule) return;
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ block: 'start' });
      formRef.current?.querySelector<HTMLElement>('select, input')?.focus({ preventScroll: true });
    });
  }, [rule]);

  const preset = presetOf(f.recurrence, f.promptsPerDay);
  const choosePreset = (next: RulePreset) => {
    if (next === 'custom') return;
    const values = applyPreset(next, f.promptsPerDay);
    // Several sends a day are spread over a window.
    set({ recurrence: values.recurrence, promptsPerDay: values.promptsPerDay, ...(next === 'several' && { useWindow: true }) });
  };
  const phase: RulePhase = scheduleMode === 'enrollment' ? 'enrollment' : f.phase;
  const daily = f.recurrence === 'daily';
  const summary = describeRule(
    {
      phase,
      offset_days: f.offsetDays,
      time_of_day: f.useWindow ? null : f.time,
      window_start: f.useWindow ? f.windowStart : null,
      window_end: f.useWindow ? f.windowEnd : null,
      recurrence: f.recurrence,
      recurrence_end_offset_days: f.recurrenceEnd,
      prompts_per_day: f.promptsPerDay,
      min_gap_minutes: f.minGap,
      expiry_minutes: f.expiry ? Number(f.expiry) : null,
    },
    eventTitle
  );
  const offsetField = (
    <div className={styles.formGroup}>
      <label htmlFor="rule-offset">
        {scheduleMode === 'enrollment' ? tx("Starts this many days after joining (0 = same day)") : tx("Days from {eventTitle}", { eventTitle })}
      </label>
      <input
        id="rule-offset"
        type="number"
        min={scheduleMode === 'enrollment' ? 0 : undefined}
        className="ema-input"
        value={f.offsetDays}
        onChange={(e) => set({ offsetDays: Number(e.target.value) })}
      />
    </div>
  );

  const save = async () => {
    if (f.useWindow) {
      const problem = windowProblem(f.windowStart, f.windowEnd, daily ? f.promptsPerDay : 1, daily && f.promptsPerDay > 1 ? f.minGap : null);
      if (problem) {
        toast(problem, 'error');
        return;
      }
    }
    setSaving(true);
    try {
      const payload = {
        study_id: studyId,
        phase,
        survey_id: surveyId,
        // Before joining is not possible: an enrollment schedule cannot start in the past.
        offset_days: scheduleMode === 'enrollment' ? Math.max(0, f.offsetDays) : f.offsetDays,
        time_of_day: f.useWindow ? null : toDbTime(f.time),
        window_start: f.useWindow ? toDbTime(f.windowStart) : null,
        window_end: f.useWindow ? toDbTime(f.windowEnd) : null,
        recurrence: f.recurrence,
        recurrence_end_offset_days: f.recurrence !== 'none' ? f.recurrenceEnd : null,
        prompts_per_day: f.useWindow && daily ? f.promptsPerDay : 1,
        min_gap_minutes: f.useWindow && daily && f.promptsPerDay > 1 ? f.minGap : null,
        expiry_minutes: f.expiry ? Number(f.expiry) : null,
      };
      const table = supabase.from('study_protocols');
      const { data, error } = await (rule ? table.update(payload).eq('id', rule.id) : table.insert([payload]))
        .select('*, surveys(title)')
        .maybeSingle();
      if (error) {
        toast(tx("Error saving schedule: {message}", { message: error.message }), 'error');
      } else if (!data) {
        toast(tx("Permission denied: you cannot change this schedule."), 'error');
      } else {
        void logAudit(studyId, rule ? 'Schedule rule edited' : 'Schedule rule added', `${data.surveys?.title || 'Survey'} · ${data.recurrence}`);
        toast(rule ? tx("Schedule updated.") : tx("Schedule saved."), 'success');
        onSaved(data);
      }
    } catch {
      toast(tx("Error saving schedule. Check your connection and try again."), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
        <div ref={formRef} className={`${styles.formCard} bento-card fade-in`}>
          <h2 style={{ marginTop: 0 }}>{rule ? tx("Edit schedule") : tx("New schedule")}</h2>
          {rule && (
            <p style={{ margin: '0 0 var(--space-4)', fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
              {tx("Participants who joined earlier keep their old schedule until you apply the new one. Single sends already queued can be edited in the list below.")}
            </p>
          )}

          <div className={`${styles.formGroup} ${styles.often}`}>
            <span className={styles.legend}>{tx("How often?")}</span>
            <SegmentedControl
              ariaLabel={tx("How often")}
              variant="pill"
              value={preset}
              onChange={choosePreset}
              options={[
                { value: 'once', label: tx("Once") },
                { value: 'daily', label: tx("Daily") },
                { value: 'several', label: tx("Several times a day") },
                ...(preset === 'custom' ? [{ value: 'custom' as const, label: tx("Other") }] : []),
              ]}
            />
          </div>

          <div className={styles.grid2}>
            {scheduleMode === 'anchor_event' && (
              <>
                <div className={styles.formGroup}>
                  <label htmlFor="rule-phase">{tx("Before or after {event}", { event: eventTitle })}</label>
                  <select
                    id="rule-phase"
                    className="ema-select"
                    value={f.phase}
                    onChange={(e) => set({ phase: e.target.value as RulePhase })}
                  >
                    <option value="pre_intervention">{tx("Before {event}", { event: eventTitle })}</option>
                    <option value="post_intervention">{tx("After {event}", { event: eventTitle })}</option>
                  </select>
                </div>
                {offsetField}
              </>
            )}

            {preset === 'several' && (
              <div className={styles.formGroup}>
                <label htmlFor="rule-prompts-per-day">
                  {tx("Times a day")}
                  <FieldHelp
                    title={tx("Several times a day")}
                    body={tx("The survey goes out at random moments inside your daily window, so you capture how things change during the day.")}
                    example={tx("4 times a day between 09:00 and 21:00, at least 90 minutes apart.")}
                  />
                </label>
                <select
                  id="rule-prompts-per-day"
                  className="ema-select"
                  value={f.promptsPerDay}
                  onChange={(e) => set({ promptsPerDay: Number(e.target.value) })}
                >
                  {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {tx("{n} times a day", { n })}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {f.recurrence !== 'none' && (
              <div className={styles.formGroup}>
                <label htmlFor="id-duration-end-day-offset">{tx("Runs for (days)")}</label>
                <input
                  id="id-duration-end-day-offset"
                  type="number"
                  className="ema-input"
                  value={f.recurrenceEnd}
                  onChange={(e) => set({ recurrenceEnd: Number(e.target.value) })}
                />
              </div>
            )}
          </div>

          <div className={styles.timeBlock}>
            <div className={styles.timeHead}>
              <h3>{tx("Time of day (participant's local time)")}</h3>
              {preset !== 'several' && (
                <div className={styles.switchRow}>
                  <Switch ariaLabel={tx("Random time within a window")} checked={f.useWindow} onCheckedChange={(v) => set({ useWindow: v })} />
                  <span>{tx("Random time within a window")}</span>
                </div>
              )}
            </div>

            {f.useWindow ? (
              <div className={styles.grid2}>
                <div className={styles.formGroup}>
                  <label htmlFor="id-window-start">{tx("Earliest")}</label>
                  <input
                    id="id-window-start"
                    type="time"
                    className="ema-input"
                    value={f.windowStart}
                    onChange={(e) => set({ windowStart: e.target.value })}
                  />
                </div>
                <div className={styles.formGroup}>
                  <label htmlFor="id-window-end">{tx("Latest")}</label>
                  <input
                    id="id-window-end"
                    type="time"
                    className="ema-input"
                    value={f.windowEnd}
                    onChange={(e) => set({ windowEnd: e.target.value })}
                  />
                </div>
              </div>
            ) : (
              <div className={styles.formGroup} style={{ maxWidth: '260px' }}>
                <label htmlFor="id-fixed-time-of-day">{tx("At")}</label>
                <input
                  id="id-fixed-time-of-day"
                  type="time"
                  className="ema-input"
                  value={f.time}
                  onChange={(e) => set({ time: e.target.value })}
                />
              </div>
            )}
          </div>

          <details className={styles.more} open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
            <summary>{tx("More options")}</summary>
            <div className={styles.grid2}>
              {scheduleMode !== 'anchor_event' && offsetField}

              <div className={styles.formGroup}>
                <label htmlFor="id-response-window-expiry">{tx("Time limit to answer")}</label>
                <select
                  id="id-response-window-expiry"
                  className="ema-select"
                  value={f.expiry}
                  onChange={(e) => set({ expiry: e.target.value })}
                >
                  <option value="30">{tx("30 minutes (strict momentary)")}</option>
                  <option value="60">{tx("60 minutes")}</option>
                  <option value="90">{tx("90 minutes")}</option>
                  <option value="180">{tx("3 hours")}</option>
                  <option value="">{tx("Does not expire")}</option>
                  {!['', '30', '60', '90', '180'].includes(f.expiry) && (
                    <option value={f.expiry}>{f.expiry}{' '}{tx("minutes")}</option>
                  )}
                </select>
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="id-repeat-cadence">{tx("Repeats")}</label>
                <select
                  id="id-repeat-cadence"
                  className="ema-select"
                  value={f.recurrence}
                  onChange={(e) => set({ recurrence: e.target.value, ...(e.target.value !== 'daily' && { promptsPerDay: 1 }) })}
                >
                  <option value="none">{tx("Once")}</option>
                  <option value="hourly">{tx("Hourly")}</option>
                  <option value="daily">{tx("Daily")}</option>
                  <option value="weekly">{tx("Weekly")}</option>
                  <option value="monthly">{tx("Monthly")}</option>
                </select>
              </div>

              {preset === 'several' && (
                <div className={styles.formGroup}>
                  <label htmlFor="id-minimum-gap-between-prompts">{tx("Shortest gap between two sends")}</label>
                  <select
                    id="id-minimum-gap-between-prompts"
                    className="ema-select"
                    value={f.minGap}
                    onChange={(e) => set({ minGap: Number(e.target.value) })}
                  >
                    <option value={45}>{tx("45 minutes")}</option>
                    <option value={60}>{tx("60 minutes")}</option>
                    <option value={90}>{tx("90 minutes (recommended)")}</option>
                    <option value={120}>{tx("2 hours")}</option>
                    <option value={180}>{tx("3 hours")}</option>
                    {![45, 60, 90, 120, 180].includes(f.minGap) && (
                      <option value={f.minGap}>{f.minGap}{' '}{tx("minutes")}</option>
                    )}
                  </select>
                </div>
              )}
            </div>
          </details>

          {/* Everything chosen, including what is folded away. */}
          <p className={styles.summary} aria-live="polite">
            {[summary.when, summary.repeat, summary.time, summary.expiry ?? 'No time limit'].map((part) => tx(part)).join(' · ')}
          </p>

          <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-5)' }}>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? tx("Saving...") : rule ? tx("Save changes") : tx("Save schedule")}
            </button>
            <button type="button" className="btn" onClick={onClose}>
              {tx("Cancel")}
            </button>
          </div>
        </div>
  );
}
