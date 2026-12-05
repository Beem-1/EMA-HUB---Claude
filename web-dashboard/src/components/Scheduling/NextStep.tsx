'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { nextStep, type StudyProgress } from '@/utils/nextStep';
import styles from './NextStep.module.css';

/** One line telling the researcher what to do next. Hidden when they are already there. */
export function NextStep({ currentHref, ...progress }: StudyProgress & { currentHref?: string }) {
  const step = nextStep(progress);
  if (step.href === currentHref) return null;
  return (
    <aside className={styles.bar} aria-label="Next step">
      <div className={styles.text}>
        <strong>Next: {step.title}</strong>
        <span>{step.detail}</span>
      </div>
      <Link href={step.href} className="btn btn-primary">
        <span>{step.cta}</span>
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </aside>
  );
}
