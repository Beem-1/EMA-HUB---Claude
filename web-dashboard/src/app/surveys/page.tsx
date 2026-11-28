'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PlusCircle, Calendar } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';
import styles from './page.module.css';

export default function SurveysPage() {
  const { activeStudy } = useStudy();
  const [surveys, setSurveys] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchSurveys() {
      if (!activeStudy) return;
      setLoading(true);
      const { data, error } = await supabase
        .from('surveys')
        .select(`
          *,
          questions:questions(count)
        `)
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
        <h1 className={styles.title}>Surveys</h1>
        <Link href="/surveys/create" className="btn btn-primary">
          <PlusCircle size={18} />
          Create Survey
        </Link>
      </header>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem', opacity: 0.5 }}>Loading surveys...</div>
      ) : surveys.length === 0 ? (
        <div className="glass" style={{ textAlign: 'center', padding: '4rem 2rem', borderRadius: 'var(--radius-lg)' }}>
          <h3 style={{ marginBottom: '1rem' }}>No Surveys Found</h3>
          <p style={{ opacity: 0.7, marginBottom: '2rem' }}>You haven't created any surveys yet. Start building one to collect data.</p>
          <Link href="/surveys/create" className="btn btn-primary">
            Create First Survey
          </Link>
        </div>
      ) : (
        <div className={styles.grid}>
          {surveys.map((survey) => (
            <Link href={`/surveys/${survey.id}`} key={survey.id} style={{ textDecoration: 'none' }}>
              <div className={`${styles.card} glass`}>
                <div className={styles.cardHeader}>
                  <h3 className={styles.cardTitle}>{survey.title}</h3>
                  <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
                    <span title="English Available" style={{ fontSize: '1.2rem' }}>🇬🇧</span>
                    {survey.translations?.fi?.title && (
                      <span title="Finnish Available" style={{ fontSize: '1.2rem' }}>🇫🇮</span>
                    )}
                    <span className={`${styles.badge} ${survey.is_active ? styles.badgeActive : styles.badgeDraft}`} style={{ marginLeft: '0.5rem' }}>
                      {survey.is_active ? 'Active' : 'Draft'}
                    </span>
                  </div>
                </div>
                
                <p className={styles.cardDesc}>
                  {survey.description || 'No description provided.'}
                </p>
                
                <div className={styles.cardFooter}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                    <Calendar size={14} />
                    {new Date(survey.created_at).toLocaleDateString()}
                  </span>
                  <span>{survey.questions[0]?.count || 0} Questions</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
