'use client';

import { useEffect, useState } from 'react';
import { Send, Clock, Repeat, Trash2, Shuffle } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';
import styles from './page.module.css';

export default function SchedulesDashboard() {
  const { activeStudy } = useStudy();
  const [surveys, setSurveys] = useState<any[]>([]);
  const [participants, setParticipants] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);

  const [selectedSurvey, setSelectedSurvey] = useState('');
  const [selectedParticipant, setSelectedParticipant] = useState('ALL');
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');
  const [recurrence, setRecurrence] = useState('none');
  const [recurrenceEnd, setRecurrenceEnd] = useState('');
  const [useTimeWindow, setUseTimeWindow] = useState(false);
  const [windowStart, setWindowStart] = useState('18:00');
  const [windowEnd, setWindowEnd] = useState('21:00');
  
  const [loading, setLoading] = useState(false);
  
  const triggerNotifications = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('push-scheduler');
      if (error) throw error;
      alert(`Notification engine finished: ${data.processed || 0} notifications sent.`);
      fetchData();
    } catch (err: any) {
      console.error(err);
      alert('Error triggering notifications: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [activeStudy]);

  async function fetchData() {
    if (!activeStudy) return;
    
    const [surveysRes, participantsRes] = await Promise.all([
      supabase.from('surveys').select('*').eq('is_active', true).eq('study_id', activeStudy.id).order('created_at', { ascending: false }),
      supabase.from('participants').select('*').eq('study_id', activeStudy.id).order('created_at', { ascending: false })
    ]);
    
    const surveyIds = surveysRes.data?.map(s => s.id) || [];
    
    const schedulesRes = await supabase
      .from('schedules')
      .select('*, surveys(title), participants(access_code)')
      .in('survey_id', surveyIds.length > 0 ? surveyIds : ['00000000-0000-0000-0000-000000000000'])
      .order('trigger_time', { ascending: false })
      .limit(50);

    if (surveysRes.data) setSurveys(surveysRes.data);
    if (participantsRes.data) setParticipants(participantsRes.data);
    if (schedulesRes.data) setSchedules(schedulesRes.data);
  }

  function randomTimeBetween(start: string, end: string): string {
    const [startH, startM] = start.split(':').map(Number);
    const [endH, endM] = end.split(':').map(Number);
    const startMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;
    const randomMinutes = startMinutes + Math.floor(Math.random() * (endMinutes - startMinutes));
    const h = String(Math.floor(randomMinutes / 60)).padStart(2, '0');
    const m = String(randomMinutes % 60).padStart(2, '0');
    return `${h}:${m}`;
  }

  const handleSendNow = async () => {
    await createSchedule(new Date());
  };

  const handleSchedule = async () => {
    if (!scheduleDate) return alert('Please select a start date.');
    
    let time = scheduleTime;
    if (useTimeWindow) {
      time = randomTimeBetween(windowStart, windowEnd);
    }
    if (!time) return alert('Please select a time or enable the random time window.');
    
    const dateStr = `${scheduleDate}T${time}:00`;
    const dateObj = new Date(dateStr);
    await createSchedule(dateObj);
  };

  const createSchedule = async (triggerTime: Date) => {
    if (!selectedSurvey) return alert('Please select a survey first.');
    setLoading(true);

    try {
      let targetParticipants = [];
      
      if (selectedParticipant === 'ALL') {
        if (!window.confirm("WARNING: You are about to send this survey to ALL participants. Do you want to proceed?")) {
          setLoading(false);
          return;
        }
        targetParticipants = participants.map(p => p.id);
      } else {
        targetParticipants = [selectedParticipant];
      }

      const rowsToInsert = targetParticipants.map(pId => ({
        survey_id: selectedSurvey,
        participant_id: pId,
        trigger_time: triggerTime.toISOString(),
        status: 'pending',
        recurrence: recurrence,
        recurrence_end: recurrenceEnd ? new Date(`${recurrenceEnd}T23:59:59`).toISOString() : null,
        window_start: useTimeWindow ? windowStart : null,
        window_end: useTimeWindow ? windowEnd : null,
      }));

      const { error } = await supabase.from('schedules').insert(rowsToInsert);
      
      if (error) throw error;
      
      // Trigger the edge function immediately so notifications go out without waiting for the cron job
      await supabase.functions.invoke('push-scheduler');
      
      const recLabel = recurrence !== 'none' ? ` (repeating ${recurrence})` : '';
      const windowLabel = useTimeWindow ? ` (random time ${windowStart}–${windowEnd})` : '';
      alert(`Successfully scheduled survey for ${targetParticipants.length} participant(s)${recLabel}${windowLabel}.`);
      
      // Clear form
      setScheduleDate('');
      setScheduleTime('');
      setRecurrence('none');
      setRecurrenceEnd('');
      setUseTimeWindow(false);
      fetchData();
    } catch (err: any) {
      console.error(err);
      alert('Error creating schedule: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const deleteSchedule = async (scheduleId: string) => {
    if (!window.confirm('Delete this schedule? If it is recurring, future occurrences will be cancelled.')) return;
    await supabase
      .from('schedules')
      .delete()
      .eq('id', scheduleId);
    fetchData();
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending': return <span className={styles.statusPending}>PENDING</span>;
      case 'sent': return <span className={styles.statusSent}>AVAILABLE (SENT)</span>;
      case 'completed': return <span style={{background: '#f1f5f9', color: '#64748b', padding: '0.25rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600}}>COMPLETED</span>;
      case 'missed': return <span style={{background: '#fee2e2', color: '#ef4444', padding: '0.25rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600}}>MISSED</span>;
      default: return <span>{status.toUpperCase()}</span>;
    }
  };

  const recurrenceLabel = (r: string) => {
    const labels: Record<string, string> = { none: '—', hourly: 'Every hour', daily: 'Every day', weekly: 'Every week', monthly: 'Every month' };
    return labels[r] || r;
  };

  return (
    <div className={`fade-in ${styles.container}`}>
      <div className={styles.header}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', width: '100%' }}>
          <div>
            <h1>Survey Scheduling</h1>
            <p style={{ opacity: 0.7 }}>Schedule one-time, recurring, or randomized surveys via Push Notifications.</p>
          </div>
          <button 
            className={styles.primaryBtn} 
            onClick={triggerNotifications}
            disabled={loading}
            style={{ color: 'white', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
          >
            <Send size={18} /> Run Notification Engine
          </button>
        </div>
      </div>

      <div className={styles.card}>
        <h2>Create Schedule</h2>
        <br />
        
        <div className={styles.formGroup}>
          <label>Select Survey</label>
          <select 
            className={styles.select} 
            value={selectedSurvey}
            onChange={e => setSelectedSurvey(e.target.value)}
          >
            <option value="">-- Choose a survey --</option>
            {surveys.map(s => (
              <option key={s.id} value={s.id}>{s.title}{s.trigger_type === 'event' ? ' ⚡ (event)' : ''}</option>
            ))}
          </select>
        </div>

        <div className={styles.formGroup}>
          <label>Target Participants</label>
          <select 
            className={styles.select}
            value={selectedParticipant}
            onChange={e => setSelectedParticipant(e.target.value)}
          >
            <option value="ALL">All Participants (Broadcast)</option>
            {participants.map(p => (
              <option key={p.id} value={p.id}>{p.access_code}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: '1rem' }}>
          <div className={styles.formGroup} style={{ flex: 1 }}>
            <label>Start Date</label>
            <input 
              type="date" 
              className={styles.input} 
              value={scheduleDate}
              onChange={e => setScheduleDate(e.target.value)}
            />
          </div>
          {!useTimeWindow && (
            <div className={styles.formGroup} style={{ flex: 1 }}>
              <label>Time of Day</label>
              <input 
                type="time" 
                className={styles.input}
                value={scheduleTime}
                onChange={e => setScheduleTime(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* Random time window toggle */}
        <div className={styles.formGroup}>
          <label className={styles.checkboxLabel}>
            <input 
              type="checkbox" 
              checked={useTimeWindow}
              onChange={e => setUseTimeWindow(e.target.checked)}
            />
            <Shuffle size={16} />
            Randomize time within a window
          </label>
        </div>

        {useTimeWindow && (
          <div style={{ display: 'flex', gap: '1rem' }}>
            <div className={styles.formGroup} style={{ flex: 1 }}>
              <label>Window Start</label>
              <input 
                type="time" 
                className={styles.input}
                value={windowStart}
                onChange={e => setWindowStart(e.target.value)}
              />
            </div>
            <div className={styles.formGroup} style={{ flex: 1 }}>
              <label>Window End</label>
              <input 
                type="time" 
                className={styles.input}
                value={windowEnd}
                onChange={e => setWindowEnd(e.target.value)}
              />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '1rem' }}>
          <div className={styles.formGroup} style={{ flex: 1 }}>
            <label>Repeat</label>
            <select 
              className={styles.select}
              value={recurrence}
              onChange={e => setRecurrence(e.target.value)}
            >
              <option value="none">Don't repeat (one-time)</option>
              <option value="hourly">Every hour</option>
              <option value="daily">Every day</option>
              <option value="weekly">Every week</option>
              <option value="monthly">Every month</option>
            </select>
          </div>
          {recurrence !== 'none' && (
            <div className={styles.formGroup} style={{ flex: 1 }}>
              <label>Repeat Until (optional)</label>
              <input 
                type="date" 
                className={styles.input}
                value={recurrenceEnd}
                onChange={e => setRecurrenceEnd(e.target.value)}
              />
            </div>
          )}
        </div>

        <div className={styles.buttonRow}>
          <button 
            className={styles.primaryBtn} 
            onClick={handleSendNow} 
            disabled={loading || !selectedSurvey}
          >
            <Send size={18} /> Send Immediately
          </button>
          
          <button 
            className={styles.secondaryBtn} 
            onClick={handleSchedule}
            disabled={loading || !selectedSurvey || !scheduleDate}
          >
            <Clock size={18} /> {recurrence !== 'none' ? 'Start Recurring' : 'Schedule for Later'}
          </button>
        </div>
      </div>

      <div className={styles.card}>
        <h2>Recent Schedules</h2>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Status</th>
              <th>Survey</th>
              <th>Participant</th>
              <th>Trigger Time</th>
              <th>Repeat</th>
              <th>Window</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {schedules.map(sch => (
              <tr key={sch.id}>
                <td>
                  {getStatusBadge(sch.status)}
                </td>
                <td>{sch.surveys?.title}</td>
                <td><span style={{ fontFamily: 'var(--font-geist-mono)' }}>{sch.participants?.access_code}</span></td>
                <td>{new Date(sch.trigger_time).toLocaleString()}</td>
                <td>
                  {sch.recurrence && sch.recurrence !== 'none' ? (
                    <span className={styles.statusRecurring}>
                      <Repeat size={12} /> {recurrenceLabel(sch.recurrence)}
                    </span>
                  ) : '—'}
                </td>
                <td>
                  {sch.window_start && sch.window_end ? (
                    <span className={styles.statusWindow}>
                      <Shuffle size={12} /> {sch.window_start.slice(0,5)}–{sch.window_end.slice(0,5)}
                    </span>
                  ) : '—'}
                </td>
                <td>
                  <button 
                    className={styles.cancelBtn}
                    onClick={() => deleteSchedule(sch.id)}
                    title="Delete schedule"
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
            {schedules.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', opacity: 0.5, padding: '2rem' }}>
                  No schedules created yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
