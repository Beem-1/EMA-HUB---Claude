'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Calendar, Clock, Zap } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';
import type { SurveyRow } from '@/types/ema';
import styles from './page.module.css';

interface SurveyListItem extends SurveyRow {
  responses?: { count?: number }[];
}

export default function SurveysPage() {
  const { activeStudy } = useStudy();
  const [surveys, setSurveys] = useState<SurveyListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchSurveys() {
      if (!activeStudy) {
        setSurveys([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      const { data, error } = await supabase
        .from('surveys')
        .select(
          `
          *,
          questions:questions(count),
          responses:responses(count)
        `
        )
        .eq('study_id', activeStudy.id)
        .order('created_at', { ascending: false });

      if (error) console.error('Error fetching surveys:', error);
      else setSurveys(data || []);
      setLoading(false);
    }
    fetchSurveys();
  }, [activeStudy]);

  return (
    <div className="fade-in">
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Survey Instruments</h1>
          <p style={{ margin: 'var(--space-1) 0 0', color: 'var(--foreground-muted)', fontSize: 'var(--text-md)' }}>
            Validated questionnaires, momentary check-ins, and event-triggered assessments for {activeStudy?.name || 'your study'}.
          </p>
        </div>
        <Link href="/surveys/create" className="btn btn-primary">
          <Plus size={17} />
          <span>Create Survey</span>
        </Link>
      </header>

      {loading ? (
        <div className="bento-card" style={{ textAlign: 'center', padding: 'var(--space-12)', color: 'var(--foreground-muted)' }}>
          Loading surveys...
        </div>
      ) : surveys.length === 0 ? (
        <div className="bento-card" style={{ textAlign: 'center', padding: '4rem var(--space-8)' }}>
          <h3 style={{ marginTop: 0, marginBottom: 'var(--space-2)' }}>No Surveys Configured</h3>
          <p style={{ color: 'var(--foreground-muted)', marginBottom: 'var(--space-7)' }}>
            Build a slider, multiple-choice, or open-text instrument or import one from JSON.
          </p>
          <Link href="/surveys/create" className="btn btn-primary">
            Create First Survey
          </Link>
        </div>
      ) : (
        <div className={styles.grid}>
          {surveys.map((survey) => (
            <Link href={`/surveys/${survey.id}`} key={survey.id} style={{ textDecoration: 'none' }}>
              <div className={`${styles.card} bento-card`}>
                <div className={styles.cardHeader}>
                  <h3 className={styles.cardTitle}>{survey.title}</h3>
                  <div style={{ display: 'flex', gap: 'var(--space-1)', alignItems: 'center', flexShrink: 0 }}>
                    <span className="locale-pill" title="English available">EN</span>
                    {survey.translations?.fi?.title && (
                      <span className="locale-pill" title="Finnish translation available">FI</span>
                    )}
                    <span
                      className={`${styles.badge} ${
                        survey.is_active ? styles.badgeActive : styles.badgeDraft
                      }`}
                    >
                      {survey.is_active ? 'Active' : 'Archived'}
                    </span>
                  </div>
                </div>

                <p className={styles.cardDesc}>{survey.description || 'No description provided.'}</p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', alignItems: 'center' }}>
                  {(survey.responses?.[0]?.count || 0) > 0 && (
                    <span
                      className="code-chip"
                      style={{ fontSize: 'var(--text-xs)' }}
                      title="This survey has collected data. Editing it publishes a new version so existing data stays intact."
                    >
                      {survey.responses?.[0]?.count ?? 0} responses · versioned edits
                    </span>
                  )}
                  <span className="code-chip" style={{ fontSize: 'var(--text-xs)' }}>
                    {survey.trigger_type === 'event' ? <Zap size={12} /> : <Clock size={12} />}
                    {survey.trigger_type === 'event' ? 'Event-Triggered' : 'Scheduled'}
                  </span>
                </div>

                <div className={styles.cardFooter}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                    <Calendar size={14} />
                    {new Date(survey.created_at).toLocaleDateString()}
                  </span>
                  <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--foreground)' }}>
                    {survey.questions?.[0]?.count || 0} Questions
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
