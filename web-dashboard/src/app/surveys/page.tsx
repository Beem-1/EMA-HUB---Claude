'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, Calendar, Clock, Zap, Search } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { formatDate } from '@/utils/format';
import { useStudy } from '@/components/StudyContext/StudyContext';
import { SegmentedControl } from '@/components/UI/SegmentedControl';
import { SkeletonBlock } from '@/components/UI/Skeleton';
import { Tooltip } from '@/components/UI/Tooltip';
import type { SurveyRow } from '@/types/ema';
import styles from './page.module.css';

interface SurveyListItem extends SurveyRow {
  responses?: { count?: number }[];
}

export default function SurveysPage() {
  const { activeStudy } = useStudy();
  const [surveys, setSurveys] = useState<SurveyListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [query, setQuery] = useState('');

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

  const activeCount = useMemo(() => surveys.filter((s) => s.is_active).length, [surveys]);
  const archivedCount = useMemo(() => surveys.filter((s) => !s.is_active).length, [surveys]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return surveys.filter((s) => {
      if (statusFilter === 'active' && !s.is_active) return false;
      if (statusFilter === 'archived' && s.is_active) return false;
      if (q) {
        return (
          s.title.toLowerCase().includes(q) ||
          (s.description || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [surveys, statusFilter, query]);

  return (
    <div className="fade-in">
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Survey Instruments</h1>
          <p className="prose" style={{ margin: 'var(--space-1) 0 0', color: 'var(--foreground-muted)', fontSize: 'var(--text-md)' }}>
            Validated questionnaires, momentary check-ins, and event-triggered assessments for {activeStudy?.name || 'your study'}.
          </p>
        </div>
        <Link href="/surveys/create" className="btn btn-primary">
          <Plus size={17} />
          <span>Create Survey</span>
        </Link>
      </header>

      {!loading && surveys.length > 0 && (
        <div className={styles.toolbar}>
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '340px' }}>
            <Search
              size={15}
              aria-hidden="true"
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
              placeholder="Search surveys..."
              aria-label="Search surveys"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="ema-input"
              style={{ paddingLeft: 'var(--space-10)', borderRadius: 'var(--radius-full)', background: 'var(--surface)' }}
            />
          </div>

          <SegmentedControl
            ariaLabel="Filter surveys by status"
            variant="pill"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: 'All', count: surveys.length },
              { value: 'active', label: 'Active', count: activeCount },
              { value: 'archived', label: 'Archived', count: archivedCount },
            ]}
          />
        </div>
      )}

      {loading ? (
        <div className={styles.grid} aria-busy="true" aria-label="Loading surveys">
          {[1, 2, 3].map((n) => (
            <div key={n} className={`${styles.card} bento-card`} style={{ minHeight: '210px', cursor: 'default' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--space-3)' }}>
                <SkeletonBlock width="65%" height="22px" />
                <SkeletonBlock width="64px" height="22px" borderRadius="var(--radius-full)" />
              </div>
              <SkeletonBlock width="100%" height="36px" />
              <SkeletonBlock width="55%" height="16px" />
              <div style={{ marginTop: 'auto', paddingTop: 'var(--space-4)', borderTop: '1px solid var(--surface-border)', display: 'flex', justifyContent: 'space-between' }}>
                <SkeletonBlock width="90px" height="14px" />
                <SkeletonBlock width="80px" height="14px" />
              </div>
            </div>
          ))}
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
      ) : filtered.length === 0 ? (
        <div className="bento-card" style={{ textAlign: 'center', padding: '3rem var(--space-6)', color: 'var(--foreground-muted)' }}>
          No surveys match your current filter.
        </div>
      ) : (
        <div className={styles.grid}>
          {filtered.map((survey) => {
            const respCount = survey.responses?.[0]?.count ?? 0;
            return (
              <Link href={`/surveys/${survey.id}`} key={survey.id} style={{ textDecoration: 'none' }}>
                <div className={`${styles.card} bento-card`}>
                  <div className={styles.cardHeader}>
                    <h3 className={styles.cardTitle}>{survey.title}</h3>
                    <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexShrink: 0 }}>
                      <Tooltip label={survey.translations?.fi?.title ? 'English and Finnish' : 'English only'}>
                        <span className={styles.languages}>
                          {survey.translations?.fi?.title ? 'EN, FI' : 'EN'}
                        </span>
                      </Tooltip>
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

                  <p className={styles.cardMeta}>
                    <span className={styles.metaItem}>
                      {survey.trigger_type === 'event' ? <Zap size={14} /> : <Clock size={14} />}
                      {survey.trigger_type === 'event' ? 'Triggered by an event' : 'Sent on a schedule'}
                    </span>
                    {respCount > 0 && (
                      <Tooltip label="This survey has collected data. Editing it publishes a new version so existing data stays intact.">
                        <span className={`${styles.metaItem} tabular-nums`}>
                          {respCount} {respCount === 1 ? 'response' : 'responses'} · versioned
                        </span>
                      </Tooltip>
                    )}
                  </p>

                  <div className={styles.cardFooter}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }} className="tabular-nums">
                      <Calendar size={14} />
                      {formatDate(survey.created_at)}
                    </span>
                    <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--foreground)' }}>
                      {survey.questions?.[0]?.count || 0} Questions
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
