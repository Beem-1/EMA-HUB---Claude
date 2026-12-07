'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import NumberFlow from '@number-flow/react';
import { ArrowUpRight, CheckCircle2, Download, Plus, MessageSquare, AlertTriangle, Clock } from 'lucide-react';
import styles from './page.module.css';
import { supabase } from '@/utils/supabase';
import { formatShortDateTime, formatWeekday, zonedParts } from '@/utils/format';
import { StudyPathView } from '@/components/Scheduling/StudyPath';
import { useStudyPath } from '@/components/Scheduling/useStudyPath';
import { useUnreadMessages } from '@/components/Messaging/useUnreadMessages';
import { buildWeek } from '@/utils/weekTrajectory';
import { useStudy } from '@/components/StudyContext/StudyContext';
import { InfoGuide } from '@/components/UI/InfoGuide';
import { usePageHelp } from '@/components/UI/PageHelpContext';
import { useFeedback } from '@/components/UI/FeedbackProvider';
import { BentoOverviewSkeleton } from '@/components/UI/Skeleton';
import { buildMagicJoinUrl } from '@/utils/participantApp';
import { useOverviewData } from '@/components/Overview/useOverviewData';
import { QuickActions } from '@/components/Overview/QuickActions';
import { ResponseChart } from '@/components/Overview/ResponseChart';

