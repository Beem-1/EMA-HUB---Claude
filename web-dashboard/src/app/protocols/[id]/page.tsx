'use client';

import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';
import StudyTeam from '@/components/StudyTeam/StudyTeam';
import StudyStatus from '@/components/Studies/StudyStatus';
import StudyTexts from '@/components/StudyTexts/StudyTexts';
import StudyBrandingSafety from '@/components/StudyBrandingSafety/StudyBrandingSafety';
import { useFeedback } from '@/components/UI/FeedbackProvider';
import { SegmentedControl } from '@/components/UI/SegmentedControl';
import { StudyPath } from '@/components/Scheduling/StudyPath';
import { ScheduleSimulator } from '@/components/Scheduling/ScheduleSimulator';
import { StudyScheduleOverview } from '@/components/Scheduling/StudyScheduleOverview';
import { rulesForMode, type ScheduleRule } from '@/utils/scheduling';
import type { ScheduleMode, SurveyRow } from '@/types/ema';
import styles from './page.module.css';

import { tx } from '@/utils/i18n';
export default function ProtocolBuilder() {
  const { id } = useParams();
  const { setActiveStudy } = useStudy();
  const { toast } = useFeedback();

  const [protocolName, setProtocolName] = useState('');
  const [clinicCode, setClinicCode] = useState('');
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('enrollment');
  const [anchorLabel, setAnchorLabel] = useState('');
  const [rules, setRules] = useState<ScheduleRule[]>([]);
  const [surveys, setSurveys] = useState<SurveyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [sectionTab, setSectionTab] = useState<'timeline' | 'texts' | 'branding' | 'team' | 'status'>(
    initialTab === 'texts' || initialTab === 'team' || initialTab === 'timeline' || initialTab === 'branding' || initialTab === 'status'
      ? initialTab
      : 'timeline'
  );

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
        setActiveStudy(study);
      }

      const { data: surveysData } = await supabase
        .from('surveys')
        .select('*')
        .eq('study_id', id)
        .eq('is_active', true)
        .order('created_at');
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
        anchor_label: nextMode === 'anchor_event' ? nextAnchor.trim() || 'Event' : null,
      })
      .eq('id', id)
      .select('id');

    if (error) {
      toast(tx("Failed to update scheduling mode: {message}", { message: error.message }), 'error');
    } else if (!updated || updated.length === 0) {
      toast(tx("Permission denied: only study owners or PIs can change scheduling mode."), 'error');
    } else {
      setScheduleMode(nextMode);
      toast(tx("Updated study scheduling mode."), 'success');
    }
  };

  if (loading) {
    return (
      <div className="bento-card" style={{ padding: 'var(--space-12)', textAlign: 'center', color: 'var(--foreground-muted)' }}>
        {tx("Loading study configuration...")}
      </div>
    );
  }

  return (
    <div className={`fade-in ${styles.container}`}>
      <header className={styles.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-4)', flexWrap: 'wrap' }}>
          <Link href="/protocols" className="btn" aria-label={tx("Back to studies")}>
            <ArrowLeft size={17} />
          </Link>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
              <h1 className={styles.title}>{protocolName}</h1>
              {clinicCode && <span className="code-chip">{clinicCode}</span>}
            </div>
            <span style={{ color: 'var(--foreground-muted)', fontSize: 'var(--text-md)' }}>
              {tx("Schedule overview, consent texts, branding and your research team")}
            </span>
          </div>
        </div>
      </header>

      <div style={{ marginBottom: 'var(--space-5)' }}>
        <SegmentedControl
          ariaLabel={tx("Study configuration sections")}
          variant="pill"
          value={sectionTab}
          onChange={setSectionTab}
          options={[
            { value: 'timeline', label: tx("Schedule"), count: rulesForMode(rules, scheduleMode).length },
            { value: 'texts', label: tx("Consent & GDPR Texts") },
            { value: 'branding', label: tx("Branding & Safety") },
            { value: 'team', label: tx("Research Team") },
            { value: 'status', label: tx("Status & data deletion") },
          ]}
        />
      </div>

      {sectionTab === 'timeline' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
          <StudyPath
            studyId={String(id)}
            scheduleMode={scheduleMode}
            refreshKey={`${surveys.length}-${rules.length}`}
            stepsOnly={surveys.length === 0}
          />
          {surveys.length === 0 ? (
            <section className={`bento-card ${styles.start}`}>
              <h2>{tx("Your study is ready")}</h2>
              <p>{tx("Start by writing the first survey. After that you choose how it reaches people, then invite them.")}</p>
              <Link href="/surveys/create" className="btn btn-primary">
                <span>{tx("Create survey")}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </section>
          ) : (
            <>
          {/* The study-wide choice; the schedules themselves live on each survey. */}
          <section className="bento-card" style={{ padding: 'var(--space-6)' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 'var(--space-4)', alignItems: 'end' }}>
              <div className={styles.formGroup}>
                <label htmlFor="id-scheduling-mode">{tx("When do schedules start?")}</label>
                <select
                  id="id-scheduling-mode"
                  className="ema-select"
                  value={scheduleMode}
                  onChange={(e) => {
                    const next = e.target.value as 'enrollment' | 'anchor_event' | 'manual';
                    handleSaveScheduleMode(next, anchorLabel);
                  }}
                >
                  <option value="enrollment">{tx("When each participant joins (most studies)")}</option>
                  <option value="anchor_event">{tx("Around an event date, before and after")}</option>
                  <option value="manual">{tx("Never automatically: I send surveys by hand")}</option>
                </select>
              </div>

              {scheduleMode === 'anchor_event' && (
                <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'flex-end' }}>
                  <div className={styles.formGroup} style={{ flex: 1 }}>
                    <label htmlFor="id-anchor-event-name">{tx("Event name")}</label>
                    <input
                      id="id-anchor-event-name"
                      className="ema-input"
                      placeholder={tx("e.g. Exam Day, Workshop, Study Visit")}
                      value={anchorLabel}
                      onChange={(e) => setAnchorLabel(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => handleSaveScheduleMode('anchor_event', anchorLabel)}
                  >
                    {tx("Save Label")}
                  </button>
                </div>
              )}
            </div>
          </section>

          {rulesForMode(rules, scheduleMode).length > 0 && scheduleMode === 'enrollment' && <ScheduleSimulator rules={rules} />}
          <StudyScheduleOverview surveys={surveys} rules={rules} scheduleMode={scheduleMode} anchorLabel={anchorLabel} />
            </>
          )}
        </div>
      )}

      {sectionTab === 'texts' && typeof id === 'string' && <StudyTexts studyId={id} />}
      {sectionTab === 'branding' && typeof id === 'string' && <StudyBrandingSafety studyId={id} />}
      {sectionTab === 'team' && typeof id === 'string' && <StudyTeam studyId={id} />}
      {sectionTab === 'status' && typeof id === 'string' && <StudyStatus studyId={id} />}
    </div>
  );
}
