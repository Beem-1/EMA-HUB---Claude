'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { describeRule, rulesForMode, type ScheduleRule } from '@/utils/scheduling';
import type { ScheduleMode, SurveyRow } from '@/types/ema';
import styles from './rules.module.css';

import { tx } from '@/utils/i18n';
interface StudyScheduleOverviewProps {
  surveys: SurveyRow[];
  rules: ScheduleRule[];
  scheduleMode: ScheduleMode;
  anchorLabel: string;
}

/** Which survey goes out when, across the study. Editing happens on each survey. */
export function StudyScheduleOverview({ surveys, rules, scheduleMode, anchorLabel }: StudyScheduleOverviewProps) {
  if (surveys.length === 0) {
    return <div className={styles.emptyState}>{tx("No surveys yet. Schedules are set up inside each survey.")}</div>;
  }
  const eventName = anchorLabel.trim() || tx('Event');
  return (
    <ul className={styles.rulesList}>
      {surveys.map((survey) => {
        const own = rulesForMode(rules, scheduleMode).filter((r) => r.survey_id === survey.id);
        return (
          <li key={survey.id} className={`${styles.ruleCard} ${styles.overviewRow}`}>
            <div className={styles.overviewText}>
              <h3 className={styles.ruleSurvey}>{survey.title}</h3>
              {own.length === 0 ? (
                <p className={styles.note}>{scheduleMode === 'manual' ? tx("Sent by hand") : tx("No schedule yet")}</p>
              ) : (
                own.map((rule) => {
                  const raw = describeRule(rule, eventName);
                  const text = { when: tx(raw.when), repeat: tx(raw.repeat), time: tx(raw.time) };
                  return (
                    <p key={rule.id} className={styles.note}>
                      {text.when}: {text.repeat}, {text.time.charAt(0).toLowerCase() + text.time.slice(1)}
                    </p>
                  );
                })
              )}
            </div>
            <Link href={`/surveys/${survey.id}?tab=schedule`} className="btn" aria-label={tx("Open schedule of {title}", { title: survey.title })}>
              <span>{scheduleMode === 'manual' ? tx("Send") : own.length === 0 ? tx("Set schedule") : tx("Edit schedule")}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
