'use client';

import { useEffect, useState } from 'react';
import { UserPlus, RefreshCw, Trash2 } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';
import styles from './page.module.css';

export default function ParticipantsPage() {
  const { activeStudy } = useStudy();
  const [participants, setParticipants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const fetchParticipants = async () => {
    if (!activeStudy) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('participants')
      .select('*')
      .eq('study_id', activeStudy.id)
      .order('created_at', { ascending: false });
      
    if (error) console.error('Error fetching participants:', error);
    else setParticipants(data || []);
    setLoading(false);
  };

  useEffect(() => {
    fetchParticipants();
  }, [activeStudy]);

  const generateAccessCode = async () => {
    if (!activeStudy) return alert('Select a study first');
    setGenerating(true);
    const code = Math.random().toString(36).substring(2, 8).toUpperCase();
    const { error } = await supabase.from('participants').insert([{ access_code: code, study_id: activeStudy.id }]);
    if (error) {
      alert('Failed to generate access code.');
    } else {
      await fetchParticipants();
    }
    setGenerating(false);
  };

  const toggleSelection = (id: string) => {
    const newSelection = new Set(selectedIds);
    if (newSelection.has(id)) newSelection.delete(id);
    else newSelection.add(id);
    setSelectedIds(newSelection);
  };

  const toggleAll = () => {
    if (selectedIds.size === participants.length) {
      setSelectedIds(newSelection => new Set());
    } else {
      setSelectedIds(new Set(participants.map(p => p.id)));
    }
  };

  const deleteSelected = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Are you sure you want to delete ${selectedIds.size} participant(s)? Only test participants and participants without answers can be deleted; the rest are kept.`)) {
      return;
    }

    // The database only deletes test participants and participants without
    // answers; the others are silently left out of the result.
    const { data, error } = await supabase
      .from('participants')
      .delete()
      .in('id', Array.from(selectedIds))
      .select('id');

    if (error) {
      alert('Error deleting participants.');
    } else {
      const kept = selectedIds.size - (data?.length ?? 0);
      if (kept > 0) {
        alert(`${data?.length ?? 0} deleted. ${kept} kept because they have answers and are not marked as test participants.`);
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
      alert('Error updating test status.');
    } else {
      fetchParticipants();
    }
  };

  // GDPR erasure on request: the participant's row, answers, schedules and
  // chat. Only the study's owners; the database checks the typed code.
  const eraseParticipant = async (p: { id: string; access_code: string }) => {
    const typed = window.prompt(
      `Erase ALL data of participant ${p.access_code}: answers, schedules and messages. This cannot be undone.\n\nType the participant code to confirm:`
    );
    if (typed === null) return;
    const reason = window.prompt('Reason, for the erasure log (optional, do not include personal details):') ?? '';
    const { data, error } = await supabase.rpc('erase_participant', {
      p_participant_id: p.id,
      p_access_code: typed,
      p_reason: reason,
    });
    if (error) {
      alert(error.message);
    } else {
      alert(`Erased: the participant and ${data} answers.`);
      fetchParticipants();
    }
  };

  return (
    <div className="fade-in">
      <header className={styles.header}>
        <h1 className={styles.title}>Participants</h1>
        <div style={{ display: 'flex', gap: '1rem' }}>
          {selectedIds.size > 0 && (
            <button 
              className="btn" 
              style={{ background: '#ef4444', color: 'white' }}
              onClick={deleteSelected}
            >
              <Trash2 size={18} />
              Delete Selected ({selectedIds.size})
            </button>
          )}
          <button 
            className="btn btn-primary" 
            onClick={generateAccessCode}
            disabled={generating}
          >
            {generating ? <RefreshCw size={18} className="spin" /> : <UserPlus size={18} />}
            Generate Access Code
          </button>
        </div>
      </header>

      <div className={`${styles.tableContainer} glass`}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th style={{ width: '40px' }}>
                <input 
                  type="checkbox" 
                  checked={participants.length > 0 && selectedIds.size === participants.length}
                  onChange={toggleAll}
                  style={{ cursor: 'pointer' }}
                />
              </th>
              <th>ID</th>
              <th>Access Code</th>
              <th>Status</th>
              <th>Test Participant</th>
              <th>Created At</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{ textAlign: 'center' }}>Loading...</td></tr>
            ) : participants.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center' }}>No participants found.</td></tr>
            ) : (
              participants.map((p) => (
                <tr key={p.id} style={{ background: p.is_test ? 'rgba(234, 179, 8, 0.05)' : 'transparent' }}>
                  <td>
                    <input 
                      type="checkbox" 
                      checked={selectedIds.has(p.id)}
                      onChange={() => toggleSelection(p.id)}
                      style={{ cursor: 'pointer' }}
                    />
                  </td>
                  <td style={{ opacity: 0.5 }}>{p.id.substring(0, 8)}...</td>
                  <td><span className={styles.codeContainer}>{p.access_code}</span></td>
                  <td>
                    <span className={`${styles.badge} ${p.status === 'active' ? styles.badgeActive : styles.badgeInactive}`}>
                      {p.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <input 
                        type="checkbox" 
                        checked={p.is_test || false}
                        onChange={() => toggleTestStatus(p.id, p.is_test || false)}
                        style={{ cursor: 'pointer' }}
                      />
                      {p.is_test && <span style={{ fontSize: '0.8rem', color: '#eab308', fontWeight: 600 }}>Test Account</span>}
                    </div>
                  </td>
                  <td>{new Date(p.created_at).toLocaleDateString()}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      className="btn"
                      style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem', background: 'var(--surface)', color: '#ef4444' }}
                      onClick={() => eraseParticipant(p)}
                      title="Erase this participant's data on request (GDPR). Owners only."
                    >
                      <Trash2 size={14} /> Erase data
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
