'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Command } from 'cmdk';
import {
  Search,
  LayoutDashboard,
  FlaskConical,
  ClipboardList,
  CalendarClock,
  Users,
  MessageSquare,
  Download,
  History,
  ShieldCheck,
  Copy,
  Sun,
  Moon,
  Monitor,
  Plus,
} from 'lucide-react';
import { useStudy } from '@/components/StudyContext/StudyContext';
import { useFeedback } from './FeedbackProvider';
import {
  applyVisualSettings,
  loadResearcherSettings,
  saveResearcherSettings,
  type ThemePreference,
} from '@/utils/userSettings';
import styles from './CommandPalette.module.css';

import { tx } from '@/utils/i18n';
const OPEN_COMMAND_PALETTE_EVENT = 'ema:open-command-palette';

export function triggerCommandPalette() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT));
  }
}

/**
 * ⌘K / Ctrl+K Command Palette.
 * Zero open/close animation per Emil's 100+/day & keyboard-initiated rule.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { activeStudy, studies, setActiveStudy } = useStudy();
  const { toast } = useFeedback();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    const onCustomOpen = () => setOpen(true);

    document.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onCustomOpen);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onCustomOpen);
    };
  }, [open]);

  if (!open) return null;

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const setTheme = (theme: ThemePreference) => {
    const next = { ...loadResearcherSettings(), theme };
    saveResearcherSettings(next);
    applyVisualSettings(next);
    setOpen(false);
    toast(tx("Appearance set to {theme}", { theme }), 'info');
  };

  const copyJoinCode = async () => {
    if (!activeStudy?.clinic_code) return;
    setOpen(false);
    try {
      await navigator.clipboard.writeText(activeStudy.clinic_code);
      toast(tx("Copied study join code {clinic_code}", { clinic_code: activeStudy.clinic_code }), 'success');
    } catch {
      toast(tx("Study join code: {clinic_code}", { clinic_code: activeStudy.clinic_code }), 'info');
    }
  };

  return (
    <div className={styles.overlay} onClick={() => setOpen(false)}>
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <Command label={tx("Search")}>
          <div className={styles.inputRow}>
            <Search size={16} className={styles.searchIcon} aria-hidden="true" />
            <Command.Input
              autoFocus
              placeholder={tx("Jump to page, switch study, or run action...")}
              className={styles.input}
            />
            <span className={styles.kbdHint}>{tx("ESC")}</span>
          </div>

          <Command.List className={styles.list}>
            <Command.Empty className={styles.empty}>{tx("No matching commands found.")}</Command.Empty>

            <Command.Group>
              <div className={styles.groupHeading}>{tx("Navigation")}</div>
              <Command.Item className={styles.item} onSelect={() => go('/')}>
                <span className={styles.itemLeft}><LayoutDashboard size={15} />{' '}{tx("Overview")}</span>
                <span className={styles.itemMeta}>/</span>
              </Command.Item>
              <Command.Item className={styles.item} onSelect={() => go('/protocols')}>
                <span className={styles.itemLeft}><FlaskConical size={15} />{' '}{tx("Studies")}</span>
                <span className={styles.itemMeta}>{tx("/protocols")}</span>
              </Command.Item>
              <Command.Item className={styles.item} onSelect={() => go('/surveys')}>
                <span className={styles.itemLeft}><ClipboardList size={15} />{' '}{tx("Surveys")}</span>
                <span className={styles.itemMeta}>{tx("/surveys")}</span>
              </Command.Item>
              <Command.Item className={styles.item} onSelect={() => go('/schedules')}>
                <span className={styles.itemLeft}><CalendarClock size={15} />{' '}{tx("All sends (queue)")}</span>
                <span className={styles.itemMeta}>{tx("/schedules")}</span>
              </Command.Item>
              <Command.Item className={styles.item} onSelect={() => go('/participants')}>
                <span className={styles.itemLeft}><Users size={15} />{' '}{tx("Participants & Safety")}</span>
                <span className={styles.itemMeta}>{tx("/participants")}</span>
              </Command.Item>
              <Command.Item className={styles.item} onSelect={() => go('/chat')}>
                <span className={styles.itemLeft}><MessageSquare size={15} />{' '}{tx("Participant Messages")}</span>
                <span className={styles.itemMeta}>{tx("/chat")}</span>
              </Command.Item>
              <Command.Item className={styles.item} onSelect={() => go('/export')}>
                <span className={styles.itemLeft}><Download size={15} />{' '}{tx("Data Export & Codebooks")}</span>
                <span className={styles.itemMeta}>{tx("/export")}</span>
              </Command.Item>
              <Command.Item className={styles.item} onSelect={() => go('/activity')}>
                <span className={styles.itemLeft}><History size={15} />{' '}{tx("Activity Log")}</span>
                <span className={styles.itemMeta}>{tx("/activity")}</span>
              </Command.Item>
              <Command.Item className={styles.item} onSelect={() => go('/compliance')}>
                <span className={styles.itemLeft}><ShieldCheck size={15} />{' '}{tx("IT & GDPR Pack")}</span>
                <span className={styles.itemMeta}>{tx("/compliance")}</span>
              </Command.Item>
            </Command.Group>

            <Command.Group>
              <div className={styles.groupHeading}>{tx("Quick Actions")}</div>
              <Command.Item className={styles.item} onSelect={() => go('/surveys/create')}>
                <span className={styles.itemLeft}><Plus size={15} />{' '}{tx("New survey")}</span>
              </Command.Item>
              {activeStudy?.clinic_code && (
                <Command.Item className={styles.item} onSelect={copyJoinCode}>
                  <span className={styles.itemLeft}><Copy size={15} />{' '}{tx("Copy join code")}</span>
                  <span className={styles.itemMeta}>{activeStudy.clinic_code}</span>
                </Command.Item>
              )}
              <Command.Item className={styles.item} onSelect={() => setTheme('light')}>
                <span className={styles.itemLeft}><Sun size={15} />{' '}{tx("Theme: Light")}</span>
              </Command.Item>
              <Command.Item className={styles.item} onSelect={() => setTheme('dark')}>
                <span className={styles.itemLeft}><Moon size={15} />{' '}{tx("Theme: Dark")}</span>
              </Command.Item>
              <Command.Item className={styles.item} onSelect={() => setTheme('system')}>
                <span className={styles.itemLeft}><Monitor size={15} />{' '}{tx("Theme: Same as system")}</span>
              </Command.Item>
            </Command.Group>

            {studies.length > 0 && (
              <Command.Group>
                <div className={styles.groupHeading}>{tx("Switch Active Study")}</div>
                {studies.map((s) => (
                  <Command.Item
                    key={s.id}
                    className={styles.item}
                    onSelect={() => {
                      setActiveStudy(s);
                      setOpen(false);
                      toast(tx("Switched to {name}", { name: s.name }), 'info');
                    }}
                  >
                    <span className={styles.itemLeft}>{s.name}</span>
                    <span className={styles.itemMeta}>{s.clinic_code}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
