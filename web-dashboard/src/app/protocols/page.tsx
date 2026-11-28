'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PlusCircle, Calendar } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';
import styles from './page.module.css';

export default function ProtocolsPage() {
  const router = useRouter();
  const { setActiveStudy, retry } = useStudy();
  const [studies, setStudies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchStudies() {
      const { data, error } = await supabase
        .from('studies')
        .select('*')
        .order('created_at', { ascending: false });
        
      if (error) console.error('Error fetching studies:', error);
      else setStudies(data || []);
      setLoading(false);
    }
    fetchStudies();
  }, []);

  const handleCreateStudy = async () => {
    const name = window.prompt("Enter protocol name (e.g., 'Depression Intervention'):");
    if (!name) return;
    
    const clinicCode = window.prompt("Enter the clinic code participants type to join (e.g., 'CLINIC-A-2027'; at least 5 letters, digits or hyphens):");
    if (!clinicCode) return;
    
    // Through a function: it checks the code, and makes you the owner.
    const { data, error } = await supabase.rpc('create_study', { p_name: name, p_clinic_code: clinicCode });
    const created = Array.isArray(data) ? data[0] : null;
      
    if (error) {
      alert("Failed to create study: " + error.message);
    } else if (created) {
      setStudies([created, ...studies]);
      retry();
    }
  };

  return (
    <div className="fade-in">
      <header className={styles.header}>
        <h1 className={styles.title}>Protocols</h1>
        <button onClick={handleCreateStudy} className="btn btn-primary">
          <PlusCircle size={18} />
          Create Protocol
        </button>
      </header>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem', opacity: 0.5 }}>Loading protocols...</div>
      ) : studies.length === 0 ? (
        <div className="glass" style={{ textAlign: 'center', padding: '4rem 2rem', borderRadius: 'var(--radius-lg)' }}>
          <h3 style={{ marginBottom: '1rem' }}>No Protocols Found</h3>
          <p style={{ opacity: 0.7, marginBottom: '2rem' }}>You haven't created any protocols yet.</p>
          <button onClick={handleCreateStudy} className="btn btn-primary">
            Create First Protocol
          </button>
        </div>
      ) : (
        <div className={styles.grid}>
          {studies.map((study) => (
            <div 
              key={study.id} 
              className={`${styles.card} glass`}
              onClick={() => {
                setActiveStudy(study);
                router.push(`/protocols/${study.id}`);
              }}
            >
              <div className={styles.cardHeader}>
                <h3 className={styles.cardTitle}>{study.name}</h3>
              </div>
              
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.85rem', opacity: 0.7, marginBottom: '0.25rem' }}>Clinic Code:</div>
                <span className={styles.badge}>
                  {study.clinic_code}
                </span>
              </div>
              
              <div className={styles.cardFooter}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  <Calendar size={14} />
                  Created {new Date(study.created_at).toLocaleDateString()}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
