'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { usePageHelp } from './PageHelpContext';

export interface InfoExample {
  label: string;
  text: string;
}

interface InfoGuideProps {
  /** Unique key used to identify this page's guide */
  storageKey: string;
  /** Short headline, e.g. "What is Data Export?" */
  title: string;
  /** Plain-language explanation for someone who has never used an EMA platform */
  summary: string;
  /** Concrete real-world examples */
  examples?: InfoExample[];
  /** Optional quick tip shown at the bottom */
  tip?: string;
  /** Kept for backwards compatibility */
  defaultOpen?: boolean;
}

/**
 * Registers the current page's plain-language guide into the top-right (?) Help
 * circle button in the header so pages stay clean and uncluttered.
 */
export function InfoGuide({
  storageKey,
  title,
  summary,
  examples = [],
  tip,
}: InfoGuideProps) {
  const { setGuide } = usePageHelp();
  const examplesKey = JSON.stringify(examples);

  useEffect(() => {
    setGuide({
      storageKey,
      title,
      summary,
      examples: JSON.parse(examplesKey),
      tip,
    });
    return () => {
      setGuide(null);
    };
  }, [storageKey, title, summary, examplesKey, tip, setGuide]);

  return null;
}

interface FieldHelpProps {
  title: string;
  body: string;
  example?: string;
}

/** Inline (?) popover button for individual form fields or metric headers */
export function FieldHelp({ title, body, example }: FieldHelpProps) {
  const [open, setOpen] = useState(false);

  return (
    <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', marginLeft: '0.35rem' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Explain ${title}`}
        aria-expanded={open}
        style={{
          width: 18,
          height: 18,
          borderRadius: '9999px',
          border: '1px solid var(--surface-border-strong)',
          background: open ? 'var(--accent-sage-deep)' : 'var(--surface)',
          color: open ? '#FFFFFF' : 'var(--foreground-muted)',
          fontSize: 'max(0.75rem, 12px)',
          fontWeight: 700,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          padding: 0,
          lineHeight: 1,
        }}
      >
        ?
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={title}
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            zIndex: 60,
            width: '280px',
            padding: '0.85rem 0.95rem',
            borderRadius: 'var(--radius-md)',
            background: 'var(--surface)',
            border: '1px solid var(--surface-border-strong)',
            boxShadow: '0 12px 28px rgba(15, 15, 15, 0.14)',
            textAlign: 'left',
            fontWeight: 400,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <strong style={{ fontSize: '0.84rem', color: 'var(--foreground)' }}>{title}</strong>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close help"
              style={{
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                color: 'var(--foreground-muted)',
                padding: 2,
                display: 'inline-flex',
              }}
            >
              <X size={13} />
            </button>
          </div>
          <p style={{ margin: 0, fontSize: '0.8rem', lineHeight: 1.5, color: 'var(--foreground-muted)' }}>
            {body}
          </p>
          {example && (
            <div
              style={{
                marginTop: '0.5rem',
                padding: '0.45rem 0.6rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--surface-muted)',
                fontSize: 'max(0.75rem, 12px)',
                lineHeight: 1.45,
                color: 'var(--foreground)',
              }}
            >
              <strong>Example:</strong> {example}
            </div>
          )}
        </div>
      )}
    </span>
  );
}
