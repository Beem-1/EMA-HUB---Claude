'use client';

import { tx } from '@/utils/i18n';

export function SkipLink() {
  return (
    <a href="#main-content" className="skip-link">
      {tx('Skip to main content')}
    </a>
  );
}
