'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Plus, Trash2, Clock, Calendar, AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';
import StudyTeam from '@/components/StudyTeam/StudyTeam';
import StudyTexts from '@/components/StudyTexts/StudyTexts';
import StudyStatus from '@/components/StudyStatus/StudyStatus';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import styles from './page.module.css';

// Protocol times are entered and shown in this time zone (stored as UTC).
const STUDY_TIMEZONE = process.env.NEXT_PUBLIC_STUDY_TIMEZONE || 'Europe/Helsinki';

function formatTimeFromDB(utcTime: string | null) {
  if (!utcTime) return '';
  const todayStr = new Date().toISOString().split('T')[0];
  const d = new Date(`${todayStr}T${utcTime}Z`);
  return formatInTimeZone(d, STUDY_TIMEZONE, 'HH:mm (zzz)');
}

function parseTimeToDB(localTime: string | null) {
  if (!localTime) return null;
  const todayStr = new Date().toISOString().split('T')[0];
  const d = fromZonedTime(`${todayStr}T${localTime}:00`, STUDY_TIMEZONE);
  return d.toISOString().substring(11, 19);
}

interface Rule {
  id: string;
  phase: 'pre_intervention' | 'post_intervention';
  survey_id: string;
  offset_days: number;
  time_of_day: string | null;
  window_start: string | null;
  window_end: string | null;
  recurrence: string;
  recurrence_end_offset_days: number | null;
  surveys?: { title: string };
}

