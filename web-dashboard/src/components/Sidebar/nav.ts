import { Download, History, ShieldCheck, LayoutDashboard, FolderKanban, ClipboardList, Users, MessageSquare } from 'lucide-react';

import { tx } from '@/utils/i18n';
export const primaryNavItems = [
  { href: '/', label: 'Home' },
  { href: '/protocols', label: 'Studies' },
  { href: '/surveys', label: 'Surveys' },
  { href: '/participants', label: 'Participants' },
  { href: '/chat', label: 'Messages' },
];

export const governanceNavItems = [
  { href: '/export', label: 'Data Export', icon: Download },
  { href: '/activity', label: 'Activity Log', icon: History },
  { href: '/compliance', label: 'IT & GDPR Pack', icon: ShieldCheck },
];

export const navIcons: Record<string, typeof Download> = {
  '/': LayoutDashboard,
  '/protocols': FolderKanban,
  '/surveys': ClipboardList,
  '/participants': Users,
  '/chat': MessageSquare,
};

export function getBreadcrumbs(pathname: string | null): { label: string; href?: string }[] | null {
  if (!pathname) return null;
  if (pathname.startsWith('/protocols/')) {
    return [
      { label: tx("Studies"), href: '/protocols' },
      { label: tx("Study Settings") },
    ];
  }
  if (pathname === '/surveys/create') {
    return [
      { label: tx("Surveys"), href: '/surveys' },
      { label: tx("New survey") },
    ];
  }
  if (pathname.startsWith('/surveys/') && pathname.endsWith('/edit')) {
    const id = pathname.split('/')[2];
    return [
      { label: tx("Surveys"), href: '/surveys' },
      { label: tx("Survey"), href: `/surveys/${id}` },
      { label: tx("Edit Survey") },
    ];
  }
  if (pathname.startsWith('/surveys/')) {
    return [
      { label: tx("Surveys"), href: '/surveys' },
      { label: tx("Survey") },
    ];
  }
  if (pathname === '/schedules') {
    return [
      { label: tx("Surveys"), href: '/surveys' },
      { label: tx("All sends") },
    ];
  }
  return null;
}
