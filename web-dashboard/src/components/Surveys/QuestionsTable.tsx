import { AlertTriangle } from 'lucide-react';
import { describePipedText } from '@/utils/readableText';
import type { SurveyQuestionDetail } from './useSurveyData';
import styles from '@/app/surveys/[id]/page.module.css';

import { tx } from '@/utils/i18n';
export function QuestionsTable({ questions, loading, lang }: { questions: SurveyQuestionDetail[]; loading: boolean; lang: 'en' | 'fi' }) {
  return (
    <div className={`${styles.tableContainer} bento-card`} style={{ overflowX: 'auto' }}>
      <table className={`${styles.table} table-cards`}>
        <thead>
          <tr>
            <th style={{ width: '80px' }}>{tx("Order")}</th>
            <th style={{ width: '160px' }}>{tx("Type")}</th>
            <th>{tx("Question")}</th>
            <th>{tx("Scale / Options")}</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={4} style={{ textAlign: 'center', color: 'var(--foreground-muted)' }}>
                {tx("Loading structure...")}
              </td>
            </tr>
          ) : questions.length === 0 ? (
            <tr>
              <td colSpan={4} style={{ textAlign: 'center', color: 'var(--foreground-muted)' }}>
                {tx("This survey has no questions defined.")}
              </td>
            </tr>
          ) : (
            questions.map((q, index) => (
              <tr key={q.id}>
                <td data-label={tx("Order")} style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-sage-deep)' }}>
                  #{index + 1}
                </td>
                <td data-label={tx("Type")}>
                  <span className="code-chip" style={{ textTransform: 'capitalize' }}>
                    {tx(q.options?.is_instruction ? 'instruction' : q.question_type.replace('_', ' '))}
                  </span>
                </td>
                <td data-label={tx("Question")} style={{ fontWeight: 500 }}>
                  {lang === 'en' ? (
                    describePipedText(q.text)
                  ) : q.translations?.fi?.text ? (
                    describePipedText(q.translations.fi.text)
                  ) : (
                    <span style={{ color: 'var(--foreground-muted)' }}>
                      {describePipedText(q.text)} <em>{tx("(English, no Finnish text)")}</em>
                    </span>
                  )}
                </td>
                <td data-label={tx("Scale / options")} style={{ color: 'var(--foreground-muted)', fontSize: 'var(--text-sm)', fontFamily: 'var(--font-mono)' }}>
                  <div>
                    {q.options?.choices
                      ? q.options.choices.join(' · ')
                      : q.options?.scale !== undefined
                      ? tx("1 – {scale} scale", { scale: q.options.scale })
                      : q.options?.min !== undefined
                      ? `${q.options.min} – ${q.options.max}`
                      : q.options?.is_instruction
                      ? tx("Info text (no answer)")
                      : tx("Free text")}
                  </div>
                  {q.options?.safety_threshold && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 'var(--space-1)',
                        marginTop: 'var(--space-1)',
                        padding: '0.18rem var(--space-2)',
                        borderRadius: 'var(--radius-full)',
                        background: 'var(--danger-bg)',
                        color: 'var(--danger)',
                        fontSize: 'var(--text-xs)',
                        fontWeight: 700,
                        fontFamily: 'inherit',
                      }}
                    >
                      <AlertTriangle size={11} />
                      <span>
                        {tx("Clinical trigger")}{' '}{q.options.safety_threshold.operator === 'lte' ? '≤' : '≥'}{' '}
                        {q.options.safety_threshold.value}
                      </span>
                    </span>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
