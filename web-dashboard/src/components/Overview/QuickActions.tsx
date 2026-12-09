'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ExternalLink, Pencil, Plus, Smartphone, X } from 'lucide-react';
import { Tooltip } from '@/components/UI/Tooltip';
import { useFeedback } from '@/components/UI/FeedbackProvider';
import styles from '@/app/page.module.css';

interface CustomQuickLink {
  id: string;
  label: string;
  url: string;
}

const CUSTOM_LINKS_KEY = 'ema_custom_quick_actions_v1';

function loadLinks(): CustomQuickLink[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(CUSTOM_LINKS_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    // Stored data is not trusted: keep only well-formed entries with a safe address.
    return parsed.filter(
      (l): l is CustomQuickLink =>
        typeof l?.id === 'string' &&
        typeof l?.label === 'string' &&
        typeof l?.url === 'string' &&
        (/^https?:\/\//i.test(l.url) || (l.url.startsWith('/') && !l.url.startsWith('//'))),
    );
  } catch {
    return [];
  }
}

/** Only http(s) addresses and internal paths become links; anything else is dropped. */
function safeHref(raw: string): { href: string; external: boolean } | null {
  try {
    const parsed = new URL(raw, 'https://internal.invalid');
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.origin === 'https://internal.invalid' && raw.startsWith('/') && !raw.startsWith('//')) {
      // Internal links: plain path characters only, no query or fragment.
      if (!/^\/[A-Za-z0-9._~\-/]*$/.test(parsed.pathname)) return null;
      return { href: parsed.pathname, external: false };
    }
    if (!/^https?:\/\//i.test(raw)) return null;
    // Fixed scheme prefix plus the parsed parts: nothing else from the stored text survives.
    const scheme = parsed.protocol === 'http:' ? 'http://' : 'https://';
    return { href: scheme + parsed.host + parsed.pathname + parsed.search + parsed.hash, external: true };
  } catch {
    return null;
  }
}

const inputStyle = { padding: 'var(--space-2) var(--space-3)', fontSize: 'var(--text-sm)' } as const;

export function QuickActions({
  studyId,
  protocolCount,
  launchingTest,
  onLaunchTest,
}: {
  studyId: string;
  protocolCount: number;
  launchingTest: boolean;
  onLaunchTest: () => void;
}) {
  const { toast } = useFeedback();
  const [links, setLinks] = useState<CustomQuickLink[]>(loadLinks);
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');

  const persist = (next: CustomQuickLink[]) => {
    setLinks(next);
    try {
      localStorage.setItem(CUSTOM_LINKS_KEY, JSON.stringify(next));
    } catch {
      // storage unavailable: keep the in-memory list
    }
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const name = label.trim();
    let target = url.trim();
    if (!name || !target) return;
    if (/^(javascript|data|vbscript):/i.test(target) || target.startsWith('//')) {
      toast('Only http(s) URLs or internal /paths are allowed.', 'error');
      return;
    }
    if (!target.startsWith('/') && !/^https?:\/\//i.test(target)) target = `https://${target}`;
    persist([...links, { id: `${Date.now()}`, label: name, url: target }]);
    setLabel('');
    setUrl('');
    toast(`Added "${name}" to Quick Actions`, 'success');
  };

  return (
    <div className={`bento-card ${styles.quickActionsCard}`}>
      <div className={styles.cardTopMeta} style={{ marginBottom: 'var(--space-3)' }}>
        <h3 style={{ margin: 0, fontSize: 'var(--text-base)' }}>Quick Actions</h3>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="btn"
          style={{ padding: 'var(--space-1) var(--space-3)', fontSize: 'var(--text-xs)' }}
          aria-expanded={editing}
        >
          <Pencil size={12} />
          <span>{editing ? 'Done' : 'Edit'}</span>
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
        <Link href="/surveys/create" className="btn">
          <Plus size={15} />{' '}New survey
        </Link>
        <Link href="/participants" className="btn">
          <Plus size={15} />{' '}Invite (QR poster)
        </Link>
        <button type="button" onClick={onLaunchTest} disabled={launchingTest} className="btn">
          <Smartphone size={15} />{' '}Try as participant
        </button>
        <Link href={`/protocols/${studyId}`} className="btn">
          Study Schedule ({protocolCount})
        </Link>

        {links.map((link) => {
          const target = safeHref(link.url);
          if (!target) return null;
          return (
          <span key={link.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-1)' }}>
            {target.external ? (
              <a href={target.href} target="_blank" rel="noopener noreferrer" className="btn">
                <ExternalLink size={13} />
                <span>{link.label}</span>
              </a>
            ) : (
              <Link href={target.href} className="btn">
                <ArrowUpRight size={14} />
                <span>{link.label}</span>
              </Link>
            )}
            {editing && (
              <Tooltip label={`Remove ${link.label}`}>
                <button
                  type="button"
                  onClick={() => persist(links.filter((l) => l.id !== link.id))}
                  aria-label={`Remove ${link.label}`}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 'var(--radius-full)',
                    border: '1px solid var(--surface-border)',
                    background: 'var(--danger-bg)',
                    color: 'var(--danger)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={12} />
                </button>
              </Tooltip>
            )}
          </span>
          );
        })}
      </div>

      {editing && (
        <form
          className="fade-in"
          onSubmit={add}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 'var(--space-2)',
            marginTop: 'var(--space-3)',
            paddingTop: 'var(--space-3)',
            borderTop: '1px solid var(--surface-border)',
          }}
        >
          <input type="text" placeholder="Label (e.g. REDCap)" value={label} onChange={(e) => setLabel(e.target.value)} className="ema-input" style={{ flex: '1 1 120px', ...inputStyle }} required />
          <input type="text" placeholder="URL (https://... or /export)" value={url} onChange={(e) => setUrl(e.target.value)} className="ema-input" style={{ flex: '1.4 1 160px', ...inputStyle }} required />
          <button type="submit" className="btn btn-primary" style={inputStyle}>
            <Plus size={14} />{' '}Add
          </button>
        </form>
      )}
    </div>
  );
}
