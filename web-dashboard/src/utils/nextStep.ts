export interface StudyProgress {
  studyId: string;
  scheduleMode: 'enrollment' | 'anchor_event' | 'manual';
  /** Active surveys, the one the researcher is looking at first. */
  surveyIds: string[];
  /** Surveys that have at least one automatic schedule. */
  scheduledSurveyIds: string[];
  participantCount: number;
}

export interface NextStepInfo {
  key: 'survey' | 'schedule' | 'invite' | 'follow';
  title: string;
  detail: string;
  cta: string;
  href: string;
}

/** The researcher's path: survey, schedule, invite, follow the answers. */
export function nextStep({ scheduleMode, surveyIds, scheduledSurveyIds, participantCount }: StudyProgress): NextStepInfo {
  const first = surveyIds[0];
  if (!first) {
    return {
      key: 'survey',
      title: 'Create your first survey',
      detail: 'Write the questions participants will answer.',
      cta: 'Create survey',
      href: '/surveys/create',
    };
  }
  const scheduled = surveyIds.find((id) => scheduledSurveyIds.includes(id));
  if (scheduleMode !== 'manual' && !scheduled) {
    return {
      key: 'schedule',
      title: 'Add a schedule',
      detail: 'People who join before there is a schedule get no automatic prompts.',
      cta: 'Set schedule',
      href: `/surveys/${first}?tab=schedule`,
    };
  }
  if (participantCount === 0) {
    return {
      key: 'invite',
      title: 'Invite participants',
      detail:
        scheduleMode === 'manual'
          ? 'Share the join link or QR poster. You send each prompt yourself.'
          : 'Share the join link or QR poster. Everyone who joins gets the study schedule.',
      cta: 'Invite participants',
      href: '/participants',
    };
  }
  return {
    key: 'follow',
    title: 'Follow the answers',
    detail: 'See who has answered and who has not.',
    cta: 'View responses',
    href: `/surveys/${scheduled ?? first}?tab=responses`,
  };
}
