'use client';

import Link from 'next/link';
import { PromptComposer } from './PromptComposer';
import { useSendTargets } from './useSendTargets';
import { Modal } from '@/components/UI/FeedbackProvider';

import { tx } from '@/utils/i18n';
interface SendToSelectedProps {
  open: boolean;
  studyId: string;
  participantIds: string[];
  onClose: () => void;
  onSent: () => void;
}

function Content({ studyId, participantIds, onClose, onSent }: Omit<SendToSelectedProps, 'open'>) {
  const { surveys, participants, loaded, failed } = useSendTargets(studyId);
  if (failed) return <p role="alert">{tx("Could not load the surveys and participants. Close this and try again.")}</p>;
  if (!loaded) return <p style={{ color: 'var(--foreground-muted)' }}>{tx("Loading surveys...")}</p>;
  if (surveys.length === 0) {
    return (
      <p>
        {tx("This study has no active surveys yet.")}{' '}
        <Link href="/surveys/create" style={{ textDecoration: 'underline' }}>
          {tx("Create a survey")}
        </Link>
      </p>
    );
  }
  return (
    <PromptComposer
      surveys={surveys}
      participants={participants}
      targetIds={participantIds}
      onClose={onClose}
      onCreated={onSent}
    />
  );
}

/** Pick a survey and send it, now or later, to the participants selected in the list. */
export function SendToSelected({ open, ...props }: SendToSelectedProps) {
  return (
    <Modal open={open} onClose={props.onClose} title={tx("Send a survey")} maxWidth="640px">
      {open && <Content {...props} />}
    </Modal>
  );
}
