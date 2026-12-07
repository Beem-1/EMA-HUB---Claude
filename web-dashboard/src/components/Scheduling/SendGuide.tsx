'use client';

import Link from 'next/link';
import { CheckSquare, Send } from 'lucide-react';
import { sendGuide, type SendGuideKind } from '@/utils/nextStep';
import styles from './StudyPath.module.css';

import { tx } from '@/utils/i18n';
interface SendGuideProps {
  kind: SendGuideKind;
  selectedCount: number;
  selectableCount: number;
  /** Left out while there is nothing to view yet. */
  responsesHref?: string;
  onSelectAll: () => void;
  onSend: () => void;
}

/** The "Next" line of the participant list: follow the answers, or pick people and send them a survey. */
export function SendGuide({ kind, selectedCount, selectableCount, responsesHref, onSelectAll, onSend }: SendGuideProps) {
  const { title, detail, primary } = sendGuide(kind, selectedCount);

  return (
    <div className={styles.next}>
      <div className={styles.text} aria-live="polite">
        <strong>{tx(title)}</strong>
        <span>{tx(detail)}</span>
      </div>
      <div className={styles.actions}>
        {selectedCount === 0 ? (
          <button type="button" className={`btn ${primary === 'select' ? 'btn-primary' : ''}`} onClick={onSelectAll} disabled={selectableCount === 0}>
            <CheckSquare size={16} aria-hidden="true" />
            <span>{tx('Select all ({n})', { n: selectableCount })}</span>
          </button>
        ) : null}
        {responsesHref && (
          <Link href={responsesHref} className={`btn ${primary === 'responses' ? 'btn-primary' : ''}`}>
            {tx("View answers")}
          </Link>
        )}
        {selectedCount > 0 && (
          <button type="button" className="btn btn-primary" onClick={onSend}>
            <Send size={16} aria-hidden="true" />
            <span>{tx("Send survey")}</span>
          </button>
        )}
      </div>
    </div>
  );
}
