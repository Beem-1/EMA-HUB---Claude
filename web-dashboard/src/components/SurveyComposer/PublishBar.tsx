'use client';

import { Save } from 'lucide-react';
import styles from './PublishBar.module.css';

import { tx, txn } from '@/utils/i18n';
interface PublishBarProps {
  isRevision: boolean;
  hasTitle: boolean;
  questionCount: number;
  manualStudy: boolean;
  saving: boolean;
  onPublish: () => void;
}
/** Stays at the bottom of the window: what is missing, what follows, and the publish button. */
export function PublishBar({ isRevision, manualStudy, hasTitle, questionCount, saving, onPublish }: PublishBarProps) {
  const status = !hasTitle
    ? 'Add a title to publish.'
    : questionCount === 0
    ? 'Add at least one question to publish.'
    : txn(questionCount, 'Ready to publish: {n} question.', 'Ready to publish: {n} questions.');
  const after = isRevision
    ? 'After publishing you return to the survey. Its schedules stay.'
    : manualStudy
    ? 'Next, after publishing: send the survey to participants.'
    : 'Next, after publishing: set the schedule, then invite participants.';

  return (
    <aside className={`bento-card ${styles.publishBar}`} aria-label={tx("Publish")}>
      <p className={styles.publishText}>
        <strong>{tx(status)}</strong>
        <span>{tx(after)}</span>
      </p>
      <button type="button" className="btn btn-primary" onClick={onPublish} disabled={saving}>
        <Save size={16} />
        <span>{saving ? tx("Publishing...") : isRevision ? tx("Publish Revision") : tx("Publish Survey")}</span>
      </button>
    </aside>
  );
}
