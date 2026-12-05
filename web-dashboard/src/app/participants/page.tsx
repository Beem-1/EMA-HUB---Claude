'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  UserPlus,
  RefreshCw,
  Trash2,
  RotateCcw,
  Copy,
  Search,
  QrCode as QrIcon,
  MessageSquare,
  AlertTriangle,
  Printer,
  ExternalLink,
  MoreHorizontal,
  Archive,
  PanelRightOpen,
  X,
  FlaskConical,
  Send,
} from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { formatDate, formatDateTime, formatShortDateTime } from '@/utils/format';
import { useStudy } from '@/components/StudyContext/StudyContext';
import { Modal, useFeedback } from '@/components/UI/FeedbackProvider';
import { InfoGuide } from '@/components/UI/InfoGuide';
import { StudyPath } from '@/components/Scheduling/StudyPath';
import { SendToSelected } from '@/components/Scheduling/SendToSelected';
import { EmptyState } from '@/components/UI/EmptyState';
import { NewAccessCode } from '@/components/Participants/NewAccessCode';
import { SendGuide } from '@/components/Scheduling/SendGuide';
import { isSchedulable } from '@/utils/scheduling';
import { QrCode } from '@/components/UI/QrCode';
import { SegmentedControl } from '@/components/UI/SegmentedControl';
import { MenuRoot, MenuTrigger, MenuContent, MenuItem } from '@/components/UI/ActionMenu';
import { InspectorDrawer } from '@/components/UI/InspectorDrawer';
import { HoldToConfirmButton } from '@/components/UI/HoldToConfirmButton';
import { logAudit } from '@/utils/audit';
import { buildMagicJoinUrl } from '@/utils/participantApp';
import type { ParticipantRow, ScheduleRow, ResponseRow } from '@/types/ema';
import styles from './page.module.css';

interface SafetyAlertRow {
  id: string;
  participant_id: string;
  question_id?: string | null;
  threshold_label?: string | null;
  trigger_value?: string | number | null;
  answer_value?: unknown;
  status: string;
  created_at: string;
}

interface AdherenceInfo {
  completed: number;
  due: number;
  missed: number;
  rate: number | null;
  lastResponseAt: string | null;
  inactive48h: boolean;
  atRisk: boolean;
}

