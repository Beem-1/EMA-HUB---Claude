'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Users, ClipboardList, MessageSquare, Calendar, BookOpen, Download } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { useStudy } from '@/components/StudyContext/StudyContext';
import styles from './Sidebar.module.css';

const navItems = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/protocols', label: 'Protocols', icon: BookOpen },
  { href: '/surveys', label: 'Surveys', icon: ClipboardList },
  { href: '/participants', label: 'Participants', icon: Users },
  { href: '/chat', label: 'Chat', icon: MessageSquare },
  { href: '/schedules', label: 'Schedules', icon: Calendar },
  { href: '/export', label: 'Export', icon: Download },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);
  const { activeStudy, setActiveStudy, studies, error, retry } = useStudy();

  useEffect(() => {
    async function fetchUnread() {
      const { count } = await supabase
        .from('chat_messages')
        .select('*', { count: 'exact', head: true })
        .eq('sender_type', 'participant')
        .eq('is_read', false);
        
      if (count !== null) setUnreadCount(count);
    }
    
    fetchUnread();

    const channel = supabase
      .channel('global_unread')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_messages', filter: "sender_type=eq.participant" },
        () => fetchUnread() // refresh count on any insert/update
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return (
    <aside className={`${styles.sidebar} glass`}>
      <div className={styles.logo}>
        <div style={{ width: '24px', height: '24px', background: 'var(--primary)', borderRadius: '6px' }} />
        EMA Hub
      </div>
      
      {/* A database that cannot be reached used to look exactly like a study
          with no data: the selector simply did not render and every page sat
          empty. Say which it is, and offer a retry that does not need a
          reload. */}
      {error && (
        <div
          role="alert"
          style={{
            margin: '0 1.5rem 1.5rem',
            padding: '0.75rem',
            borderRadius: 'var(--radius-md)',
            background: 'rgba(168, 87, 77, 0.12)',
            border: '1px solid rgba(168, 87, 77, 0.4)',
            fontSize: '0.8rem',
            lineHeight: 1.45,
          }}
        >
          <div>{error}</div>
          <button
            onClick={retry}
            style={{
              marginTop: '0.5rem',
              padding: '0.3rem 0.7rem',
              borderRadius: 'var(--radius-md)',
              background: 'transparent',
              border: '1px solid currentColor',
              color: 'inherit',
              cursor: 'pointer',
              fontSize: '0.75rem',
            }}
          >
            Try again
          </button>
        </div>
      )}

      {studies.length > 0 && (
        <div style={{ padding: '0 1.5rem', marginBottom: '1.5rem' }}>
          <label style={{ fontSize: '0.75rem', opacity: 0.6, display: 'block', marginBottom: '0.25rem' }}>Active Protocol Context:</label>
          <select 
            value={activeStudy?.id || ''} 
            onChange={(e) => {
              const s = studies.find(s => s.id === e.target.value);
              setActiveStudy(s || null);
            }}
            style={{ width: '100%', padding: '0.5rem', borderRadius: 'var(--radius-md)', background: 'var(--surface)', border: '1px solid var(--surface-border)', color: 'var(--foreground)' }}
          >
            {studies.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      )}
      
      <nav className={styles.nav}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || (item.href !== '/' && pathname?.startsWith(item.href));
          
          return (
            <Link 
              key={item.href} 
              href={item.href}
              className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
            >
              <Icon size={20} />
              {item.label}
              {item.href === '/chat' && unreadCount > 0 && (
                <span className={styles.badge}>{unreadCount}</span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className={styles.footer}>
        EMA Study Platform v0.1
      </div>
    </aside>
  );
}
