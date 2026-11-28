'use client';

import { useEffect, useState } from 'react';
import styles from './page.module.css';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';

export default function Home() {
  const { activeStudy } = useStudy();
  const [counts, setCounts] = useState({
    participants: 0,
    surveys: 0,
    responses: 0
  });

  useEffect(() => {
    async function fetchStats() {
      if (!activeStudy) return;
      
      const { count: pCount } = await supabase.from('participants').select('*', { count: 'exact', head: true }).eq('study_id', activeStudy.id);
      const { data: surveysData, count: sCount } = await supabase.from('surveys').select('id', { count: 'exact' }).eq('is_active', true).eq('study_id', activeStudy.id);
      
      const surveyIds = surveysData?.map(s => s.id) || [];
      
      const { count: rCount } = await supabase.from('responses').select('*', { count: 'exact', head: true }).in('survey_id', surveyIds.length > 0 ? surveyIds : ['00000000-0000-0000-0000-000000000000']);
      
      setCounts({
        participants: pCount || 0,
        surveys: sCount || 0,
        responses: rCount || 0
      });
    }
    fetchStats();
  }, [activeStudy]);

  return (
    <div className="fade-in">
      <h1 style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '2rem' }}>Overview</h1>
      
      <div className={styles.grid}>
        <div className={`${styles.statsCard} glass`}>
          <h3>Active Participants</h3>
          <div className={styles.statsValue}>{counts.participants}</div>
          <p>Total enrolled in the study</p>
        </div>
        
        <div className={`${styles.statsCard} glass`}>
          <h3>Active Surveys</h3>
          <div className={styles.statsValue}>{counts.surveys}</div>
          <p>Currently running</p>
        </div>
        
        <div className={`${styles.statsCard} glass`}>
          <h3>Data Points Collected</h3>
          <div className={styles.statsValue}>{counts.responses}</div>
          <p>Across all surveys</p>
        </div>
      </div>
      
      <div className="glass" style={{ marginTop: '2rem', padding: '2rem', borderRadius: 'var(--radius-lg)' }}>
        <h2 style={{ marginBottom: '1rem' }}>Welcome to the EMA Researcher Hub</h2>
        <p style={{ opacity: 0.8, lineHeight: 1.6 }}>
          Get started by configuring your study parameters. Begin by creating your Surveys with
          the Survey Builder tool or via JSON import. Once established, generate access codes 
          for your participants so they can begin logging their entries.
        </p>
      </div>
    </div>
  );
}