export default function ParticipantsPage() {
  // Fade the right edge of the table while more columns are scrolled out of view.
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const [moreToRight, setMoreToRight] = useState(false);
  const updateScrollHint = useCallback(() => {
    const el = tableScrollRef.current;
    if (!el) return;
    setMoreToRight(el.scrollWidth - el.scrollLeft - el.clientWidth > 4);
  }, []);
  const { activeStudy } = useStudy();
  const { toast, confirm } = useFeedback();
  const [participants, setParticipants] = useState<ParticipantRow[]>([]);

  useEffect(() => {
    updateScrollHint();
    window.addEventListener('resize', updateScrollHint);
    return () => window.removeEventListener('resize', updateScrollHint);
  }, [updateScrollHint, participants.length]);

  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [responses, setResponses] = useState<ResponseRow[]>([]);
  const [safetyAlerts, setSafetyAlerts] = useState<SafetyAlertRow[]>([]);
  const [referenceNow, setReferenceNow] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sendOpen, setSendOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'study' | 'test' | 'at_risk' | 'inactive_48h'>(() => {
    if (typeof window !== 'undefined') {
      const f = new URLSearchParams(window.location.search).get('filter');
      if (f === 'study' || f === 'test' || f === 'at_risk' || f === 'inactive_48h') return f;
    }
    return 'all';
  });

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [sentCount, setSentCount] = useState(0);
  const [newCode, setNewCode] = useState<string | null>(null);

  const fetchParticipants = useCallback(async () => {
    if (!activeStudy) return;
    setLoading(true);
    const [pRes, sRes, aRes] = await Promise.all([
      supabase
        .from('participants')
        .select('*')
        .eq('study_id', activeStudy.id)
        .order('created_at', { ascending: false }),
      supabase.from('surveys').select('id').eq('study_id', activeStudy.id),
      supabase
        .from('safety_alerts')
        .select('*')
        .eq('study_id', activeStudy.id)
        .eq('status', 'open')
        .order('created_at', { ascending: false }),
    ]);

    if (pRes.error) console.error('Error fetching participants:', pRes.error);
    const pList = (pRes.data || []) as ParticipantRow[];
    setParticipants(pList);
    setSafetyAlerts((aRes.data || []) as SafetyAlertRow[]);

    const surveyRows = (sRes.data || []) as { id: string }[];
    const surveyIds = surveyRows.map((s) => s.id);
    if (surveyIds.length > 0 && pList.length > 0) {
      const [schRes, respRes] = await Promise.all([
        supabase
          .from('schedules')
          .select('id, participant_id, survey_id, status, trigger_time, expires_at')
          .in('survey_id', surveyIds),
        supabase
          .from('responses')
          .select('id, participant_id, created_at')
          .in('survey_id', surveyIds),
      ]);
      setSchedules((schRes.data || []) as ScheduleRow[]);
      setResponses((respRes.data || []) as ResponseRow[]);
    } else {
      setSchedules([]);
      setResponses([]);
    }

    setReferenceNow(Date.now());
    setLoading(false);
  }, [activeStudy]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!activeStudy) {
        setLoading(false);
        return;
      }
      await fetchParticipants();
    }
    if (!cancelled) void load();
    return () => {
      cancelled = true;
    };
  }, [activeStudy, fetchParticipants]);

  const adherenceByParticipant = useMemo(() => {
    const map = new Map<string, AdherenceInfo>();
    const schedByP = new Map<string, ScheduleRow[]>();
    for (const s of schedules) {
      const arr = schedByP.get(s.participant_id);
      if (arr) arr.push(s);
      else schedByP.set(s.participant_id, [s]);
    }
    const latestRespByP = new Map<string, string>();
    for (const r of responses) {
      const prev = latestRespByP.get(r.participant_id);
      if (!prev || new Date(r.created_at).getTime() > new Date(prev).getTime()) {
        latestRespByP.set(r.participant_id, r.created_at);
      }
    }

    for (const p of participants) {
      const pSched = schedByP.get(p.id) || [];
      let completed = 0;
      let missed = 0;
      let due = 0;

      for (const s of pSched) {
        if (s.status === 'cancelled') continue;
        const isDue =
          s.status === 'completed' ||
          s.status === 'missed' ||
          new Date(s.trigger_time).getTime() <= referenceNow;
        if (!isDue) continue;
        due++;
        if (s.status === 'completed') completed++;
        else if (
          s.status === 'missed' ||
          (s.expires_at && new Date(s.expires_at).getTime() < referenceNow)
        ) {
          missed++;
        }
      }

      const rate = due > 0 ? Math.round((completed / due) * 100) : null;
      const lastResponseAt = latestRespByP.get(p.id) || null;
      const hoursSinceLast = lastResponseAt
        ? (referenceNow - new Date(lastResponseAt).getTime()) / 3600_000
        : (referenceNow - new Date(p.created_at).getTime()) / 3600_000;
      const inactive48h =
        !p.is_test &&
        p.status !== 'completed' &&
        p.status !== 'archived' &&
        hoursSinceLast >= 48;
      const atRisk =
        !p.is_test && (missed >= 2 || inactive48h || (due >= 2 && rate !== null && rate < 50));

      map.set(p.id, { completed, due, missed, rate, lastResponseAt, inactive48h, atRisk });
    }
    return map;
  }, [participants, schedules, responses, referenceNow]);

  const [reminderText, setReminderText] = useState(
    'Hi! Just a friendly check-in: you have a few open surveys waiting. It only takes a minute whenever you have time. Thank you for taking part!'
  );
  const [sendingReminder, setSendingReminder] = useState(false);

  const sendReminders = async () => {
    const targets = participants.filter((p) => adherenceByParticipant.get(p.id)?.atRisk);
    if (targets.length === 0 || !reminderText.trim()) return;
    const ok = await confirm({
      title: `Send reminder to ${targets.length} participant${targets.length === 1 ? '' : 's'}?`,
      description: 'The message appears in their in-app Messages tab. Participants stay anonymous to you.',
      confirmLabel: 'Send reminder',
    });
    if (!ok) return;
    setSendingReminder(true);
    const { error } = await supabase.from('chat_messages').insert(
      targets.map((p) => ({ participant_id: p.id, sender_type: 'researcher', text: reminderText.trim() }))
    );
    setSendingReminder(false);
    if (error) {
      toast(`Could not send reminders: ${error.message}`, 'error');
      return;
    }
    void logAudit(activeStudy?.id, 'Reminder sent', `${targets.length} participant(s) flagged as needing check-in`);
    toast(`Reminder sent to ${targets.length} participant${targets.length === 1 ? '' : 's'}.`, 'success');
  };

  const atRiskCount = useMemo(
    () => Array.from(adherenceByParticipant.values()).filter((a) => a.atRisk).length,
    [adherenceByParticipant]
  );

  const inactive48hCount = useMemo(
    () => Array.from(adherenceByParticipant.values()).filter((a) => a.inactive48h).length,
    [adherenceByParticipant]
  );

  const filteredParticipants = useMemo(() => {
    return participants.filter((p) => {
      if (filterMode === 'test' && !p.is_test) return false;
      if (filterMode === 'study' && p.is_test) return false;
      if (filterMode === 'at_risk' && !adherenceByParticipant.get(p.id)?.atRisk) return false;
      if (filterMode === 'inactive_48h' && !adherenceByParticipant.get(p.id)?.inactive48h) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          String(p.access_code || '').toLowerCase().includes(q) ||
          String(p.id || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [participants, filterMode, searchQuery, adherenceByParticipant]);

  const generateAccessCode = async () => {
    if (!activeStudy) return toast('Select an active study first.', 'error');
    setGenerating(true);
    const code = Math.random().toString(36).substring(2, 8).toUpperCase();
    const { error } = await supabase
      .from('participants')
      .insert([{ access_code: code, study_id: activeStudy.id }]);
    if (error) {
      toast('Failed to generate access code.', 'error');
    } else {
      setNewCode(code);
      await fetchParticipants();
    }
    setGenerating(false);
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast(`Copied ${label} to clipboard`, 'success');
    } catch {
      toast(`${label}: ${value}`, 'info');
    }
  };

  const toggleSelection = (id: string) => {
    const newSelection = new Set(selectedIds);
    if (newSelection.has(id)) newSelection.delete(id);
    else newSelection.add(id);
    setSelectedIds(newSelection);
  };

  const toggleAll = () => {
    if (selectedIds.size === filteredParticipants.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredParticipants.map((p) => p.id)));
    }
  };

  const deleteSelected = async () => {
    if (selectedIds.size === 0) return;
    const ok = await confirm({
      title: `Remove ${selectedIds.size} participant(s)?`,
      description:
        'Only test participants and participants without recorded answers can be deleted; active study participants with data are automatically preserved.',
      confirmLabel: 'Delete Selected',
      danger: true,
    });
    if (!ok) return;

    const { data, error } = await supabase
      .from('participants')
      .delete()
      .in('id', Array.from(selectedIds))
      .select('id');

    if (error) {
      toast('Error deleting participants.', 'error');
    } else {
      const kept = selectedIds.size - (data?.length ?? 0);
      if (kept > 0) {
        toast(
          `${data?.length ?? 0} deleted; ${kept} preserved because they have study answers.`,
          'info'
        );
      } else {
        toast(`Removed ${data?.length ?? 0} participant(s).`, 'success');
      }
      setSelectedIds(new Set());
      fetchParticipants();
    }
  };

  const toggleTestStatus = async (id: string, currentStatus: boolean) => {
    const { error } = await supabase
      .from('participants')
      .update({ is_test: !currentStatus })
      .eq('id', id);
    if (error) {
      toast('Error updating test participant flag.', 'error');
    } else {
      toast(currentStatus ? 'Counted as a real participant again.' : 'Marked as a test account: left out of exports by default.', 'success');
      fetchParticipants();
    }
  };

  const resetEvents = async (id: string) => {
    const ok = await confirm({
      title: 'Reset event-triggered surveys?',
      description:
        'Attempts to reset event-triggered survey completions for this participant (subject to database data-retention policies).',
      confirmLabel: 'Reset Events',
    });
    if (!ok) return;

    if (!activeStudy) return;
    const { data: eventSurveys } = await supabase
      .from('surveys')
      .select('id')
      .eq('trigger_type', 'event')
      .eq('study_id', activeStudy.id);
    if (!eventSurveys || eventSurveys.length === 0) {
      toast('No event-triggered surveys exist in this study.', 'info');
      return;
    }

    const eventIds = eventSurveys.map((s) => s.id);
    const { data, error } = await supabase
      .from('responses')
      .delete()
      .eq('participant_id', id)
      .in('survey_id', eventIds)
      .select('id');

    if (error) {
      toast('Error resetting event surveys.', 'error');
    } else if (!data || data.length === 0) {
      toast('Protected: logged study answers cannot be deleted from the dashboard.', 'info');
    } else {
      toast('Event surveys reset for participant.', 'success');
    }
  };

  const studyJoinUrl = activeStudy?.clinic_code ? buildMagicJoinUrl(activeStudy.clinic_code) : '';

  const printFlyer = () => {
    window.print();
  };

  return (
    <div className="fade-in">
      <header className={styles.header} style={{ flexWrap: 'wrap', gap: 'var(--space-4)' }}>
        <div>
          <h1 className={styles.title}>Participants &amp; Recruitment</h1>
          <p style={{ margin: 'var(--space-1) 0 0', color: 'var(--foreground-muted)', fontSize: 'var(--text-md)' }}>
            Invite people and follow how they are doing. Everyone who joins gets the study schedule.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          {activeStudy?.clinic_code && (
            <button type="button" className="btn btn-primary" onClick={() => setQrModalOpen(true)}>
              <QrIcon size={16} />
              <span>Invite &amp; QR Poster</span>
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={generateAccessCode}
            disabled={generating}
          >
            {generating ? <RefreshCw size={16} className="spin" /> : <UserPlus size={16} />}
            <span>Generate Access Code</span>
          </button>
        </div>
      </header>

      {activeStudy && (
        <div style={{ marginBottom: 'var(--space-5)' }}>
          <StudyPath
            studyId={activeStudy.id}
            scheduleMode={activeStudy.schedule_mode}
            refreshKey={`${participants.length}-${sentCount}`}
            currentHref="/participants"
            renderNext={(next) =>
              next.key === 'follow' || (next.key === 'send' && participants.some(isSchedulable)) ? (
                <SendGuide
                  kind={next.key === 'send' ? 'send' : activeStudy.schedule_mode === 'manual' ? 'manual' : 'auto'}
                  selectedCount={selectedIds.size}
                  selectableCount={filteredParticipants.filter(isSchedulable).length}
                  responsesHref={next.key === 'follow' ? next.href : undefined}
                  onSelectAll={() => setSelectedIds(new Set(filteredParticipants.filter(isSchedulable).map((p) => p.id)))}
                  onSend={() => setSendOpen(true)}
                />
              ) : null
            }
          />
        </div>
      )}

      <InfoGuide
        storageKey="participants"
        title="How anonymous recruitment & Dropout Watch work"
        summary="Participants never enter their name, email, or phone number — making GDPR and university IRB/ethics approval straightforward."
        examples={[
          {
            label: 'Study Join Code vs. Personal ID',
            text: `Share the Study Join Code (${activeStudy?.clinic_code || 'STUDY-2027'}) via QR flyer or link. Each person who joins automatically receives their own unique anonymous Participant ID (e.g. DEMO-1001).`,
          },
          {
            label: 'Adherence & Dropout Watch',
            text: 'Each row shows how many due surveys a participant has completed. If someone misses 2+ surveys or drops below 50%, a "Needs Check-in" badge appears so you can send a friendly anonymous message.',
          },
          {
            label: 'Test Accounts',
            text: 'Tick the "Test" box on your own phone account so your trial answers are automatically excluded when you export real research data.',
          },
        ]}
      />

      {/* Search & Filter Toolbar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 'var(--space-3)',
          flexWrap: 'wrap',
          marginBottom: 'var(--space-4)',
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: '360px' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: '0.9rem',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--foreground-subtle)',
            }}
          />
          <input
            type="search"
            aria-label="Search by participant ID"
            placeholder="Search by participant ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="ema-input"
            style={{ paddingLeft: 'var(--space-10)', borderRadius: 'var(--radius-full)', background: 'var(--surface)' }}
          />
        </div>

        <SegmentedControl
          ariaLabel="Filter participants"
          variant="pill"
          value={filterMode}
          onChange={setFilterMode}
          options={[
            { value: 'all', label: 'All' },
            { value: 'study', label: 'Real Participants' },
            { value: 'at_risk', label: 'Needs Check-in', count: atRiskCount },
            { value: 'inactive_48h', label: 'Inactive 48h', count: inactive48hCount },
            { value: 'test', label: 'Test Accounts' },
          ]}
        />
      </div>

      {safetyAlerts.length > 0 && (() => {
        const grouped = Array.from(
          safetyAlerts.reduce((acc, alert) => {
            const list = acc.get(alert.participant_id) || [];
            list.push(alert);
            acc.set(alert.participant_id, list);
            return acc;
          }, new Map<string, SafetyAlertRow[]>())
        );
        return (
          <section
            className="bento-card"
            style={{
              padding: 'var(--space-4) var(--space-5)',
              marginBottom: 'var(--space-4)',
              border: '2px solid var(--danger)',
              background: 'var(--danger-bg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-2)', marginBottom: 'var(--space-2)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', fontWeight: 700, color: 'var(--danger)' }}>
                <AlertTriangle size={18} />
                <span>
                  Open Clinical Safety Alerts ({safetyAlerts.length} across {grouped.length} participant{grouped.length === 1 ? '' : 's'})
                </span>
              </div>
            </div>
            <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
              {grouped.map(([participantId, alerts]) => {
                const latest = alerts[0];
                const p = participants.find((x) => x.id === participantId);
                return (
                  <div
                    key={participantId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 'var(--space-3)',
                      flexWrap: 'wrap',
                      background: 'var(--primitive-white)',
                      padding: 'var(--space-3) var(--space-4)',
                      borderRadius: '10px',
                    }}
                  >
                    <div style={{ fontSize: 'var(--text-sm)' }}>
                      <strong>{p?.access_code || participantId}</strong>
                      {alerts.length > 1 && (
                        <span
                          style={{
                            marginLeft: 'var(--space-2)',
                            padding: '0.1rem var(--space-2)',
                            borderRadius: 'var(--radius-full)',
                            background: 'var(--danger-bg)',
                            color: 'var(--danger)',
                            fontWeight: 700,
                            fontSize: 'var(--text-xs)',
                          }}
                        >
                          ×{alerts.length}
                        </span>
                      )}{' '}
                      triggered <code>{latest.threshold_label || 'risk'}</code> (latest value{' '}
                      <strong>{latest.trigger_value}</strong>){' '}
                      <span style={{ color: 'var(--foreground-muted)' }}>
                        · {formatDateTime(latest.created_at)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: 'var(--space-1) var(--space-3)', fontSize: 'var(--text-sm)' }}
                      onClick={async () => {
                        const { data: userData } = await supabase.auth.getUser();
                        const ids = alerts.map((a) => a.id);
                        const { data: updated, error: ackErr } = await supabase
                          .from('safety_alerts')
                          .update({
                            status: 'acknowledged',
                            acknowledged_by: userData?.user?.email || 'clinical_monitor',
                            acknowledged_at: new Date().toISOString(),
                          })
                          .in('id', ids)
                          .select('id');
                        if (ackErr || !updated || updated.length === 0) {
                          toast(
                            ackErr?.message || 'Permission denied: only clinical monitors or study owners can acknowledge safety alerts.',
                            'error'
                          );
                          return;
                        }
                        await logAudit(
                          activeStudy?.id,
                          'safety_alert.acknowledged',
                          `Participant ${p?.access_code || participantId} (${updated.length} alert${updated.length === 1 ? '' : 's'}, latest value ${latest.trigger_value})`
                        );
                        toast(
                          updated.length > 1
                            ? `Acknowledged all ${updated.length} alerts for ${p?.access_code || participantId}.`
                            : 'Safety alert acknowledged and logged.',
                          'success',
                          {
                            action: {
                              label: 'Undo',
                              onClick: async () => {
                                await supabase
                                  .from('safety_alerts')
                                  .update({ status: 'open', acknowledged_by: null, acknowledged_at: null })
                                  .in('id', ids);
                                fetchParticipants();
                                toast('Safety alert reopened.', 'info');
                              },
                            },
                          }
                        );
                        fetchParticipants();
                      }}
                    >
                      {alerts.length > 1 ? `Acknowledge All (${alerts.length})` : 'Acknowledge'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}

      {filterMode === 'at_risk' && atRiskCount > 0 && (
        <div className="bento-card" style={{ padding: 'var(--space-4) var(--space-5)', marginBottom: 'var(--space-4)' }}>
          <label style={{ display: 'block', fontWeight: 600, fontSize: 'var(--text-sm)', marginBottom: 'var(--space-2)' }} htmlFor="reminder-text">
            Reminder message to {atRiskCount} participant{atRiskCount === 1 ? '' : 's'}
          </label>
          <textarea
            id="reminder-text"
            className="ema-input"
            rows={3}
            value={reminderText}
            onChange={(e) => setReminderText(e.target.value)}
            style={{ resize: 'vertical' }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'var(--space-2)' }}>
            <button type="button" className="btn btn-primary" onClick={sendReminders} disabled={sendingReminder || !reminderText.trim()}>
              {sendingReminder ? 'Sending...' : 'Send reminder'}
            </button>
          </div>
        </div>
      )}

      {!loading && participants.length === 0 ? (
        <EmptyState
          title="No participants yet"
          text="Share the join link or QR poster. People appear here as soon as they join."
        >
          <button type="button" className="btn btn-primary" onClick={() => setQrModalOpen(true)}>
            <QrIcon size={16} aria-hidden="true" />
            <span>Invite &amp; QR Poster</span>
          </button>
        </EmptyState>
      ) : (
      <div
        ref={tableScrollRef}
        onScroll={updateScrollHint}
        className={`${styles.tableContainer} bento-card ${moreToRight ? styles.moreToRight : ''}`}
      >
        <table className={styles.table}>
          <thead>
            <tr>
              <th style={{ width: '40px' }}>
                <label className={styles.checkHit}>
                  <input
                    type="checkbox"
                    aria-label="Select all participants"
                    checked={
                      filteredParticipants.length > 0 && selectedIds.size === filteredParticipants.length
                  }
                    onChange={toggleAll}
                  />
                </label>
              </th>
              <th>Participant ID</th>
              <th>Adherence</th>
              <th>Last Activity</th>
              <th>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                  Status
                  {atRiskCount > 0 && (
                    <span
                      title={`${atRiskCount} participant${atRiskCount === 1 ? '' : 's'} need check-in`}
                      aria-label={`${atRiskCount} participant${atRiskCount === 1 ? '' : 's'} need check-in`}
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 'var(--radius-full)',
                        background: 'var(--danger)',
                        display: 'inline-block',
                        flexShrink: 0,
                        boxShadow: '0 0 0 2px var(--danger-bg)',
                      }}
                    />
                  )}
                </span>
              </th>
              <th>Enrolled</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', color: 'var(--foreground-muted)' }}>
                  Loading participants...
                </td>
              </tr>
            ) : filteredParticipants.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', color: 'var(--foreground-muted)' }}>
                  No matching participants found.
                </td>
              </tr>
            ) : (
              filteredParticipants.map((p) => {
                const stats = adherenceByParticipant.get(p.id);
                const pct = stats?.rate ?? null;
                return (
                  <tr
                    key={p.id}
                    className={inspectedId === p.id ? styles.rowSelected : undefined}
                    onClick={() => setInspectedId(p.id)}
                  >
                    <td onClick={(e) => e.stopPropagation()}>
                      <label className={styles.checkHit}>
                        <input
                          type="checkbox"
                          aria-label={`Select ${p.access_code}`}
                          checked={selectedIds.has(p.id)}
                          onChange={() => toggleSelection(p.id)}
                        />
                      </label>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => copyText(p.access_code, p.access_code)}
                          className="code-chip"
                          style={{ border: 'none', cursor: 'pointer' }}
                          title="Click to copy participant ID"
                        >
                          <span>{p.access_code}</span>
                          <Copy size={12} />
                        </button>
                        <span className="locale-pill">{String(p.language || 'en').toUpperCase()}</span>
                        {p.is_test && (
                          <span
                            title="Test account: left out of exports unless you include test accounts"
                            style={{
                              fontSize: 'var(--text-xs)',
                              fontWeight: 600,
                              padding: '0.12rem var(--space-2)',
                              borderRadius: 'var(--radius-full)',
                              background: 'var(--surface-muted)',
                              color: 'var(--warning)',
                            }}
                          >
                            Test
                          </span>
                        )}
                        {p.status === 'withdrawn' && (
                          <span
                            title={(p as ParticipantRow & { withdrawal_reason?: string | null }).withdrawal_reason || 'Withdrawn'}
                            style={{
                              fontSize: 'var(--text-xs)',
                              fontWeight: 600,
                              padding: '0.12rem var(--space-2)',
                              borderRadius: 'var(--radius-full)',
                              background: 'var(--danger-bg)',
                              color: 'var(--danger)',
                            }}
                          >
                            Withdrawn
                            {(p as ParticipantRow & { withdrawal_reason?: string | null }).withdrawal_reason
                              ? `: ${(p as ParticipantRow & { withdrawal_reason?: string | null }).withdrawal_reason}`
                              : ''}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      {pct === null ? (
                        <span style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
                          No prompts due yet
                        </span>
                      ) : (
                        <div style={{ minWidth: '130px' }}>
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              fontSize: 'var(--text-xs)',
                              marginBottom: 'var(--space-1)',
                            }}
                          >
                            <strong className="tabular-nums">{pct}%</strong>
                            <span style={{ color: 'var(--foreground-muted)' }} className="tabular-nums">
                              {stats?.completed}/{stats?.due} due
                            </span>
                          </div>
                          <div
                            style={{
                              height: 6,
                              borderRadius: 999,
                              background: 'var(--surface-muted)',
                              overflow: 'hidden',
                            }}
                          >
                            <div
                              style={{
                                height: '100%',
                                width: `${pct}%`,
                                background:
                                  pct >= 70
                                    ? 'var(--accent-sage-deep)'
                                    : pct >= 50
                                    ? 'var(--warning)'
                                    : 'var(--danger)',
                                borderRadius: 999,
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }} className="tabular-nums">
                      {stats?.lastResponseAt
                        ? formatShortDateTime(stats.lastResponseAt)
                        : 'No responses yet'}
                    </td>
                    <td>
                      {stats?.atRisk ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 'var(--space-1)',
                            padding: 'var(--space-1) var(--space-2)',
                            borderRadius: 999,
                            fontSize: 'var(--text-xs)',
                            fontWeight: 700,
                            background: 'var(--danger-bg)',
                            color: 'var(--danger)',
                          }}
                        >
                          <AlertTriangle size={12} /> Needs Check-in
                        </span>
                      ) : (
                        <span
                          className={`${styles.badge} ${
                            (p.status || 'active') === 'active' ? styles.badgeActive : styles.badgeInactive
                          }`}
                        >
                          {p.status || 'active'}
                        </span>
                      )}
                    </td>
                    <td style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }} className="tabular-nums">
                      {formatDate(p.created_at)}
                    </td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <div className={styles.rowActions} role="group" aria-label={`Actions for ${p.access_code}`}>
                        <button
                          type="button"
                          onClick={() => setInspectedId(p.id)}
                          className={styles.rowAction}
                          title="Inspect participant details"
                        >
                          <PanelRightOpen size={13} /> <span className={styles.rowActionLabel}>Inspect</span>
                        </button>
                        <Link
                          href={`/chat?participant=${p.id}`}
                          className={styles.rowAction}
                          title="Message participant anonymously"
                        >
                          <MessageSquare size={13} /> <span className={styles.rowActionLabel}>Message</span>
                        </Link>
                        <MenuRoot>
                          <MenuTrigger
                            className={`${styles.rowAction} ${styles.rowActionMore}`}
                            aria-label={`More actions for ${p.access_code}`}
                          >
                            <MoreHorizontal size={14} />
                          </MenuTrigger>
                          <MenuContent side="bottom" align="end">
                            <MenuItem
                              onClick={async () => {
                                const nextStatus = p.status === 'archived' ? 'active' : 'archived';
                                await supabase
                                  .from('participants')
                                  .update({ status: nextStatus })
                                  .eq('id', p.id);
                                await logAudit(
                                  activeStudy?.id,
                                  nextStatus === 'archived' ? 'participant.archived' : 'participant.reactivated',
                                  `${p.access_code} (${nextStatus === 'archived' ? 'slot freed' : 'slot active'})`
                                );
                                toast(
                                  nextStatus === 'archived'
                                    ? `${p.access_code} archived — active slot freed (answers kept).`
                                    : `${p.access_code} reactivated.`,
                                  'success'
                                );
                                fetchParticipants();
                              }}
                            >
                              <Archive size={14} />
                              <span>{p.status === 'archived' ? 'Restore participant' : 'Archive and free slot'}</span>
                            </MenuItem>
                            <MenuItem onClick={() => toggleTestStatus(p.id, p.is_test || false)}>
                              <FlaskConical size={14} />
                              <span>{p.is_test ? 'Unmark as test account' : 'Mark as test account'}</span>
                            </MenuItem>
                            <MenuItem onClick={() => resetEvents(p.id)}>
                              <RotateCcw size={14} />
                              <span>Reset event surveys</span>
                            </MenuItem>
                          </MenuContent>
                        </MenuRoot>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      )}

      <NewAccessCode code={newCode} onClose={() => setNewCode(null)} onCopy={copyText} />

      {/* Invite & QR Recruitment Kit Modal */}
      <Modal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title="Participant Invite & QR Flyer"
        subtitle={`Share this QR code or magic link to recruit participants into "${activeStudy?.name || ''}". Generated 100% locally — no third-party tracking.`}
        maxWidth="560px"
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 'var(--space-4)',
            padding: 'var(--space-4) var(--space-2) var(--space-2)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              padding: 'var(--space-4)',
              borderRadius: 'var(--radius-lg)',
              background: 'var(--primitive-white)',
              border: '1px solid var(--border-subtle)',
              boxShadow: '0 8px 24px rgba(15, 15, 15, 0.06)',
            }}
          >
            <QrCode value={studyJoinUrl} size={200} label={`QR code for ${activeStudy?.name}`} />
          </div>

          <div>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--foreground-muted)', marginBottom: 'var(--space-1)' }}>
              STUDY JOIN CODE
            </div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--text-xl)',
                fontWeight: 700,
                letterSpacing: '0.08em',
              }}
            >
              {activeStudy?.clinic_code}
            </div>
          </div>

          <div
            style={{
              width: '100%',
              padding: 'var(--space-3) var(--space-3)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--surface-muted)',
              border: '1px solid var(--border-subtle)',
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--text-xs)',
              wordBreak: 'break-all',
              color: 'var(--foreground)',
            }}
          >
            {studyJoinUrl}
          </div>

          <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)', lineHeight: 1.5 }}>
            Scanning this QR code opens the Participant App with the study code pre-filled. Participants review your consent form and get an anonymous ID automatically — no email or password required.
          </p>

          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => copyText(studyJoinUrl, 'magic invite link')}
            >
              <Copy size={15} /> Copy Magic Link
            </button>
            <a
              href={studyJoinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
            >
              <ExternalLink size={15} /> Open Join Page
            </a>
            <button type="button" className="btn" onClick={printFlyer}>
              <Printer size={15} /> Print Flyer
            </button>
          </div>
        </div>
      </Modal>

      {activeStudy && (
        <SendToSelected
          open={sendOpen && selectedIds.size > 0}
          studyId={activeStudy.id}
          participantIds={Array.from(selectedIds)}
          onClose={() => setSendOpen(false)}
          onSent={() => {
            setSendOpen(false);
            setSentCount((c) => c + 1);
            setSelectedIds(new Set());
            fetchParticipants();
          }}
        />
      )}

      {/* Floating Translucent Bulk Selection Bar */}
      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            key="bulk-bar"
            className={styles.floatingBulkBar}
            initial={{ opacity: 0, transform: 'translate(-50%, 100%)' }}
            animate={{ opacity: 1, transform: 'translate(-50%, 0%)' }}
            exit={{ opacity: 0, transform: 'translate(-50%, 100%)' }}
            transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
          >
            <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }} className="tabular-nums">
              {selectedIds.size} selected
            </span>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setSendOpen(true)}>
              <Send size={14} aria-hidden="true" />
              <span>Send survey</span>
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={deleteSelected}>
              <Trash2 size={14} />
              <span>Delete Selected</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm btn-icon"
              aria-label="Clear selection"
              onClick={() => setSelectedIds(new Set())}
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Frosted Slide-Over Participant Inspector Drawer */}
      {(() => {
        const inspected = participants.find((p) => p.id === inspectedId) || null;
        const inspectedStats = inspected ? adherenceByParticipant.get(inspected.id) : null;
        const inspectedAlerts = inspected ? safetyAlerts.filter((a) => a.participant_id === inspected.id) : [];
        const inspectedResponses = inspected
          ? responses.filter((r) => r.participant_id === inspected.id).slice(0, 6)
          : [];
        const joinUrl = inspected ? buildMagicJoinUrl(inspected.access_code) : '';

        return (
          <InspectorDrawer
            open={Boolean(inspected)}
            onClose={() => setInspectedId(null)}
            title={
              inspected ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                  <span style={{ fontFamily: 'var(--font-mono)' }}>{inspected.access_code}</span>
                  <span className="locale-pill">{String(inspected.language || 'en').toUpperCase()}</span>
                </span>
              ) : ''
            }
            subtitle={inspected ? `Enrolled ${formatDate(inspected.created_at)} · ${inspected.status || 'active'}` : undefined}
          >
            {inspected && (
              <>
                {/* Adherence Summary */}
                <div className={styles.inspectorSection}>
                  <span className={styles.inspectorKicker}>Adherence</span>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 'var(--space-3)' }}>
                    <strong style={{ fontSize: 'var(--text-2xl)', fontFamily: 'var(--font-display)' }} className="tabular-nums">
                      {inspectedStats?.rate !== null && inspectedStats?.rate !== undefined ? `${inspectedStats.rate}%` : '—'}
                    </strong>
                    <span style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }} className="tabular-nums">
                      {inspectedStats?.completed ?? 0} / {inspectedStats?.due ?? 0} due · {inspectedStats?.missed ?? 0} missed
                    </span>
                  </div>
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--foreground-muted)' }}>
                    Last response: {inspectedStats?.lastResponseAt ? formatDateTime(inspectedStats.lastResponseAt) : 'No responses yet'}
                  </div>
                </div>

                {/* Open Safety Alerts for this Participant */}
                {inspectedAlerts.length > 0 && (
                  <div className={styles.inspectorSection} style={{ borderColor: 'var(--danger)', background: 'var(--danger-bg)' }}>
                    <span className={styles.inspectorKicker} style={{ color: 'var(--danger)' }}>
                      Open Safety Alerts ({inspectedAlerts.length})
                    </span>
                    {inspectedAlerts.map((a) => (
                      <div key={a.id} style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground)' }}>
                        <code>{a.threshold_label || 'risk'}</code> · value <strong>{a.trigger_value}</strong>{' '}
                        <span style={{ color: 'var(--foreground-muted)' }}>({formatShortDateTime(a.created_at)})</span>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={async () => {
                        const { data: userData } = await supabase.auth.getUser();
                        const ids = inspectedAlerts.map((a) => a.id);
                        const { data: updated, error: ackErr } = await supabase
                          .from('safety_alerts')
                          .update({
                            status: 'acknowledged',
                            acknowledged_by: userData?.user?.email || 'clinical_monitor',
                            acknowledged_at: new Date().toISOString(),
                          })
                          .in('id', ids)
                          .select('id');
                        if (ackErr || !updated?.length) {
                          toast(ackErr?.message || 'Permission denied acknowledging alert.', 'error');
                          return;
                        }
                        await logAudit(
                          activeStudy?.id,
                          'safety_alert.acknowledged',
                          `Participant ${inspected.access_code} (${updated.length} alert${updated.length === 1 ? '' : 's'})`
                        );
                        toast('Safety alert acknowledged.', 'success', {
                          action: {
                            label: 'Undo',
                            onClick: async () => {
                              await supabase
                                .from('safety_alerts')
                                .update({ status: 'open', acknowledged_by: null, acknowledged_at: null })
                                .in('id', ids);
                              fetchParticipants();
                            },
                          },
                        });
                        fetchParticipants();
                      }}
                    >
                      Acknowledge {inspectedAlerts.length > 1 ? `All (${inspectedAlerts.length})` : 'Alert'}
                    </button>
                  </div>
                )}

                {/* Recent Responses */}
                <div className={styles.inspectorSection}>
                  <span className={styles.inspectorKicker}>Recent Submissions ({inspectedResponses.length})</span>
                  {inspectedResponses.length === 0 ? (
                    <span style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>No submissions logged yet.</span>
                  ) : (
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                      {inspectedResponses.map((r) => (
                        <li key={r.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--text-xs)', color: 'var(--foreground-muted)' }}>
                          <span>Logged check-in</span>
                          <time className="tabular-nums">{formatShortDateTime(r.created_at)}</time>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Magic Join QR */}
                <div className={styles.inspectorSection} style={{ alignItems: 'center', textAlign: 'center' }}>
                  <span className={styles.inspectorKicker}>Personal Magic Join QR</span>
                  <div style={{ padding: 'var(--space-3)', borderRadius: 'var(--radius-md)', background: 'var(--primitive-white)' }}>
                    <QrCode value={joinUrl} size={136} label={`Magic join QR for ${inspected.access_code}`} />
                  </div>
                  <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', justifyContent: 'center' }}>
                    <button type="button" className="btn btn-sm" onClick={() => copyText(joinUrl, 'magic link')}>
                      <Copy size={13} /> Copy Link
                    </button>
                    <Link href={`/chat?participant=${inspected.id}`} className="btn btn-primary btn-sm">
                      <MessageSquare size={13} /> Open Chat
                    </Link>
                  </div>
                </div>

                {/* Archive / Restore with Hold-to-Confirm */}
                <div className={styles.inspectorSection}>
                  <span className={styles.inspectorKicker}>Lifecycle</span>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)' }}>
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--foreground-muted)' }}>
                      {inspected.status === 'archived'
                        ? 'Archived (answers preserved).'
                        : 'Hold to archive and free an active license slot.'}
                    </span>
                    <HoldToConfirmButton
                      holdLabel="Archiving…"
                      onConfirm={async () => {
                        const nextStatus = inspected.status === 'archived' ? 'active' : 'archived';
                        await supabase.from('participants').update({ status: nextStatus }).eq('id', inspected.id);
                        await logAudit(
                          activeStudy?.id,
                          nextStatus === 'archived' ? 'participant.archived' : 'participant.reactivated',
                          inspected.access_code
                        );
                        toast(`${inspected.access_code} ${nextStatus === 'archived' ? 'archived' : 'restored'}.`, 'success');
                        fetchParticipants();
                      }}
                    >
                      <Archive size={13} />
                      <span>{inspected.status === 'archived' ? 'Hold to Restore' : 'Hold to Archive'}</span>
                    </HoldToConfirmButton>
                  </div>
                </div>
              </>
            )}
          </InspectorDrawer>
        );
      })()}
    </div>
  );
}
