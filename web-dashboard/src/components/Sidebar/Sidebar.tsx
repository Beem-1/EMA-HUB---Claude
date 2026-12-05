'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LogOut,
  Copy,
  Check,
  Sun,
  Moon,
  Monitor,
  AlertTriangle,
  HelpCircle,
  Settings,
  X,
  ArrowUpRight,
  SlidersHorizontal,
  Bell,
  History,
  User,
  Search,
  ChevronDown,
  ChevronRight,
  Download,
  ShieldCheck,
  UserCheck,
  LayoutDashboard,
  FolderKanban,
  ClipboardList,
  Users,
  MessageSquare,
} from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';
import BrandMark from '@/components/BrandMark/BrandMark';
import { useFeedback } from '@/components/UI/FeedbackProvider';
import HelpCenter from './HelpCenter';
import { useUnreadMessages } from '@/components/Messaging/useUnreadMessages';
import { ButtonStatusLabel } from '@/components/UI/Button';
import { SegmentedControl } from '@/components/UI/SegmentedControl';
import { Switch } from '@/components/UI/Switch';
import { PopoverRoot, PopoverTrigger, PopoverContent, PopoverClose } from '@/components/UI/Popover';
import { MenuRoot, MenuTrigger, MenuContent, MenuItem } from '@/components/UI/ActionMenu';
import { SelectField } from '@/components/UI/SelectField';
import { Tooltip } from '@/components/UI/Tooltip';
import { CommandPalette, triggerCommandPalette } from '@/components/UI/CommandPalette';
import { brand } from '@/config/brand';
import {
  DEFAULT_SETTINGS,
  TIMEZONE_OPTIONS,
  applyVisualSettings,
  loadResearcherSettings,
  saveResearcherSettings,
  type ResearcherSettings,
} from '@/utils/userSettings';
import styles from './Sidebar.module.css';

const primaryNavItems = [
  { href: '/', label: 'Overview' },
  { href: '/protocols', label: 'Studies' },
  { href: '/surveys', label: 'Surveys' },
  { href: '/participants', label: 'Participants' },
  { href: '/chat', label: 'Messages' },
];

const governanceNavItems = [
  { href: '/export', label: 'Data Export', icon: Download },
  { href: '/activity', label: 'Activity Log', icon: History },
  { href: '/compliance', label: 'IT & GDPR Pack', icon: ShieldCheck },
];

const navIcons: Record<string, typeof Download> = {
  '/': LayoutDashboard,
  '/protocols': FolderKanban,
  '/surveys': ClipboardList,
  '/participants': Users,
  '/chat': MessageSquare,
};

function getBreadcrumbs(pathname: string | null): { label: string; href?: string }[] | null {
  if (!pathname) return null;
  if (pathname.startsWith('/protocols/')) {
    return [
      { label: 'Studies', href: '/protocols' },
      { label: 'Study Settings' },
    ];
  }
  if (pathname === '/surveys/create') {
    return [
      { label: 'Surveys', href: '/surveys' },
      { label: 'Create Survey' },
    ];
  }
  if (pathname.startsWith('/surveys/') && pathname.endsWith('/edit')) {
    const id = pathname.split('/')[2];
    return [
      { label: 'Surveys', href: '/surveys' },
      { label: 'Survey', href: `/surveys/${id}` },
      { label: 'Edit Survey' },
    ];
  }
  if (pathname.startsWith('/surveys/')) {
    return [
      { label: 'Surveys', href: '/surveys' },
      { label: 'Survey' },
    ];
  }
  if (pathname === '/schedules') {
    return [
      { label: 'Surveys', href: '/surveys' },
      { label: 'All sends' },
    ];
  }
  return null;
}

// Same width as the shell grid in globals.css.
const WIDE_QUERY = '(min-width: 1024px) and (min-height: 480px)';

