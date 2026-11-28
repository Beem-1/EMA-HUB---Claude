'use client';

import { useCallback, useEffect, useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { supabase } from '@/utils/supabase';

interface Member {
  user_id: string;
  email: string;
  role: 'owner' | 'collaborator';
  added_at: string;
}

// The study's team. Owners add people by email (they need a dashboard
// account first), change roles and remove members; collaborators see the
// list. The database enforces all of this and keeps at least one owner.
export default function StudyTeam({ studyId }: { studyId: string }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'owner' | 'collaborator'>('collaborator');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const load = useCallback(async () => {
    const [{ data: userData }, { data, error }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.rpc('study_team', { p_study_id: studyId }),
    ]);
    setMe(userData.user?.id ?? null);
    if (error) setMessage({ text: error.message, error: true });
    else setMembers((data as Member[]) ?? []);
  }, [studyId]);

  useEffect(() => {
    load();
  }, [load]);

  const isOwner = members.some((m) => m.user_id === me && m.role === 'owner');

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc('add_study_member', { p_study_id: studyId, p_email: email, p_role: role });
    if (error) setMessage({ text: error.message, error: true });
    else {
      setMessage({ text: `${email.trim()} added as ${role}.`, error: false });
      setEmail('');
      await load();
    }
    setBusy(false);
  };

  const changeRole = async (m: Member, next: Member['role']) => {
    setMessage(null);
    const { data, error } = await supabase
      .from('study_researchers')
      .update({ role: next })
      .eq('study_id', studyId)
      .eq('user_id', m.user_id)
      .select('user_id');
    if (error) setMessage({ text: error.message, error: true });
    else if (!data || data.length === 0) setMessage({ text: 'Only owners can change roles.', error: true });
    await load();
  };

  const remove = async (m: Member) => {
    const self = m.user_id === me;
    if (!window.confirm(self ? 'Remove yourself from this study? You will lose access to it.' : `Remove ${m.email} from this study?`)) return;
    setMessage(null);
    const { data, error } = await supabase
      .from('study_researchers')
      .delete()
      .eq('study_id', studyId)
      .eq('user_id', m.user_id)
      .select('user_id');
    if (error) setMessage({ text: error.message, error: true });
    else if (!data || data.length === 0) setMessage({ text: 'Only owners can remove members.', error: true });
    await load();
  };

  const cell: React.CSSProperties = { padding: '0.6rem 0.75rem', borderBottom: '1px solid var(--surface-border)', textAlign: 'left' };

  return (
    <section className="glass" style={{ marginTop: '2rem', padding: '1.5rem', borderRadius: 'var(--radius-lg)' }}>
      <h2 style={{ marginTop: 0 }}>Research team</h2>
      <p style={{ opacity: 0.7, marginTop: 0, fontSize: '0.9rem' }}>
        Only the people listed here can see this study&apos;s participants and answers. Owners can manage the team;
        collaborators can do everything else.
      </p>

      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.95rem' }}>
        <thead>
          <tr>
            <th style={cell}>Email</th>
            <th style={cell}>Role</th>
            <th style={cell}>Added</th>
            {isOwner && <th style={cell} />}
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.user_id}>
              <td style={cell}>
                {m.email}
                {m.user_id === me && <span style={{ opacity: 0.6 }}> (you)</span>}
              </td>
              <td style={cell}>
                {isOwner ? (
                  <select value={m.role} onChange={(e) => changeRole(m, e.target.value as Member['role'])}>
                    <option value="owner">Owner</option>
                    <option value="collaborator">Collaborator</option>
                  </select>
                ) : (
                  m.role === 'owner' ? 'Owner' : 'Collaborator'
                )}
              </td>
              <td style={cell}>{new Date(m.added_at).toLocaleDateString()}</td>
              {isOwner && (
                <td style={{ ...cell, textAlign: 'right' }}>
                  <button className="btn" onClick={() => remove(m)} title="Remove from team" style={{ color: '#ef4444' }}>
                    <Trash2 size={16} />
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {isOwner && (
        <form onSubmit={add} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '1rem', alignItems: 'center' }}>
          <input
            type="email"
            placeholder="colleague@university.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ flex: '1 1 240px', padding: '0.6rem 0.75rem', borderRadius: '8px', border: '1px solid var(--surface-border)', background: 'var(--background)', color: 'var(--foreground)' }}
          />
          <select value={role} onChange={(e) => setRole(e.target.value as Member['role'])} style={{ padding: '0.6rem' }}>
            <option value="collaborator">Collaborator</option>
            <option value="owner">Owner</option>
          </select>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            <UserPlus size={16} /> {busy ? 'Adding...' : 'Add to team'}
          </button>
        </form>
      )}
      {isOwner && (
        <p style={{ opacity: 0.6, fontSize: '0.8rem', marginBottom: 0 }}>
          The person needs a dashboard account first: they can create one from the sign-in page.
        </p>
      )}
      {message && (
        <p style={{ color: message.error ? '#ef4444' : 'var(--primary)', fontSize: '0.9rem', marginBottom: 0 }}>{message.text}</p>
      )}
    </section>
  );
}
