'use client';

import { Check, Save } from 'lucide-react';
import styles from './ComposerGuide.module.css';

interface ProgressProps {
  isRevision: boolean;
  hasTitle: boolean;
  questionCount: number;
}

/** The three steps of building a survey on one line, with the finished ones ticked. */
export function ComposerGuide({ isRevision, hasTitle, questionCount }: ProgressProps) {
  const steps = [
    { label: 'Name the survey', done: hasTitle },
    { label: 'Add questions', done: questionCount > 0 },
    { label: isRevision ? 'Publish the revision' : 'Publish', done: false },
  ];
  const current = steps.findIndex((s) => !s.done);

  return (
    <ol className={styles.steps} aria-label="Steps to build a survey">
      {steps.map((step, index) => (
        <li key={step.label} className={styles.step} aria-current={index === current ? 'step' : undefined}>
          <span className={`${styles.mark} ${step.done ? styles.done : ''}`} aria-hidden="true">
            {step.done ? <Check size={14} /> : index + 1}
          </span>
          <span>
            {step.label}
            {step.done && <span className="sr-only"> (done)</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

interface PublishBarProps extends ProgressProps {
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
    : `Ready to publish: ${questionCount} ${questionCount === 1 ? 'question' : 'questions'}.`;
  const after = isRevision
    ? 'After publishing you return to the survey. Its schedules stay.'
    : manualStudy
    ? 'Next, after publishing: send the survey to participants.'
    : 'Next, after publishing: set the schedule, then invite participants.';

  return (
    <aside className={`bento-card ${styles.publishBar}`} aria-label="Publish">
      <p className={styles.publishText}>
        <strong>{status}</strong>
        <span>{after}</span>
      </p>
      <button type="button" className="btn btn-primary" onClick={onPublish} disabled={saving}>
        <Save size={16} />
        <span>{saving ? 'Publishing...' : isRevision ? 'Publish Revision' : 'Publish Survey'}</span>
      </button>
    </aside>
  );
}
