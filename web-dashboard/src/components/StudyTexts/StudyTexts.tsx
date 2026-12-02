'use client';

import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { supabase } from '@/utils/supabase';

const LANGS = [
  { code: 'fi', label: 'Suomi' },
  { code: 'en', label: 'English' },
] as const;

const FIELDS: { key: string; label: string; long?: boolean; rows?: number; hint?: string }[] = [
  { key: 'consent_title', label: 'Consent: title', long: true, rows: 2 },
  { key: 'consent_body', label: 'Consent: text', long: true, hint: 'Shown before the participant joins. They accept it to take part.' },
  { key: 'accept_button', label: 'Consent: accept button' },
  { key: 'cancel_button', label: 'Consent: cancel button' },
  { key: 'privacy_button', label: 'Consent: privacy notice link' },
  { key: 'privacy_title', label: 'Privacy notice: title' },
  { key: 'privacy_body', label: 'Privacy notice: text', long: true },
  { key: 'session_date_subtitle', label: 'Session date prompt', long: true, hint: 'Shown when participants pick the date of their session.' },
];

type Texts = Record<string, Record<string, string>>;

// What participants read in the app: consent, privacy notice and the
// session-date prompt, per language. Empty fields fall back to the texts
// built into the app. Only owners can save (the database enforces it).
export default function StudyTexts({ studyId }: { studyId: string }) {
  const [texts, setTexts] = useState<Texts>({});
  const [lang, setLang] = useState<'fi' | 'en'>('fi');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    supabase
      .from('studies')
      .select('participant_texts')
      .eq('id', studyId)
      .maybeSingle()
      .then(({ data }) => setTexts((data?.participant_texts as Texts) ?? {}));
  }, [studyId]);

  const set = (key: string, value: string) =>
    setTexts((prev) => ({ ...prev, [lang]: { ...(prev[lang] ?? {}), [key]: value } }));

  const save = async () => {
    setSaving(true);
    setMessage(null);
    // Drop empty fields so the app's built-in texts apply to them.
    const cleaned: Texts = {};
    for (const [l, fields] of Object.entries(texts)) {
      const kept = Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim() !== ''));
      if (Object.keys(kept).length > 0) cleaned[l] = kept;
    }
    const { data, error } = await supabase
      .from('studies')
      .update({ participant_texts: cleaned })
      .eq('id', studyId)
      .select('id');
    if (error) setMessage({ text: error.message, error: true });
    else if (!data || data.length === 0) setMessage({ text: 'Only the study\'s owners can change these texts.', error: true });
    else setMessage({ text: 'Saved. Participants see the new texts the next time they open these screens.', error: false });
    setSaving(false);
  };

  const input: React.CSSProperties = {
    width: '100%',
    padding: '0.6rem 0.75rem',
    borderRadius: '8px',
    border: '1px solid var(--surface-border)',
    background: 'var(--background)',
    color: 'var(--foreground)',
    fontFamily: 'inherit',
    fontSize: '0.95rem',
    boxSizing: 'border-box',
  };

  return (
    <section className="glass" style={{ marginTop: '2rem', padding: '1.5rem', borderRadius: 'var(--radius-lg)' }}>
      <h2 style={{ marginTop: 0 }}>Participant texts</h2>
      <p style={{ opacity: 0.7, marginTop: 0, fontSize: '0.9rem' }}>
        What participants read when they join: the consent text, the privacy notice and the session-date prompt.
        Leave a field empty to use the text built into the app.
      </p>

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
        {LANGS.map((l) => (
          <button
            key={l.code}
            className={`btn ${lang === l.code ? 'btn-primary' : ''}`}
            onClick={() => setLang(l.code)}
            type="button"
          >
            {l.label}
          </button>
        ))}
      </div>

      {FIELDS.map((f) => (
        <label key={f.key} style={{ display: 'block', marginBottom: '1rem' }}>
          <span style={{ display: 'block', fontWeight: 600, marginBottom: '0.35rem', fontSize: '0.9rem' }}>{f.label}</span>
          {f.long ? (
            <textarea
              rows={f.rows ?? (f.key.endsWith('_body') ? 10 : 3)}
              style={{ ...input, resize: 'vertical' }}
              value={texts[lang]?.[f.key] ?? ''}
              onChange={(e) => set(f.key, e.target.value)}
            />
          ) : (
            <input style={input} value={texts[lang]?.[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />
          )}
          {f.hint && <small style={{ opacity: 0.6 }}>{f.hint}</small>}
        </label>
      ))}

      <button className="btn btn-primary" onClick={save} disabled={saving}>
        <Save size={16} /> {saving ? 'Saving...' : 'Save texts'}
      </button>
      {message && (
        <p style={{ color: message.error ? '#ef4444' : 'var(--primary)', fontSize: '0.9rem', marginBottom: 0 }}>{message.text}</p>
      )}
    </section>
  );
}
