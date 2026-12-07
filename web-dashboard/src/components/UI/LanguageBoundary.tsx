'use client';

import React, { Fragment, useEffect, useSyncExternalStore } from 'react';
import { getLanguage, setLanguage, subscribeLanguage } from '@/utils/i18n';
import { loadResearcherSettings } from '@/utils/userSettings';

const serverSnapshot = () => 'en' as const;

/**
 * Redraws the whole dashboard when the language changes, so no text is left in
 * the old one. The saved language is applied after the first render: the server
 * always renders English, and switching before hydration would not match it.
 */
export function LanguageBoundary({ children }: { children: React.ReactNode }) {
  const language = useSyncExternalStore(subscribeLanguage, getLanguage, serverSnapshot);

  useEffect(() => {
    setLanguage(loadResearcherSettings().language);
  }, []);

  return <Fragment key={language}>{children}</Fragment>;
}
