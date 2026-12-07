'use client';

import { useState } from 'react';
import { SegmentedControl } from '@/components/UI/SegmentedControl';
import { formatDateTime } from '@/utils/format';
import type { ParticipationRow } from '@/utils/participation';
import styles from './ParticipationSummary.module.css';

import { tx } from '@/utils/i18n';
interface ParticipationSummaryProps {
  rows: ParticipationRow[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

/** One line per participant: has this person answered this survey? */
export function ParticipationSummary({ rows, selectedId, onSelect }: ParticipationSummaryProps) {
  const [filter, setFilter] = useState<'all' | 'waiting'>('all');
  const unanswered = rows.filter((r) => r.answered === 0);
  const visible = filter === 'waiting' ? unanswered : rows;

  return (
    <section className={`bento-card ${styles.card}`} aria-label={tx("Sent")}>
      <div className={styles.header}>
        <div>
          <h2>{tx("Sent")}</h2>
          <p>
            {tx("{answered} of {total} participants have answered. Choose a participant to see only their answers.", { answered: rows.length - unanswered.length, total: rows.length })}
          </p>
        </div>
        <SegmentedControl
          ariaLabel={tx("Filter participants")}
          variant="pill"
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: tx("All"), count: rows.length },
            { value: 'waiting', label: tx("Not answered yet"), count: unanswered.length },
          ]}
        />
      </div>

      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{tx("Participant")}</th>
              <th>{tx("Answered")}</th>
              <th>{tx("Missed")}</th>
              <th>{tx("Waiting for answer")}</th>
              <th>{tx("Coming up")}</th>
              <th>{tx("Last answer")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const selected = row.id === selectedId;
              return (
                <tr key={row.id} className={selected ? styles.selected : undefined}>
                  <td>
                    <button
                      type="button"
                      className={styles.pick}
                      aria-pressed={selected}
                      onClick={() => onSelect(selected ? null : row.id)}
                    >
                      {row.code}
                    </button>
                  </td>
                  <td data-label={tx("Answered")} className={row.answered === 0 ? styles.muted : undefined}>{row.answered}</td>
                  <td data-label={tx("Missed")} className={row.missed > 0 ? styles.missed : styles.muted}>{row.missed}</td>
                  <td data-label={tx("Waiting")} className={styles.muted}>{row.open}</td>
                  <td data-label={tx("Coming up")} className={styles.muted}>{row.upcoming}</td>
                  <td data-label={tx("Last answer")} className={styles.muted}>{row.lastAnswerAt ? formatDateTime(row.lastAnswerAt) : '—'}</td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className={styles.empty}>
                  {rows.length === 0 ? tx("No participants have joined yet.") : tx("Everyone has answered at least once.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
