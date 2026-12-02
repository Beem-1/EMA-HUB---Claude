'use client';

import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';

interface Entry {
  id: string;
  actor_email: string | null;
  action: string;
  detail: string | null;
  created_at: string;
}

export default function ActivityPage() {
  const { activeStudy } = useStudy();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      if (!activeStudy) {
        setEntries([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      const { data } = await supabase
        .from('audit_log')
        .select('*')
        .eq('study_id', activeStudy.id)
        .order('created_at', { ascending: false })
        .limit(200);
      setEntries((data as Entry[]) || []);
      setLoading(false);
    }
    load();
  }, [activeStudy]);

  return (
    <div className="fade-in">
      <header style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ margin: 0, fontSize: '1.85rem' }}>Activity Log</h1>
        <p style={{ margin: '0.3rem 0 0', color: 'var(--foreground-muted)', fontSize: '0.95rem' }}>
          A tamper-resistant record of who changed what in {activeStudy?.name || 'your study'}. Useful for ethics
          committees and audits. Entries cannot be edited or deleted.
        </p>
      </header>

      {loading ? (
        <div className="bento-card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--foreground-muted)' }}>
          Loading activity...
        </div>
      ) : entries.length === 0 ? (
        <div className="bento-card" style={{ padding: '3rem 2rem', textAlign: 'center' }}>
          <History size={26} aria-hidden="true" style={{ color: 'var(--foreground-muted)' }} />
          <h3 style={{ margin: '0.6rem 0 0.3rem' }}>No activity yet</h3>
          <p style={{ margin: 0, color: 'var(--foreground-muted)' }}>
            Publishing surveys, changing schedules, sending reminders and exporting data will appear here.
          </p>
        </div>
      ) : (
        <div className="bento-card" style={{ padding: 0, overflow: 'hidden' }}>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {entries.map((e) => (
              <li
                key={e.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(130px, 170px) 1fr',
                  gap: '0.75rem',
                  padding: '0.8rem 1.1rem',
                  borderBottom: '1px solid var(--border-subtle)',
                  fontSize: '0.88rem',
                }}
              >
                <time dateTime={e.created_at} style={{ color: 'var(--foreground-muted)' }} className="tabular-nums">
                  {new Date(e.created_at).toLocaleString()}
                </time>
                <div>
                  <strong>{e.action}</strong>
                  {e.detail && <span style={{ color: 'var(--foreground-muted)' }}> — {e.detail}</span>}
                  <div style={{ fontSize: 'max(0.75rem, 12px)', color: 'var(--foreground-muted)' }}>
                    {e.actor_email || 'Unknown user'}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