export default function ProtocolBuilder() {
  const { id } = useParams();
  const router = useRouter();
  const { setActiveStudy } = useStudy();
  
  const [protocolName, setProtocolName] = useState('');
  const [rules, setRules] = useState<Rule[]>([]);
  const [surveys, setSurveys] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formPhase, setFormPhase] = useState<'pre_intervention' | 'post_intervention'>('post_intervention');
  const [formSurveyId, setFormSurveyId] = useState('');
  const [formOffsetDays, setFormOffsetDays] = useState(0);
  const [formUseWindow, setFormUseWindow] = useState(false);
  const [formTime, setFormTime] = useState('10:00');
  const [formWindowStart, setFormWindowStart] = useState('06:00');
  const [formWindowEnd, setFormWindowEnd] = useState('18:00');
  const [formRecurrence, setFormRecurrence] = useState('none');
  const [formRecurrenceEnd, setFormRecurrenceEnd] = useState(30);

  useEffect(() => {
    async function loadData() {
      if (!id) return;
      
      const { data: study } = await supabase.from('studies').select('*').eq('id', id).single();
      if (study) {
        setProtocolName(study.name);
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

  const handleDeleteRule = async (ruleId: string, surveyId: string) => {
    // Check if responses exist for this survey in this protocol
    const { count } = await supabase.from('responses').select('*', { count: 'exact', head: true }).eq('survey_id', surveyId);
    
    if (count && count > 0) {
      alert('Cannot delete this rule because participants have already submitted responses for this survey. Editing or deleting active protocol rules with existing data is restricted.');
      return;
    }

    if (!window.confirm('Are you sure you want to delete this rule?')) return;

    await supabase.from('study_protocols').delete().eq('id', ruleId);
    setRules(rules.filter(r => r.id !== ruleId));
  };

  const handleAddRule = async () => {
    if (!formSurveyId) return alert('Please select a survey');
    setSaving(true);

    const payload = {
      study_id: id,
      phase: formPhase,
      survey_id: formSurveyId,
      offset_days: formOffsetDays,
      time_of_day: formUseWindow ? null : parseTimeToDB(formTime),
      window_start: formUseWindow ? parseTimeToDB(formWindowStart) : null,
      window_end: formUseWindow ? parseTimeToDB(formWindowEnd) : null,
      recurrence: formRecurrence,
      recurrence_end_offset_days: formRecurrence !== 'none' ? formRecurrenceEnd : null
    };

    const { data, error } = await supabase.from('study_protocols').insert([payload]).select('*, surveys(title)').single();

    if (error) {
      alert('Error creating rule: ' + error.message);
    } else if (data) {
      setRules([...rules, data].sort((a, b) => a.offset_days - b.offset_days));
      setShowForm(false);
    }
    setSaving(false);
  };

  const handleDeleteProtocol = async () => {
    // Check if there are participants in this study
    const { count } = await supabase.from('participants').select('*', { count: 'exact', head: true }).eq('study_id', id);
    if (count && count > 0) {
      alert('Cannot delete this protocol because participants are already enrolled in it. You must remove them first.');
      return;
    }
    
    if (!window.confirm(`Are you sure you want to completely delete the protocol "${protocolName}"? This action cannot be undone.`)) return;

    // Studies cannot be deleted through the API (the database refuses); a
    // refused delete returns no rows rather than an error.
    const { data, error } = await supabase.from('studies').delete().eq('id', id).select('id');
    if (error) {
      alert('Error deleting protocol: ' + error.message);
    } else if (!data || data.length === 0) {
      alert('Protocols cannot be deleted from the dashboard, to protect study data. Contact the platform administrator.');
    } else {
      setActiveStudy(null);
      router.push('/protocols');
    }
  };

  const renderRuleCard = (rule: Rule) => (
    <div key={rule.id} className={styles.ruleCard}>
      <div className={styles.ruleHeader}>
        <h3 className={styles.ruleSurvey}>{rule.surveys?.title || 'Unknown Survey'}</h3>
        <button className={styles.iconBtn} onClick={() => handleDeleteRule(rule.id, rule.survey_id)} title="Delete Rule">
          <Trash2 size={16} />
        </button>
      </div>
      
      <div className={styles.ruleDetails}>
        <div className={styles.detailTag}>
          <Calendar size={14} />
          {rule.offset_days === 0 ? 'On Session Date' : rule.offset_days < 0 ? `${Math.abs(rule.offset_days)} days before session` : `${rule.offset_days} days after session`}
        </div>
        
        <div className={styles.detailTag}>
          <Clock size={14} />
          {rule.time_of_day ? `At ${formatTimeFromDB(rule.time_of_day)}` : `Random between ${formatTimeFromDB(rule.window_start)} - ${formatTimeFromDB(rule.window_end)}`}
        </div>
        
        {rule.recurrence !== 'none' && (
          <div className={styles.detailTag} style={{ background: 'rgba(14, 165, 233, 0.1)', color: 'rgb(14, 165, 233)' }}>
            Repeats {rule.recurrence} until {rule.recurrence_end_offset_days} days {rule.phase === 'post_intervention' ? 'after' : 'before/after'} session
          </div>
        )}
      </div>
    </div>
  );

  if (loading) return <div style={{ padding: '3rem', textAlign: 'center' }}>Loading Protocol Builder...</div>;

  return (
    <div className={`fade-in ${styles.container}`}>
      <header className={styles.header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link href="/protocols" className="btn" style={{ background: 'var(--surface-border)', opacity: 0.8 }}>
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className={styles.title}>{protocolName} Timeline</h1>
            <span style={{ opacity: 0.6 }}>Define the automated schedule for this protocol</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button className="btn" onClick={handleDeleteProtocol} style={{ color: '#ef4444', borderColor: '#fee2e2', background: '#fff' }}>
            <Trash2 size={18} /> Delete Protocol
          </button>
          <button className="btn btn-primary" onClick={() => setShowForm(!showForm)}>
            <Plus size={18} /> Add Rule
          </button>
        </div>
      </header>

      {showForm && (
        <div className={`${styles.formCard} glass fade-in`}>
          <h2>New Timeline Rule</h2>
          
          <div className={styles.grid2}>
            <div className={styles.formGroup}>
              <label>Survey</label>
              <select className={styles.input} value={formSurveyId} onChange={e => setFormSurveyId(e.target.value)}>
                <option value="">-- Select a survey --</option>
                {surveys.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
            </div>
            
            <div className={styles.formGroup}>
              <label>Phase</label>
              <select className={styles.input} value={formPhase} onChange={e => setFormPhase(e.target.value as any)}>
                <option value="pre_intervention">Pre-Intervention (Before Session)</option>
                <option value="post_intervention">Post-Intervention (After Session)</option>
              </select>
            </div>
            
            <div className={styles.formGroup}>
              <label>Offset (Days from Session)</label>
              <input type="number" className={styles.input} value={formOffsetDays} onChange={e => setFormOffsetDays(Number(e.target.value))} />
              <small style={{opacity: 0.6, marginTop: '4px'}}>Use negative for days BEFORE session, positive for AFTER.</small>
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--surface-border)', margin: '1.5rem 0', paddingTop: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0 }}>Timing</h3>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={formUseWindow} onChange={e => setFormUseWindow(e.target.checked)} />
                Use Random Time Window
              </label>
            </div>
            
            {formUseWindow ? (
              <div className={styles.grid2}>
                <div className={styles.formGroup}>
                  <label>Earliest Time</label>
                  <input type="time" className={styles.input} value={formWindowStart} onChange={e => setFormWindowStart(e.target.value)} />
                </div>
                <div className={styles.formGroup}>
                  <label>Latest Time</label>
                  <input type="time" className={styles.input} value={formWindowEnd} onChange={e => setFormWindowEnd(e.target.value)} />
                </div>
              </div>
            ) : (
              <div className={styles.formGroup} style={{ maxWidth: '300px' }}>
                <label>Specific Time of Day</label>
                <input type="time" className={styles.input} value={formTime} onChange={e => setFormTime(e.target.value)} />
              </div>
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--surface-border)', margin: '1.5rem 0', paddingTop: '1.5rem' }}>
            <h3 style={{ marginBottom: '1rem' }}>Recurrence</h3>
            <div className={styles.grid2}>
              <div className={styles.formGroup}>
                <label>Repeat Pattern</label>
                <select className={styles.input} value={formRecurrence} onChange={e => setFormRecurrence(e.target.value)}>
                  <option value="none">Does not repeat</option>
                  <option value="hourly">Hourly</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              
              {formRecurrence !== 'none' && (
                <div className={styles.formGroup}>
                  <label>End Recurrence At (Offset Days)</label>
                  <input type="number" className={styles.input} value={formRecurrenceEnd} onChange={e => setFormRecurrenceEnd(Number(e.target.value))} />
                  <small style={{opacity: 0.6, marginTop: '4px'}}>Stop repeating X days relative to the session date.</small>
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
            <button className="btn btn-primary" onClick={handleAddRule} disabled={saving}>
              {saving ? 'Saving...' : 'Save Rule'}
            </button>
            <button className="btn" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </div>
      )}

      <div className={styles.timelineContainer}>
        <div className={styles.phaseSection}>
          <h2 className={styles.phaseTitle}>Pre-Intervention</h2>
          <div className={styles.rulesList}>
            {rules.filter(r => r.phase === 'pre_intervention').length === 0 ? (
              <div className={styles.emptyState}>No pre-intervention rules defined.</div>
            ) : (
              rules.filter(r => r.phase === 'pre_intervention').map(renderRuleCard)
            )}
          </div>
        </div>

        <div className={styles.sessionDivider}>
          <span>SESSION DATE</span>
        </div>

        <div className={styles.phaseSection}>
          <h2 className={styles.phaseTitle}>Post-Intervention</h2>
          <div className={styles.rulesList}>
            {rules.filter(r => r.phase === 'post_intervention').length === 0 ? (
              <div className={styles.emptyState}>No post-intervention rules defined.</div>
            ) : (
              rules.filter(r => r.phase === 'post_intervention').map(renderRuleCard)
            )}
          </div>
        </div>
      </div>

      {typeof id === 'string' && <StudyTexts studyId={id} />}
      {typeof id === 'string' && <StudyTeam studyId={id} />}
      {typeof id === 'string' && <StudyStatus studyId={id} />}
    </div>
  );
}
