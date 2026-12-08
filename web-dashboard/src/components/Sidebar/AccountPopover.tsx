'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, User, UserCheck } from 'lucide-react';
import { signOutOnThisDevice } from '@/utils/session';
import { PopoverRoot, PopoverTrigger, PopoverContent } from '@/components/UI/Popover';
import { Tooltip } from '@/components/UI/Tooltip';
import styles from './Sidebar.module.css';

import { tx } from '@/utils/i18n';
export function AccountPopover({ userEmail }: { userEmail: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const signOut = async (thenHome: boolean) => {
    setOpen(false);
    await signOutOnThisDevice();
    if (thenHome) router.push('/');
  };

  return (
    <PopoverRoot open={open} onOpenChange={setOpen}>
                <Tooltip label={tx("Account & session options")}>
                  <PopoverTrigger className={styles.logoutPill} aria-label={tx("Account and sign out")}>
                    <span className={styles.logoutLabel}>{tx("Sign out")}</span>
                    <LogOut size={15} />
                  </PopoverTrigger>
                </Tooltip>
                <PopoverContent side="bottom" align="end" ariaLabel={tx("Account options")}>
                  <div className={styles.accountPopoverBody}>
                    <div className={styles.accountHeader}>
                      <span className={styles.accountAvatar} aria-hidden="true">
                        <User size={16} />
                      </span>
                      <div className={styles.accountMeta}>
                        <div className={styles.accountStatus}>{tx("Signed in")}</div>
                        <div className={styles.accountEmailTitle}>
                          {userEmail || tx("Researcher Session")}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => signOut(true)}
                      className={styles.accountActionBtn}
                    >
                      <span className={styles.accountActionTop}>
                        <UserCheck size={14} style={{ color: 'var(--accent-sage-deep)' }} />
                        <span>{tx("Change Profile / Switch Account")}</span>
                      </span>
                      <span className={styles.accountActionSub}>
                        {tx("Sign in with a different institutional account")}
                      </span>
                    </button>

                    <div className={styles.accountDivider} role="separator" />

                    <button
                      type="button"
                      onClick={() => signOut(false)}
                      className={styles.terracottaLogoutBtn}
                    >
                      <LogOut size={15} />
                      <span>{tx("Sign out")}</span>
                    </button>
                  </div>
                </PopoverContent>
    </PopoverRoot>
  );
}
