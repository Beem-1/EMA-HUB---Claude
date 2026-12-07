'use client';

import { useState } from 'react';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import { describePipedText, numericAnswer } from '@/utils/readableText';
import { formatDateTime } from '@/utils/format';
import { groupSubmissions } from '@/utils/participation';
import styles from './SubmissionList.module.css';

import { tx, txn } from '@/utils/i18n';
export interface AnswerRow {
  id: string;
  created_at: string;
  participant_id: string;
  question_id: string;
  schedule_id?: string | null;
  answer_value: unknown;
  paradata?: { safety_popup_triggered?: boolean; lowered_after_popup?: boolean; [key: string]: unknown } | null;
  participants?: { access_code?: string } | null;
  questions?: { text?: string; options?: { safety_threshold?: { operator?: string; value?: number } } | null } | null;
}

export interface AnswerAlert {
  participant_id: string;
  question_id?: string | null;
  status: string;
  created_at: string;
}

interface SubmissionListProps {
  rows: AnswerRow[];
  alerts: AnswerAlert[];
  /** Question ids in the survey's order. */
  questionOrder: string[];
  emptyText: string;
}

function readAnswer(row: AnswerRow, alerts: AnswerAlert[]) {
  const wrapped = typeof row.answer_value === 'object' && row.answer_value !== null ? (row.answer_value as { value?: unknown }) : null;
  const value = wrapped ? wrapped.value ?? JSON.stringify(row.answer_value) : row.answer_value;
  const threshold = row.questions?.options?.safety_threshold;
  const number = numericAnswer(value);
  const crossed = Boolean(
    threshold &&
      number !== null &&
      (threshold.operator === 'lte' ? number <= Number(threshold.value) : number >= Number(threshold.value))
  );
  const at = Date.parse(row.created_at);
  const alert = alerts.find((a) => {
    if (a.participant_id !== row.participant_id || a.question_id !== row.question_id) return false;
    const alertAt = Date.parse(a.created_at);
    return !Number.isNaN(at) && !Number.isNaN(alertAt) && Math.abs(alertAt - at) <= 60_000;
  });
  const flagged = Boolean(row.paradata?.safety_popup_triggered) || Boolean(alert) || crossed;
  return { value: String(value), threshold, alert, flagged, lowered: Boolean(row.paradata?.lowered_after_popup) };
}

/** One line per filled-in survey; open it to read the answers. Safety flags start open. */
export function SubmissionList({ rows, alerts, questionOrder, emptyText }: SubmissionListProps) {
  // What the researcher has opened or closed; anything else follows the safety flag.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const submissions = groupSubmissions(rows);

  if (submissions.length === 0) return <p className={`bento-card ${styles.empty}`}>{emptyText}</p>;

  return (
    <section className={`bento-card ${styles.card}`} aria-label={tx("Answers")}>
      <h2 className={styles.title}>
        {tx("Answers")}{' '}<span>{txn(submissions.length, "{n} submission", "{n} submissions")}</span>
      </h2>
      <ul className={styles.list}>
        {submissions.map((submission) => {
          const answers = [...submission.items]
            .sort((a, b) => questionOrder.indexOf(a.question_id) - questionOrder.indexOf(b.question_id))
            .map((row) => ({ row, ...readAnswer(row, alerts) }));
          const flagged = answers.some((a) => a.flagged);
          const open = toggled[submission.key] ?? flagged;
          const panel = `answers-${submission.items[0].id}`;
          return (
            <li key={submission.key} className={flagged ? styles.flagged : undefined}>
              <button
                type="button"
                className={styles.head}
                aria-expanded={open}
                aria-controls={panel}
                onClick={() => setToggled((t) => ({ ...t, [submission.key]: !open }))}
              >
                <span className="code-chip">{submission.items[0].participants?.access_code || tx("Unknown")}</span>
                <span className={styles.time}>{formatDateTime(submission.createdAt)}</span>
                {flagged && (
                  <span className={styles.badge}>
                    <AlertTriangle size={12} aria-hidden="true" />
                    {tx("Clinical trigger")}
                  </span>
                )}
                <span className={styles.count}>{txn(answers.length, "{n} answer", "{n} answers")}</span>
                <ChevronDown size={16} aria-hidden="true" className={open ? styles.up : undefined} />
              </button>
              {open && (
                <dl id={panel} className={styles.answers}>
                  {answers.map((a) => (
                    <div key={a.row.id} className={styles.answer}>
                      <dt>{describePipedText(a.row.questions?.text || 'Question')}</dt>
                      <dd>
                        <span className={`code-chip ${a.flagged ? styles.badValue : ''}`}>{a.value}</span>
                        {a.flagged && (
                          <span className={styles.badge} title={a.alert ? tx("Safety alert ({status})", { status: a.alert.status }) : tx("Clinical safety threshold triggered")}>
                            <AlertTriangle size={12} aria-hidden="true" />
                            {tx("Clinical trigger")}
                            {a.threshold ? ` (${a.threshold.operator === 'lte' ? '≤' : '≥'} ${a.threshold.value})` : ''}
                          </span>
                        )}
                        {a.lowered && <span className={styles.lowered}>{tx("Changed answer after crisis message")}</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
