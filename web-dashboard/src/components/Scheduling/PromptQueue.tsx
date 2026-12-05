'use client';

import { useCallback, useEffect, useState } from 'react';
import { Repeat, Trash2, Shuffle, Pencil, RefreshCw } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { formatDateTime, getDisplayPreferences, zonedParts, zonedToDate } from '@/utils/format';
import { Modal, useFeedback } from '@/components/UI/FeedbackProvider';
import { logAudit } from '@/utils/audit';
import { getErrorMessage, type SurveyRow } from '@/types/ema';
import styles from './sends.module.css';

interface ScheduleItem {
  id: string;
  survey_id: string;
  participant_id: string;
  trigger_time: string;
  status: string;
  recurrence?: string | null;
  window_start?: string | null;
  window_end?: string | null;
  expiry_minutes?: number | null;
  expires_at?: string | null;
  surveys?: { title?: string } | null;
  participants?: { access_code?: string } | null;
}

interface PromptQueueProps {
  studyId: string;
  surveys: SurveyRow[];
  /** Limits the queue to one survey. */
  surveyId?: string;
  /** Change it to reload after prompts were created elsewhere. */
  refreshKey?: number;
}

/** Pending, sent, answered and missed prompts, newest first. */
export function PromptQueue({ studyId, surveys, surveyId, refreshKey = 0 }: PromptQueueProps) {
  const { toast, confirm } = useFeedback();
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ScheduleItem | null>(null);
  const [editSurveyId, setEditSurveyId] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editRecurrence, setEditRecurrence] = useState('none');
  const [editWindowStart, setEditWindowStart] = useState('');
  const [editWindowEnd, setEditWindowEnd] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const openEditModal = (sch: ScheduleItem) => {
    const trigger = zonedParts(sch.trigger_time);
    setEditingSchedule(sch);
    setEditSurveyId(sch.survey_id || '');
    setEditDate(trigger.date);
    setEditTime(trigger.time);
    setEditRecurrence(sch.recurrence || 'none');
    setEditWindowStart(sch.window_start ? String(sch.window_start).slice(0, 5) : '');
    setEditWindowEnd(sch.window_end ? String(sch.window_end).slice(0, 5) : '');
  };

  const handleSaveScheduleEdit = async () => {
    if (!editingSchedule || !editDate || !editTime) {
      toast('Please specify both date and time.', 'error');
      return;
    }
    setSavingEdit(true);
    const nextTrigger = zonedToDate(editDate, editTime);
    const nextExpires = editingSchedule.expiry_minutes
      ? new Date(nextTrigger.getTime() + Number(editingSchedule.expiry_minutes) * 60_000).toISOString()
      : editingSchedule.expires_at ?? null;

    const { error } = await supabase
      .from('schedules')
      .update({
        survey_id: editSurveyId || editingSchedule.survey_id,
        trigger_time: nextTrigger.toISOString(),
        expires_at: nextExpires,
        recurrence: editRecurrence,
        window_start: editWindowStart ? `${editWindowStart}:00` : null,
        window_end: editWindowEnd ? `${editWindowEnd}:00` : null,
      })
      .eq('id', editingSchedule.id);

    setSavingEdit(false);
    if (error) {
      toast(`Failed to update schedule: ${error.message}`, 'error');
    } else {
      void logAudit(
        studyId,
        'schedule.updated',
        `${editingSchedule.participants?.access_code || editingSchedule.participant_id} → ${formatDateTime(nextTrigger)}`
      );
      toast('Scheduled prompt updated.', 'success');
      setEditingSchedule(null);
      fetchData();
    }
  };

  const triggerNotifications = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('push-scheduler');
      if (error) throw error;
      toast(
        `Due prompts sent (${data?.processed ?? data?.sent ?? 0} processed).`,
        'success'
      );
      fetchData();
    } catch (err: unknown) {
      toast(`Could not send prompts: ${getErrorMessage(err)}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const surveyIdList = surveyId ?? surveys.map((s) => s.id).join(',');

  const loadSchedules = useCallback(async () => {
    if (!surveyIdList) return [];
    const { data } = await supabase
      .from('schedules')
      .select('*, surveys(title), participants(access_code)')
      .in('survey_id', surveyIdList.split(','))
      .order('trigger_time', { ascending: false })
      .limit(50);
    return (data || []) as ScheduleItem[];
  }, [surveyIdList]);

  const fetchData = useCallback(async () => {
    setSchedules(await loadSchedules());
  }, [loadSchedules]);

  useEffect(() => {
    let cancelled = false;
    void loadSchedules().then((rows) => {
      if (!cancelled) setSchedules(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [loadSchedules, refreshKey]);

  const deleteSchedule = async (scheduleId: string) => {
    const ok = await confirm({
      title: 'Cancel scheduled prompt?',
      description: 'Removes this scheduled prompt (and stops future occurrences if recurring).',
      confirmLabel: 'Delete Schedule',
      danger: true,
    });
    if (!ok) return;
    const { error: delErr } = await supabase.from('schedules').delete().eq('id', scheduleId);
    if (delErr) {
      toast(`Failed to remove schedule: ${delErr.message}`, 'error');
      return;
    }
    toast('Schedule removed.', 'success');
    fetchData();
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <span className={styles.statusPending}>PENDING</span>;
      case 'sent':
        return <span className={styles.statusSent}>SENT</span>;
      case 'completed':
        return (
          <span
            style={{
              background: 'var(--success-bg)',
              color: 'var(--success)',
              padding: 'var(--space-1) var(--space-2)',
              borderRadius: 'var(--radius-full)',
              fontSize: 'var(--text-xs)',
              fontWeight: 700,
            }}
          >
            COMPLETED
          </span>
        );
      case 'missed':
        return (
          <span
            style={{
              background: 'var(--danger-bg)',
              color: 'var(--danger)',
              padding: 'var(--space-1) var(--space-2)',
              borderRadius: 'var(--radius-full)',
              fontSize: 'var(--text-xs)',
              fontWeight: 700,
            }}
          >
            MISSED
          </span>
        );
      default:
        return <span>{status.toUpperCase()}</span>;
    }
  };

  const recurrenceLabel = (r: string) => {
    const labels: Record<string, string> = {
      none: '—',
      hourly: 'Hourly',
      daily: 'Daily',
      weekly: 'Weekly',
      monthly: 'Monthly',
    };
    return labels[r] || r;
  };

  const zoneName = `${getDisplayPreferences().timeZone.replace(/_/g, ' ')} time`;

  return (
    <>
      <div className={`bento-card ${styles.card}`}>
        <div className={styles.queueHeader}>
          <h2 style={{ margin: 0 }}>{surveyId ? 'Upcoming and sent' : 'Prompt queue'}</h2>
          <button
            type="button"
            className="btn"
            onClick={triggerNotifications}
            disabled={loading}
            title="Sends every prompt whose time has come, without waiting for the automatic run"
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Send due prompts now</span>
          </button>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Status</th>
              {!surveyId && <th>Survey</th>}
              <th>Participant</th>
              <th>Trigger Time</th>
              <th>Repeat</th>
              <th>Window</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {schedules.map((sch) => (
              <tr key={sch.id}>
                <td>{getStatusBadge(sch.status)}</td>
                {!surveyId && <td style={{ fontWeight: 500 }}>{sch.surveys?.title}</td>}
                <td>
                  <span className="code-chip">{sch.participants?.access_code}</span>
                </td>
                <td className="tabular-nums" style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
                  {formatDateTime(sch.trigger_time)}
                </td>
                <td>
                  {sch.recurrence && sch.recurrence !== 'none' ? (
                    <span className="code-chip">
                      <Repeat size={12} /> {recurrenceLabel(sch.recurrence)}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  {sch.window_start && sch.window_end ? (
                    <span className={styles.statusWindow}>
                      <Shuffle size={12} /> {sch.window_start.slice(0, 5)}–{sch.window_end.slice(0, 5)}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: 'var(--space-1)', justifyContent: 'flex-end' }}>
                    {sch.status !== 'completed' && (
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: 'var(--space-1) var(--space-2)' }}
                        onClick={() => openEditModal(sch)}
                        aria-label="Edit schedule"
                        title="Edit scheduled prompt"
                      >
                        <Pencil size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ padding: 'var(--space-1) var(--space-2)' }}
                      onClick={() => deleteSchedule(sch.id)}
                      aria-label="Delete schedule"
                      title="Delete schedule"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {schedules.length === 0 && (
              <tr>
                <td colSpan={surveyId ? 6 : 7} style={{ textAlign: 'center', color: 'var(--foreground-muted)', padding: 'var(--space-8)' }}>
                  Nothing queued yet. Prompts appear here once participants have a schedule, or when you send one.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(editingSchedule)}
        onClose={() => setEditingSchedule(null)}
        title={`Edit Scheduled Prompt (${editingSchedule?.participants?.access_code || ''})`}
      >
        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <p className={styles.zoneHint} style={{ margin: 0 }}>Trigger date and time are in {zoneName}.</p>
          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label htmlFor="schedules-survey-instrument">Survey</label>
            <select
              id="schedules-survey-instrument"
              className="ema-select"
              value={editSurveyId}
              onChange={(e) => setEditSurveyId(e.target.value)}
            >
              {surveys.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
            <div className={styles.formGroup} style={{ margin: 0 }}>
              <label htmlFor="schedules-trigger-date">Trigger Date</label>
              <input
                id="schedules-trigger-date"
                type="date"
                className="ema-input"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
              />
            </div>
            <div className={styles.formGroup} style={{ margin: 0 }}>
              <label htmlFor="schedules-trigger-time">Trigger Time</label>
              <input
                id="schedules-trigger-time"
                type="time"
                className="ema-input"
                value={editTime}
                onChange={(e) => setEditTime(e.target.value)}
              />
            </div>
          </div>

          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label htmlFor="schedules-repeat">Repeat</label>
            <select
              id="schedules-repeat"
              className="ema-select"
              value={editRecurrence}
              onChange={(e) => setEditRecurrence(e.target.value)}
            >
              <option value="none">None (One-off)</option>
              <option value="hourly">Hourly</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
            <div className={styles.formGroup} style={{ margin: 0 }}>
              <label htmlFor="schedules-window-start-optional">Window Start (optional)</label>
              <input
                id="schedules-window-start-optional"
                type="time"
                className="ema-input"
                value={editWindowStart}
                onChange={(e) => setEditWindowStart(e.target.value)}
              />
            </div>
            <div className={styles.formGroup} style={{ margin: 0 }}>
              <label htmlFor="schedules-window-end-optional">Window End (optional)</label>
              <input
                id="schedules-window-end-optional"
                type="time"
                className="ema-input"
                value={editWindowEnd}
                onChange={(e) => setEditWindowEnd(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}>
            <button type="button" className="btn" onClick={() => setEditingSchedule(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSaveScheduleEdit}
              disabled={savingEdit}
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
