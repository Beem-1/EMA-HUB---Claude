'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { useStudy } from '@/components/StudyContext/StudyContext';
import { buildStudyExport, downloadCsv } from '@/utils/exportStudy';

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'study';
}

export default function ExportPage() {
  const { activeStudy } = useStudy();
  const [includeTest, setIncludeTest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const run = async () => {
    if (!activeStudy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await buildStudyExport(activeStudy.id, includeTest);
      const stamp = new Date().toISOString().slice(0, 10);
      const base = `${slug(activeStudy.name)}-${stamp}`;
      downloadCsv(`${base}-answers.csv`, result.answers);
      downloadCsv(`${base}-codebook.csv`, result.codebook);
      setMessage({ text: `Downloaded ${result.answerCount} answers from ${result.participantCount} participants, and the codebook.`, error: false });
    } catch (e) {
      setMessage({ text: `Export failed: ${e instanceof Error ? e.message : String(e)}`, error: true });
    }
    setBusy(false);
  };

  return (
    <div className="fade-in">
      <header style={{ marginBottom: '2rem' }}>
        <h1 style={{ margin: 0 }}>Export data</h1>
        <span style={{ opacity: 0.6 }}>{activeStudy ? activeStudy.name : 'Select a study first'}</span>
      </header>

      <section className="glass" style={{ padding: '1.5rem', borderRadius: 'var(--radius-lg)', maxWidth: 760 }}>
        <p style={{ marginTop: 0 }}>Two CSV files (UTF-8, open directly in Excel, R or SPSS):</p>
        <ul style={{ lineHeight: 1.6 }}>
          <li>
            <strong>answers</strong>: one row per answer. Participants are identified by their anonymous code.{' '}
            <code>answer_number</code> is the slider value, or for a choice question the option&apos;s position (0 = first
            option) as listed in the codebook. <code>day_relative_to_session</code> counts from the session date (actual if
            recorded, otherwise estimated).
          </li>
          <li>
            <strong>codebook</strong>: every question with its English and Finnish wording and what each{' '}
            <code>answer_number</code> means.
          </li>
        </ul>
        <p style={{ opacity: 0.7, fontSize: '0.9rem' }}>
          Scoring an instrument (reverse items, sums, subscales) is left to your analysis: option positions start at 0,
          which may differ from an instrument&apos;s published scoring.
        </p>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '1rem 0' }}>
          <input type="checkbox" checked={includeTest} onChange={(e) => setIncludeTest(e.target.checked)} />
          Include test participants
        </label>
        <button className="btn btn-primary" onClick={run} disabled={busy || !activeStudy}>
          <Download size={18} /> {busy ? 'Preparing...' : 'Download CSV files'}
        </button>
        {message && <p style={{ color: message.error ? '#ef4444' : 'var(--primary)', marginBottom: 0 }}>{message.text}</p>}
      </section>
    </div>
  );
}