function subscribeToWidth(onChange: () => void) {
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

export default function Sidebar() {
  // Wide windows get a left sidebar, narrow ones keep the pill bar under the header.
  const isWide = useSyncExternalStore(
    subscribeToWidth,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false
  );
  const pathname = usePathname();
  const router = useRouter();
  const [openSafetyAlerts, setOpenSafetyAlerts] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [settings, setSettings] = useState<ResearcherSettings>(() =>
    typeof window !== 'undefined' ? loadResearcherSettings() : DEFAULT_SETTINGS
  );
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default'
  );
  const [helpOpen, setHelpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const navRef = useRef<HTMLElement>(null);
  const [pillRect, setPillRect] = useState<{ left: number; width: number; visible: boolean }>({
    left: 0,
    width: 0,
    visible: false,
  });

  const { activeStudy, setActiveStudy, studies, error, retry } = useStudy();
  const { toast } = useFeedback();

  // Scroll edge effect: subtle border + shadow only when content scrolls underneath
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    applyVisualSettings(settings);
  }, [settings]);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (!cancelled) setUserEmail(data.user?.email || null);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (settings.theme !== 'system' || typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyVisualSettings(settings);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings]);

  const updateSetting = <K extends keyof ResearcherSettings>(key: K, value: ResearcherSettings[K]) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      saveResearcherSettings(next);
      applyVisualSettings(next);
      return next;
    });
  };

  const requestDesktopNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast('Browser notifications are not supported on this device.', 'info');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      toast('Desktop alerts enabled for incoming participant messages.', 'success');
    } else if (perm === 'denied') {
      toast('Notifications are blocked in your browser settings.', 'info');
    }
  };

  const activeStudyId = activeStudy?.id ?? null;
  const unreadCount = useUnreadMessages(activeStudyId).count ?? 0;

  // Measure active pill for compositor-only sliding indicator
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const activeEl = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (!activeEl) {
      setPillRect((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    setPillRect({
      left: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      visible: true,
    });
    activeEl.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pathname, unreadCount, openSafetyAlerts, isWide]);

  useEffect(() => {
    let cancelled = false;
    async function fetchSafetyAlerts() {
      if (!activeStudyId) {
        if (!cancelled) setOpenSafetyAlerts(0);
        return;
      }
      const { count } = await supabase
        .from('safety_alerts')
        .select('*', { count: 'exact', head: true })
        .eq('study_id', activeStudyId)
        .eq('status', 'open');
      if (!cancelled && count !== null) setOpenSafetyAlerts(count);
    }

    fetchSafetyAlerts();
    const timer = activeStudyId ? setInterval(fetchSafetyAlerts, 10000) : null;
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [activeStudyId, pathname]);

  const handleCopyClinicCode = async () => {
    if (!activeStudy?.clinic_code) return;
    try {
      await navigator.clipboard.writeText(activeStudy.clinic_code);
      setCopiedCode(true);
      toast(`Copied study join code ${activeStudy.clinic_code}`, 'success');
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      toast(`Study join code: ${activeStudy.clinic_code}`, 'info');
    }
  };

  const handleSignOut = async () => {
    setAccountOpen(false);
    await supabase.auth.signOut();
  };

  const handleSwitchProfile = async () => {
    setAccountOpen(false);
    await supabase.auth.signOut();
    router.push('/');
  };

  const studyOptions = useMemo(
    () => [
      { value: '__none__', label: '— No study selected —' },
      ...studies.map((s) => ({ value: s.id, label: s.name })),
    ],
    [studies]
  );

  const isGovernanceActive = governanceNavItems.some((item) => pathname?.startsWith(item.href));
  const activeGovItem = governanceNavItems.find((item) => pathname?.startsWith(item.href));
  const breadcrumbs = getBreadcrumbs(pathname);

  const renderNavLink = (
    item: { href: string; label: string; icon?: typeof Download },
    className: string,
    activeClassName: string
  ) => {
    const isActive =
      pathname === item.href ||
      (item.href !== '/' && pathname?.startsWith(item.href)) ||
      // The queue of all sends belongs under Surveys.
      (item.href === '/surveys' && pathname === '/schedules');
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={isActive ? 'page' : undefined}
        className={`${className} ${isActive ? activeClassName : ''}`}
      >
        {Icon && <Icon size={17} aria-hidden="true" />}
        <span className={styles.navLabel}>{item.label}</span>
        {item.href === '/participants' && openSafetyAlerts > 0 && (
          <span
            title={`${openSafetyAlerts} open clinical safety alert${openSafetyAlerts === 1 ? '' : 's'}`}
            className={styles.alertCountBadge}
          >
            <AlertTriangle size={13} />
            <span>{openSafetyAlerts}</span>
          </span>
        )}
        {item.href === '/chat' && settings.showUnreadBadge && unreadCount > 0 && (
          <span className={styles.unreadDot} title={`${unreadCount} unread`}>
            <span className="sr-only">{unreadCount} unread</span>
          </span>
        )}
      </Link>
    );
  };

  const brandLink = (
    <Link href="/" className={styles.brandLink}>
      <BrandMark size={30} />
      <span className={styles.brandName}>{brand.appName}</span>
    </Link>
  );

  const breadcrumbBar = breadcrumbs && (
    <div className={styles.breadcrumbBar} aria-label="Breadcrumb">
      {breadcrumbs.map((crumb, idx) => (
        <span key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-1)' }}>
          {idx > 0 && <ChevronRight size={12} aria-hidden="true" />}
          {crumb.href ? (
            <Link href={crumb.href} className={styles.breadcrumbLink}>
              {crumb.label}
            </Link>
          ) : (
            <span className={styles.breadcrumbCurrent}>{crumb.label}</span>
          )}
        </span>
      ))}
    </div>
  );

  return (
    <>
      {isWide && (
        <aside className={styles.rail}>
          <nav className={styles.railNav} aria-label="Primary">
            {primaryNavItems.map((item) =>
              renderNavLink({ ...item, icon: navIcons[item.href] }, styles.railLink, styles.railLinkActive)
            )}
            <span className={styles.railDivider}>
              <span className={styles.railSection}>Governance</span>
            </span>
            {governanceNavItems.map((item) => renderNavLink(item, styles.railLink, styles.railLinkActive))}
          </nav>
        </aside>
      )}

      <header className={`${styles.shellHeader} ${scrolled ? styles.shellHeaderScrolled : ''}`}>
        <div className={styles.headerInner}>
          <div className={styles.topRow}>
            {/* Brand Identity + Study Context Selector Pill */}
            <div className={styles.brandCluster}>
              {brandLink}

              {studies.length > 0 && (
                <div className={styles.studySelectorPill}>
                  <div className={styles.studySelectWrap}>
                    <SelectField
                      ariaLabel="Active study"
                      variant="pill"
                      value={activeStudy?.id || '__none__'}
                      onValueChange={(val) => {
                        const s = studies.find((st) => st.id === val);
                        setActiveStudy(s || null);
                      }}
                      options={studyOptions}
                    />
                  </div>
                  {activeStudy?.clinic_code && (
                    <Tooltip label="Copy participant join code">
                      <button
                        type="button"
                        onClick={handleCopyClinicCode}
                        className={styles.clinicCodeBtn}
                        aria-label="Copy participant join code"
                      >
                        <ButtonStatusLabel
                          active={copiedCode}
                          minWidth="74px"
                          idle={
                            <>
                              <span>{activeStudy.clinic_code}</span>
                              <Copy size={12} aria-hidden="true" />
                            </>
                          }
                          done={
                            <>
                              <span>Copied</span>
                              <Check size={12} aria-hidden="true" />
                            </>
                          }
                        />
                      </button>
                    </Tooltip>
                  )}
                </div>
              )}
            </div>

            {isWide && breadcrumbBar}

            {/* Right Utility Actions: ⌘K + Help + Settings + Log Out */}
            <div className={styles.actionsCluster}>
              <Tooltip label="Quick jump & actions (⌘K)">
                <button
                  type="button"
                  onClick={triggerCommandPalette}
                  className={styles.cmdBtn}
                  aria-label="Open command menu"
                >
                  <Search size={14} aria-hidden="true" />
                  <span className={styles.cmdLabel}>Search</span>
                  <kbd className={styles.cmdKbd}>⌘K</kbd>
                </button>
              </Tooltip>

              {/* Help (?) Popover */}
              <PopoverRoot open={helpOpen} onOpenChange={setHelpOpen}>
                <Tooltip label="Help & guides">
                  <PopoverTrigger
                    className={styles.iconPill}
                    aria-label="Help and guides"
                  >
                    <HelpCircle size={17} />
                  </PopoverTrigger>
                </Tooltip>
                <PopoverContent side="bottom" align="end" ariaLabel="Help and guides">
                  <HelpCenter pathname={pathname} onClose={() => setHelpOpen(false)} />
                </PopoverContent>
              </PopoverRoot>

              {/* Settings (⚙) Popover */}
              <PopoverRoot open={settingsOpen} onOpenChange={setSettingsOpen}>
                <Tooltip label="Appearance & researcher settings">
                  <PopoverTrigger className={styles.iconPill} aria-label="Settings">
                    <Settings size={16} />
                  </PopoverTrigger>
                </Tooltip>
                <PopoverContent side="bottom" align="end" ariaLabel="Settings">
                  <div className={styles.settingsPopoverBody}>
                    <div className={styles.popoverHeader}>
                      <div className={styles.popoverTitleRow}>
                        <Settings size={15} style={{ color: 'var(--accent-sage-deep)' }} />
                        <strong>Settings</strong>
                      </div>
                      <PopoverClose className={styles.popoverClose} aria-label="Close settings">
                        <X size={15} />
                      </PopoverClose>
                    </div>

                    <div className={styles.settingsScroll}>
                      <div className={styles.settingsGroup}>
                        <span className={styles.settingsLabel}>Appearance</span>
                        <SegmentedControl
                          ariaLabel="Color theme"
                          fullWidth
                          value={settings.theme}
                          onChange={(t) => updateSetting('theme', t)}
                          options={[
                            { value: 'light', label: 'Light', icon: <Sun size={13} /> },
                            { value: 'dark', label: 'Dark', icon: <Moon size={13} /> },
                            { value: 'system', label: 'System', icon: <Monitor size={13} /> },
                          ]}
                        />
                        <SegmentedControl
                          ariaLabel="Layout density"
                          fullWidth
                          value={settings.density}
                          onChange={(d) => updateSetting('density', d)}
                          options={[
                            { value: 'comfortable', label: 'Comfortable' },
                            { value: 'compact', label: 'Compact' },
                          ]}
                        />
                      </div>

                      <div className={styles.settingsGroup}>
                        <span className={styles.settingsLabel}>Research &amp; Timezone</span>
                        <SelectField
                          ariaLabel="Study display timezone"
                          value={settings.timezone}
                          onValueChange={(tz) => {
                            updateSetting('timezone', tz);
                            toast(`Display timezone set to ${tz}`, 'info');
                          }}
                          options={TIMEZONE_OPTIONS}
                        />

                        <div className={styles.settingsInlineRow}>
                          <span className={styles.settingsRowText}>Clock format</span>
                          <SegmentedControl
                            ariaLabel="Clock format"
                            size="sm"
                            value={settings.timeFormat}
                            onChange={(fmt) => updateSetting('timeFormat', fmt)}
                            options={[
                              { value: '24h', label: '24h' },
                              { value: '12h', label: '12h' },
                            ]}
                          />
                        </div>

                        <label className={styles.settingsToggleRow}>
                          <span className={styles.settingsRowText}>Exclude test accounts from exports</span>
                          <Switch
                            ariaLabel="Exclude test accounts from exports"
                            checked={settings.excludeTestByDefault}
                            onCheckedChange={(checked) => updateSetting('excludeTestByDefault', checked)}
                          />
                        </label>
                      </div>

                      <div className={styles.settingsGroup}>
                        <span className={styles.settingsLabel}>Notifications</span>
                        <label className={styles.settingsToggleRow}>
                          <span className={styles.settingsRowText}>Show unread message badge</span>
                          <Switch
                            ariaLabel="Show unread message badge"
                            checked={settings.showUnreadBadge}
                            onCheckedChange={(checked) => updateSetting('showUnreadBadge', checked)}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={requestDesktopNotifications}
                          className={styles.settingsActionBtn}
                        >
                          <Bell size={14} />
                          <span>
                            {notifPermission === 'granted'
                              ? 'Desktop alerts enabled'
                              : notifPermission === 'denied'
                              ? 'Desktop alerts blocked'
                              : 'Enable desktop alerts'}
                          </span>
                        </button>
                      </div>

                      <div className={styles.settingsGroup}>
                        <span className={styles.settingsLabel}>Account &amp; Study</span>
                        {userEmail && (
                          <div className={styles.accountBadge}>
                            <User size={13} style={{ flexShrink: 0, opacity: 0.7 }} />
                            <span className={styles.accountEmail}>{userEmail}</span>
                          </div>
                        )}
                        {activeStudy && (
                          <Link
                            href={`/protocols/${activeStudy.id}?tab=texts`}
                            onClick={() => setSettingsOpen(false)}
                            className={styles.settingsLink}
                          >
                            <SlidersHorizontal size={14} />
                            <span>Study Settings &amp; Consent</span>
                            <ArrowUpRight size={13} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                          </Link>
                        )}
                        <Link
                          href="/activity"
                          onClick={() => setSettingsOpen(false)}
                          className={styles.settingsLink}
                        >
                          <History size={14} />
                          <span>Audit &amp; Activity Log</span>
                          <ArrowUpRight size={13} style={{ marginLeft: 'auto', opacity: 0.55 }} />
                        </Link>
                      </div>
                    </div>
                  </div>
                </PopoverContent>
              </PopoverRoot>

              <PopoverRoot open={accountOpen} onOpenChange={setAccountOpen}>
                <Tooltip label="Account & session options">
                  <PopoverTrigger className={styles.logoutPill} aria-label="Account and log out">
                    <span className={styles.logoutLabel}>Log Out</span>
                    <LogOut size={15} />
                  </PopoverTrigger>
                </Tooltip>
                <PopoverContent side="bottom" align="end" ariaLabel="Account options">
                  <div className={styles.accountPopoverBody}>
                    <div className={styles.accountHeader}>
                      <span className={styles.accountAvatar} aria-hidden="true">
                        <User size={16} />
                      </span>
                      <div className={styles.accountMeta}>
                        <div className={styles.accountStatus}>Signed in</div>
                        <div className={styles.accountEmailTitle}>
                          {userEmail || 'Researcher Session'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleSwitchProfile}
                      className={styles.accountActionBtn}
                    >
                      <span className={styles.accountActionTop}>
                        <UserCheck size={14} style={{ color: 'var(--accent-sage-deep)' }} />
                        <span>Change Profile / Switch Account</span>
                      </span>
                      <span className={styles.accountActionSub}>
                        Sign in with a different institutional account
                      </span>
                    </button>

                    <div className={styles.accountDivider} role="separator" />

                    <button
                      type="button"
                      onClick={handleSignOut}
                      className={styles.terracottaLogoutBtn}
                    >
                      <LogOut size={15} />
                      <span>Log Out</span>
                    </button>
                  </div>
                </PopoverContent>
              </PopoverRoot>
            </div>
          </div>

          {/* Primary Frosted Pill Navigation + Governance Overflow Menu */}
          {!isWide && (
            <div className={styles.navRow}>
              <nav ref={navRef} className={styles.pillNav} aria-label="Primary">
                <span
                  aria-hidden="true"
                  className={styles.activeSlidePill}
                  style={{
                    width: `${pillRect.width}px`,
                    transform: `translateX(${pillRect.left}px)`,
                    opacity: pillRect.visible ? 1 : 0,
                  }}
                />
                {primaryNavItems.map((item) => renderNavLink(item, styles.navPill, styles.navPillActive))}

                {/* Governance Overflow Menu (Data Export, Activity Log, IT & GDPR Pack) */}
                <MenuRoot>
                  <MenuTrigger
                    className={`${styles.govTrigger} ${isGovernanceActive ? styles.govTriggerActive : ''}`}
                  >
                    <span>{activeGovItem ? activeGovItem.label : 'Governance'}</span>
                    <ChevronDown size={14} aria-hidden="true" />
                  </MenuTrigger>
                  <MenuContent side="bottom" align="end">
                    {governanceNavItems.map((item) => {
                      const Icon = item.icon;
                      const active = pathname?.startsWith(item.href);
                      return (
                        <MenuItem
                          key={item.href}
                          active={active}
                          onClick={() => router.push(item.href)}
                        >
                          <Icon size={15} />
                          <span>{item.label}</span>
                        </MenuItem>
                      );
                    })}
                  </MenuContent>
                </MenuRoot>
              </nav>

              {breadcrumbBar}
            </div>
          )}

          {error && (
            <div role="alert" className={styles.errorBanner}>
              <AlertTriangle size={16} />
              <span>{error}</span>
              <button type="button" onClick={retry} className="btn btn-sm">
                Try again
              </button>
            </div>
          )}
        </div>
      </header>

      <CommandPalette />
    </>
  );
}
