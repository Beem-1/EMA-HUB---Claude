import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import Sidebar from '@/components/Sidebar/Sidebar';
import AuthGate from '@/components/AuthGate/AuthGate';
import { StudyProvider } from '@/components/StudyContext/StudyContext';
import { FeedbackProvider } from '@/components/UI/FeedbackProvider';
import { PageHelpProvider } from '@/components/UI/PageHelpContext';
import { ClientProviders } from '@/components/UI/ClientProviders';
import { DisplayTimeBoundary } from '@/components/UI/DisplayTimeBoundary';
import { LanguageBoundary } from '@/components/UI/LanguageBoundary';
import { SkipLink } from '@/components/UI/SkipLink';
import { brand } from '@/config/brand';
import './globals.css';

export const metadata: Metadata = {
  title: `${brand.appName} — ${brand.organizationName}`,
  description: 'Institutional Ecological Momentary Assessment Researcher Workspace',
};

export const viewport: Viewport = {
  colorScheme: 'light dark',
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

const THEME_INIT_SCRIPT = `(function(){try{var raw=localStorage.getItem('ema_researcher_settings_v1');var s=raw?JSON.parse(raw):null;var t=s&&s.theme;if(!t){var leg=localStorage.getItem('ema_theme');if(leg==='dark'||leg==='light')t=leg;}var resolved=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';document.documentElement.setAttribute('data-theme',resolved);document.documentElement.setAttribute('data-density',(s&&s.density)==='compact'?'compact':'comfortable');}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Set per request by src/proxy.ts (Content-Security-Policy nonce).
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Browsers hide a script's nonce after load, so React would see it as changed. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ClientProviders>
          <LanguageBoundary>
          <FeedbackProvider>
            <AuthGate>
              <StudyProvider>
                <PageHelpProvider>
                  <div id="app-shell-frame">
                    <SkipLink />
                    <Sidebar />
                    <main id="main-content" tabIndex={-1}>
                      <DisplayTimeBoundary>{children}</DisplayTimeBoundary>
                    </main>
                  </div>
                </PageHelpProvider>
              </StudyProvider>
            </AuthGate>
          </FeedbackProvider>
          </LanguageBoundary>
        </ClientProviders>
      </body>
    </html>
  );
}