import { tx, txn } from '@/utils/i18n';
export default function Home() {
  const { activeStudy } = useStudy();
  const { toast } = useFeedback();
  const { setLaunchpad } = usePageHelp();
  const { loading, error: attentionError, participants, surveys, responses, schedules, openSafetyAlerts, protocolCount, hasConsentTexts, referenceNow } =
    useOverviewData(activeStudy?.id);
  const unread = useUnreadMessages(activeStudy?.id ?? null);
  const unreadMessages = unread.count ?? 0;
  const [launchingTest, setLaunchingTest] = useState(false);

  const launchTestParticipant = async () => {
    if (!activeStudy) return;
    setLaunchingTest(true);
    try {
      let code = participants.find((p) => p.is_test)?.access_code;
      if (!code) {
        // The database makes the code (long and from a strong random source).
        const { data, error } = await supabase
          .from('participants')
          .insert([{ study_id: activeStudy.id, is_test: true }])
          .select('access_code')
          .single();
        if (error || !data?.access_code) {
          toast(tx("Could not create test participant code."), 'error');
          return;
        }
        code = data.access_code as string;
      }
      window.open(buildMagicJoinUrl(code), '_blank', 'noopener,noreferrer');
      toast(tx("Opened Participant App with test code {code} (excluded from real exports by default).", { code }), 'success');
    } finally {
      setLaunchingTest(false);
    }
  };

  // Monday-to-Sunday trajectory for the Hero Organic Sage Spline Card
  const trajectory = useMemo(
    () => buildWeek(responses, new Date(), (d) => zonedParts(d).date).map((d) => ({ label: formatWeekday(d.day), count: d.count, isFuture: d.isFuture })),
    [responses]
  );

  // Clear adherence stats for radial gauge + 3-way breakdown
  const adherenceStats = useMemo(() => {
    const activeSchedules = schedules.filter((s) => s.status !== 'cancelled');
    const completed = activeSchedules.filter((s) => s.status === 'completed').length;
    const pending = activeSchedules.filter((s) => s.status === 'pending' || s.status === 'sent').length;
    const missed = activeSchedules.filter((s) => s.status === 'missed').length;
    const total = activeSchedules.length;
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    const completedPct = total > 0 ? (completed / total) * 100 : 0;
    const pendingPct = total > 0 ? (pending / total) * 100 : 0;
    const missedPct = total > 0 ? (missed / total) * 100 : 0;
    return { completed, pending, missed, total, rate, completedPct, pendingPct, missedPct };
  }, [schedules]);

  const totalQuestions = useMemo(
    () => surveys.reduce((acc, s) => acc + (s.questions?.[0]?.count || 0), 0),
    [surveys]
  );

  // Unified "Needs Attention Today" summary (alerts + unread chat + 48h inactive participants)
  const attentionSummary = useMemo(() => {
    const nowMs = referenceNow;
    const latestRespByP = new Map<string, number>();
    for (const r of responses) {
      const ts = Date.parse(r.created_at);
      if (!Number.isNaN(ts)) {
        const prev = latestRespByP.get(r.participant_id);
        if (!prev || ts > prev) latestRespByP.set(r.participant_id, ts);
      }
    }
    let inactive48h = 0;
    for (const p of participants) {
      if (p.is_test || p.status === 'completed' || p.status === 'archived') continue;
      const lastMs = latestRespByP.get(p.id) ?? Date.parse(p.created_at);
      if (!Number.isNaN(lastMs) && (nowMs - lastMs) / 3600_000 >= 48) {
        inactive48h++;
      }
    }
    const alertParticipants = new Set(openSafetyAlerts.map((a) => a.participant_id)).size;
    const totalItems = openSafetyAlerts.length + inactive48h;
    return {
      alertCount: openSafetyAlerts.length,
      alertParticipants,
      inactive48h,
      totalItems,
    };
  }, [participants, responses, openSafetyAlerts, referenceNow]);

  const path = useStudyPath({
    studyId: activeStudy?.id,
    scheduleMode: activeStudy?.schedule_mode,
    refreshKey: `${participants.length}-${surveys.length}-${schedules.length}-${responses.length}`,
  });
  const readyCount = path?.steps.filter((step) => step.done).length ?? 0;
  const pathKey = path ? path.steps.map((step) => `${step.key}:${step.done}:${step.href}`).join('|') : '';

  // The same four steps in the top-right (?) Help menu
  useEffect(() => {
    if (!activeStudy || !path) {
      setLaunchpad(null);
      return;
    }
    const text: Record<string, { desc: string; cta: string }> = {
      survey: { desc: tx("Write the questions participants will answer."), cta: tx("Open survey") },
      schedule: { desc: tx("Choose when the survey reaches people by itself."), cta: tx("Set schedule") },
      participants: { desc: tx("Share the join link or QR poster. Add the consent notice in Study settings first."), cta: tx("Open participants") },
      send: { desc: tx("Select participants and send them a survey."), cta: tx("Choose participants") },
      answers: { desc: tx("See who has answered and who has not."), cta: tx("View answers") },
    };
    setLaunchpad({
      readyCount,
      totalCount: path.steps.length,
      launchingTest,
      onTestParticipant: launchTestParticipant,
      steps: path.steps.map((step, index) => ({
        step: String(index + 1),
        title: step.label,
        done: step.done,
        href: step.href,
        ...text[step.key],
      })),
    });
    return () => setLaunchpad(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStudy, pathKey, launchingTest, setLaunchpad]);

  const nextPromptAt = useMemo(() => {
    const ahead = schedules
      .filter((s) => s.status === 'pending' && Date.parse(s.trigger_time) > referenceNow)
      .map((s) => s.trigger_time)
      .sort((a, b) => Date.parse(a) - Date.parse(b));
    return ahead[0] ?? null;
  }, [schedules, referenceNow]);


  if (loading) {
    return <BentoOverviewSkeleton />;
  }

  if (!activeStudy) {
    return (
      <div className={`bento-card ${styles.welcomeCard}`}>
        <h1 className={styles.staggerItem} style={{ margin: 0, fontSize: 'var(--text-2xl)', '--stagger-delay': '0ms' } as React.CSSProperties}>
          {tx("Welcome to EMA Hub")}
        </h1>
        <p
          className={`prose ${styles.staggerItem}`}
          style={{ color: 'var(--foreground-muted)', margin: 0, lineHeight: 1.6, '--stagger-delay': '50ms' } as React.CSSProperties}
        >
          {tx("Create your first study to get a join code, build surveys and schedule them.")}
        </p>
        <div
          className={`${styles.welcomeSteps} ${styles.staggerItem}`}
          style={{ '--stagger-delay': '90ms' } as React.CSSProperties}
        >
          <span className={styles.welcomePill}>{tx("1. Name study & consent")}</span>
          <span className={styles.welcomePill}>{tx("2. Build 1–2 min surveys")}</span>
          <span className={styles.welcomePill}>{tx("3. Invite via anonymous QR")}</span>
        </div>
        <div className={styles.staggerItem} style={{ '--stagger-delay': '120ms' } as React.CSSProperties}>
          <Link href="/protocols" className="btn btn-primary">
            <Plus size={17} />
            <span>{tx("Create Your First Study")}</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={`fade-in ${styles.bentoWrapper}`}>
      <h1 className="sr-only">{tx("Overview")}</h1>
      <InfoGuide
        storageKey="overview"
        title={tx("How to read this Overview dashboard")}
        summary={tx("This page shows how your study is going. The numbers update as participants answer on their phones.")}
        examples={[
          {
            label: tx("Response Trajectory"),
            text: tx("Shows how many answers arrived each day this week. A sudden drop often means participants need a reminder."),
          },
          {
            label: tx("Answer rate %"),
            text: tx("The share of scheduled surveys answered on time. In EMA research, 70–85% is considered good."),
          },
          {
            label: tx("Try as participant"),
            text: tx("Choose \"Try as participant\" in the ? menu or Quick Actions to answer your own surveys on a phone-sized screen. Test accounts are left out of exports by default."),
          },
        ]}
      />

      {/* Nothing to triage: one quiet line instead of three empty tiles */}
      {!loading && attentionError && (
        <section className={`${styles.allClearStrip} ${styles.errorStrip}`} role="alert" aria-label={tx("Needs Attention Today")}>
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{tx("Could not check for safety alerts")}</span>
          <span className={styles.allClearHint}>{tx("Reload the page to try again.")}</span>
        </section>
      )}

      {!loading && !attentionError && attentionSummary.totalItems === 0 && (
        <section className={styles.allClearStrip} aria-label={tx("Needs Attention Today")}>
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>{tx("Nothing needs your attention today")}</span>
          <span className={styles.allClearHint}>{tx("No safety alerts and everyone is answering")}</span>
        </section>
      )}

      {/* Unified "Needs Attention Today" Triage Card: only when there is something to act on */}
      {!loading && !attentionError && attentionSummary.totalItems > 0 && (
        <section
          className="bento-card"
          aria-label={tx("Needs Attention Today")}
          style={{
            padding: 'var(--space-4) var(--space-5)',
            marginBottom: 'var(--space-5)',
            borderLeft:
              attentionSummary.alertCount > 0
                ? '4px solid var(--danger)'
                : attentionSummary.totalItems > 0
                ? '4px solid var(--accent-sage-deep)'
                : '4px solid var(--accent-sage)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 'var(--space-2)',
              marginBottom: 'var(--space-3)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
              <strong style={{ fontSize: 'var(--text-base)' }}>{tx("Needs Attention Today")}</strong>
              <span
                style={{
                  fontSize: 'var(--text-xs)',
                  fontWeight: 700,
                  padding: '0.15rem var(--space-2)',
                  borderRadius: 'var(--radius-full)',
                  background:
                    attentionSummary.alertCount > 0
                      ? 'var(--danger-bg)'
                      : 'var(--surface-muted)',
                  color:
                    attentionSummary.alertCount > 0
                      ? 'var(--danger)'
                      : 'var(--foreground-muted)',
                }}
              >
                {attentionSummary.totalItems === 0
                  ? tx("All clear")
                  : txn(attentionSummary.totalItems, "{n} item", "{n} items")}
              </span>
            </div>
            <span style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
              {tx("Safety alerts and participants with no answers in 48 hours")}
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
              gap: 'var(--space-3)',
            }}
          >
            <Link href="/participants" className={`${styles.triageTile} ${attentionSummary.alertCount > 0 ? styles.triageTileAlert : ''}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                <AlertTriangle
                  size={18}
                  style={{
                    color:
                      attentionSummary.alertCount > 0
                        ? 'var(--danger)'
                        : 'var(--foreground-muted)',
                  }}
                />
                <div>
                  <div style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
                    {tx("Safety Alerts")}
                  </div>
                  <strong style={{ fontSize: 'var(--text-base)' }} className="tabular-nums">
                    {attentionSummary.alertCount}
                    {attentionSummary.alertParticipants > 0
                      ? ` ${txn(attentionSummary.alertParticipants, "({n} person)", "({n} people)")}`
                      : ''}
                  </strong>
                </div>
              </div>
              <ArrowUpRight size={16} style={{ color: 'var(--foreground-muted)' }} />
            </Link>

            <Link href="/participants?filter=inactive_48h" className={styles.triageTile}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                <Clock
                  size={18}
                  style={{
                    color:
                      attentionSummary.inactive48h > 0
                        ? 'var(--warning)'
                        : 'var(--foreground-muted)',
                  }}
                />
                <div>
                  <div style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
                    {tx("No answers 48h+")}
                  </div>
                  <strong style={{ fontSize: 'var(--text-base)' }} className="tabular-nums">
                    {attentionSummary.inactive48h}
                  </strong>
                </div>
              </div>
              <ArrowUpRight size={16} style={{ color: 'var(--foreground-muted)' }} />
            </Link>
          </div>
        </section>
      )}

      {activeStudy && (
        <div style={{ marginBottom: 'var(--space-5)' }}>
          <StudyPathView path={path} currentHref="/" />
          {!loading && !hasConsentTexts && (
            <p style={{ margin: 'var(--space-2) var(--space-2) 0', fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
              {tx("No consent notice yet.")}{' '}
              <Link href={`/protocols/${activeStudy.id}?tab=texts`} style={{ fontWeight: 600, textDecoration: 'underline' }}>
                {tx("Write the consent and GDPR texts")}
              </Link>{' '}
              {tx("before inviting people.")}
            </p>
          )}
        </div>
      )}

      {/* Top Row: 3-Column Signature CoreFlow Bento Grid */}
      <div className={styles.topBentoGrid}>
        {/* 1. Hero Organic Sage Mesh Spline Card */}
        <section className={styles.heroSageCard} aria-label={tx("Response Trajectory")}>
          <div className={styles.heroHeader}>
            <div>
              <h2 className={styles.heroTitle}>
                <span className="tabular-nums"><NumberFlow value={responses.length} /></span>{' '}{tx(responses.length === 1 ? "answer" : "answers")}
              </h2>
              <p className={styles.heroSubtitle}>{tx("This week, Monday to Sunday")}</p>
            </div>

            {/* Floating Enrolled Pill Badge (matching reference top-right white badge) */}
            <Link href="/participants" className={styles.floatingCohortCard}>
              <div className={styles.avatarRow}>
                {participants.slice(0, 3).map((p, idx) => (
                  <span
                    key={p.id}
                    className={styles.miniAvatar}
                    style={{
                      marginLeft: idx === 0 ? 0 : '-8px',
                      background: idx % 2 === 0 ? 'var(--primitive-sage-550)' : 'var(--primitive-sage-700)',
                    }}
                  >
                    {String(p.access_code || 'P').slice(-2)}
                  </span>
                ))}
                {participants.length > 3 && (
                  <span className={styles.miniAvatarDark}>+{participants.length - 3}</span>
                )}
              </div>
              <div className={styles.floatingCohortLabel}>
                <span className="tabular-nums">{participants.length}</span>{' '}{tx("enrolled")}
              </div>
            </Link>
          </div>

          <ResponseChart days={trajectory} />
        </section>

        {/* 2. Clear Schedule Adherence Gauge & Breakdown Meter */}
        <section className={`bento-card ${styles.adherenceCard}`} aria-label={tx("Answer rate")}>
          <div className={styles.cardTopMeta}>
            <h2 className={styles.cardHeading}>{tx("Answer rate")}</h2>
            <span className={styles.subtleMeta}>
              <span className="tabular-nums">{adherenceStats.completed}/{adherenceStats.total}</span>{' '}{tx("answered")}
            </span>
          </div>

          <div className={styles.gaugeWrap}>
            <svg viewBox="0 0 140 140" className={styles.gaugeSvg} role="img" aria-label={tx("Answer rate: {rate}%", { rate: adherenceStats.rate })}>
              <circle
                cx="70"
                cy="70"
                r="54"
                fill="none"
                stroke="var(--surface-border)"
                strokeWidth="12"
              />
              <circle
                cx="70"
                cy="70"
                r="54"
                fill="none"
                stroke="var(--primitive-sage-600)"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 54}
                strokeDashoffset={2 * Math.PI * 54 * (1 - adherenceStats.rate / 100)}
                transform="rotate(-90 70 70)"
              />
            </svg>
            <div className={styles.gaugeCenter}>
              <span className={`${styles.gaugePct} tabular-nums`}>
                <NumberFlow value={adherenceStats.rate} suffix="%" />
              </span>
              <span className={styles.gaugeLabel}>{tx("completed")}</span>
            </div>
          </div>

          {/* Proportional 3-state bar + exact counts */}
          <div className={styles.meterFooter}>
            <div className={styles.segmentedBar} aria-hidden="true">
              {adherenceStats.completedPct > 0 && (
                <div className={styles.segCompleted} style={{ width: `${adherenceStats.completedPct}%` }} />
              )}
              {adherenceStats.pendingPct > 0 && (
                <div className={styles.segPending} style={{ width: `${adherenceStats.pendingPct}%` }} />
              )}
              {adherenceStats.missedPct > 0 && (
                <div className={styles.segMissed} style={{ width: `${adherenceStats.missedPct}%` }} />
              )}
            </div>

            <div className={styles.meterStatsRow}>
              <div className={styles.meterStat}>
                <span className={styles.meterStatLabel}>
                  <span className={styles.meterDot} style={{ background: 'var(--primitive-sage-600)' }} />
                  {tx("Answered")}
                </span>
                <strong className="tabular-nums">{adherenceStats.completed}</strong>
              </div>
              <div className={styles.meterStat}>
                <span className={styles.meterStatLabel}>
                  <span className={styles.meterDot} style={{ background: 'var(--primitive-sage-200)' }} />
                  {tx("Waiting")}
                </span>
                <strong className="tabular-nums">{adherenceStats.pending}</strong>
              </div>
              <div className={styles.meterStat}>
                <span className={styles.meterStatLabel}>
                  <span className={styles.meterDot} style={{ background: 'var(--accent-warm)' }} />
                  {tx("Missed")}
                </span>
                <strong className="tabular-nums">{adherenceStats.missed}</strong>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Right Stacked Action KPI Cards (Participant Messaging promoted to top) */}
        <div className={styles.rightStack}>
          <section
            className={`bento-card ${styles.messagingHeroCard} ${unreadMessages > 0 ? styles.messagingHeroAlert : ''}`}
            aria-label={tx("Participant Messaging")}
          >
            <div className={styles.cardTopMeta}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                <span className={styles.messagingIconBadge} aria-hidden="true">
                  <MessageSquare size={16} />
                </span>
                <h2 className={styles.cardHeading}>{tx("Participant Messaging")}</h2>
              </div>
              <span className={styles.subtleMeta}>
                {unread.error ? tx("Could not check") : unread.count === null ? tx("Checking…") : unreadMessages > 0 ? tx("Needs reply") : tx("All clear")}
              </span>
            </div>

            <p className={styles.messagingSub}>
              {unreadMessages > 0
                ? txn(unreadMessages, "{n} unread participant message waiting.", "{n} unread participant messages waiting.")
                : tx("Direct anonymous 1-to-1 support channel with your participants.")}
            </p>

            <div className={styles.kpiBottomRow}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-2)' }}>
                <div className={`${styles.kpiNumber} tabular-nums`}><NumberFlow value={unreadMessages} /></div>
                <span className={styles.subtleMeta}>{tx(unreadMessages === 1 ? "unread message" : "unread messages")}</span>
              </div>
              <Link href="/chat" className="btn btn-primary">
                {tx("Open Inbox")}
              </Link>
            </div>
          </section>

          <section className={`bento-card ${styles.compactKpiCard}`}>
            <div className={styles.cardTopMeta}>
              <h2 className={styles.cardHeading}>{tx("Not answered yet")}</h2>
              <span className={styles.subtleMeta}>
                {nextPromptAt ? tx('Next {time}', { time: formatShortDateTime(nextPromptAt) }) : tx("Nothing scheduled ahead")}
              </span>
            </div>
            <div className={styles.kpiBottomRow}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-2)' }}>
                <div className={`${styles.kpiNumber} tabular-nums`}><NumberFlow value={adherenceStats.pending} /></div>
                <span className={styles.subtleMeta}>{tx("not yet answered")}</span>
              </div>
              <Link href="/schedules" className="btn">
                {tx("See sends")}
              </Link>
            </div>
          </section>
        </div>
      </div>

      {/* Bottom Row: Summary Strips + Warm Terracotta Clinical Readiness Card */}
      <div className={styles.bottomBentoGrid}>
        <div className={styles.summaryColumn}>
          {/* Only as tall as its content */}
          <section className={`bento-card ${styles.spotlightExportCard}`} aria-label={tx("Research Dataset Export")}>
            <div>
              <h2 className={styles.spotlightTitle}>{tx("Dataset & Codebook")}</h2>
              <p className={styles.spotlightBody}>
                {tx("Download anonymous CSV answers paired with a codebook explaining every column ready for R, SPSS, Python, or Excel.")}
              </p>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'var(--space-5)' }}>
              <span className="tabular-nums" style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
                {txn(responses.length, '{n} row', '{n} rows')}
              </span>
              <Link
                href="/export"
                className="btn"
              >
                <Download size={15} />
                <span>{tx("Export CSV")}</span>
              </Link>
            </div>
          </section>
        </div>

        <div className={styles.summaryColumn}>
          <Link href="/surveys" className={`bento-card ${styles.stripCard}`}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
              <CheckCircle2 size={19} style={{ color: 'var(--accent-sage-deep)' }} />
              <div>
                <div className={styles.stripTitle}>{tx("Active Surveys")}</div>
                <div className={styles.subtleMeta}>
                  {txn(totalQuestions, "{n} question in this study", "{n} questions in this study")}
                </div>
              </div>
            </div>
            <span className="count-circle"><NumberFlow value={surveys.length} /></span>
          </Link>

          <QuickActions studyId={activeStudy.id} protocolCount={protocolCount} launchingTest={launchingTest} onLaunchTest={launchTestParticipant} />
        </div>

      </div>
    </div>
  );
}
