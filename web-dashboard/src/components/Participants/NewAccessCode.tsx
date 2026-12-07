'use client';

import { Copy } from 'lucide-react';
import { Modal } from '@/components/UI/FeedbackProvider';
import { QrCode } from '@/components/UI/QrCode';
import { buildMagicJoinUrl } from '@/utils/participantApp';
import styles from './NewAccessCode.module.css';

import { tx } from '@/utils/i18n';
interface NewAccessCodeProps {
  /** The code just created; null keeps the dialog closed. */
  code: string | null;
  onClose: () => void;
  onCopy: (value: string, label: string) => void;
}

/** Shown right after a code is created: the code is useless until it reaches its person. */
export function NewAccessCode({ code, onClose, onCopy }: NewAccessCodeProps) {
  const url = code ? buildMagicJoinUrl(code) : '';

  return (
    <Modal
      open={Boolean(code)}
      onClose={onClose}
      title={tx("Give this code to one person")}
      subtitle={tx("The link opens the participant app with the code filled in. No name or email is needed.")}
      maxWidth="480px"
    >
      {code && (
        <div className={styles.body}>
          <strong className={styles.code}>{code}</strong>
          <div className={styles.qr}>
            <QrCode value={url} size={160} label={tx("QR code that opens the participant app with code {code}", { code })} />
          </div>
          <span className={styles.url}>{url}</span>
          <div className={styles.actions}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onCopy(`Join the study: ${url}\nYour participant code: ${code}`, 'invitation')}
            >
              <Copy size={16} aria-hidden="true" />
              <span>{tx("Copy invitation")}</span>
            </button>
            <button type="button" className="btn" onClick={onClose}>
              {tx("Done")}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
