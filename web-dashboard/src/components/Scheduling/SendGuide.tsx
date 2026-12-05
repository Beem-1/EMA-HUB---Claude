'use client';

import Link from 'next/link';
import { CheckSquare, Send } from 'lucide-react';
import styles from './StudyPath.module.css';

interface SendGuideProps {
  selectedCount: number;
  selectableCount: number;
  /** Left out while there is nothing to view yet. */
  responsesHref?: string;
  onSelectAll: () => void;
  onSend: () => void;
}

/** On the participant list: pick people, then send them a survey directly. */
export function SendGuide({ selectedCount, selectableCount, responsesHref, onSelectAll, onSend }: SendGuideProps) {
  return (
    <div className={styles.next}>
      <div className={styles.text} aria-live="polite">
        <strong>
          {selectedCount === 0
            ? 'Next: Select participants'
            : `Next: Send a survey to ${selectedCount} selected`}
        </strong>
        <span>
          {selectedCount === 0
            ? 'Tick one or more participants in the list. You can then send them a survey directly.'
            : 'Choose the survey and send it now or at a time you pick.'}
        </span>
      </div>
      <div className={styles.actions}>
        {responsesHref && (
          <Link href={responsesHref} className="btn">
            View responses
          </Link>
        )}
        {selectedCount === 0 ? (
          <button type="button" className="btn btn-primary" onClick={onSelectAll} disabled={selectableCount === 0}>
            <CheckSquare size={16} aria-hidden="true" />
            <span>Select all ({selectableCount})</span>
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onSend}>
            <Send size={16} aria-hidden="true" />
            <span>Send survey</span>
          </button>
        )}
      </div>
    </div>
  );
}
