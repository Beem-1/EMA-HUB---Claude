import type { Metadata, Viewport } from 'next';
import Sidebar from '@/components/Sidebar/Sidebar';
import AuthGate from '@/components/AuthGate/AuthGate';
import { StudyProvider } from '@/components/StudyContext/StudyContext';
import { FeedbackProvider } from '@/components/UI/FeedbackProvider';
import { PageHelpProvider } from '@/components/UI/PageHelpContext';
import { ClientProviders } from '@/components/UI/ClientProviders';
import { DisplayTimeBoundary } from '@/components/UI/DisplayTimeBoundary';
import { brand } from '@/config/brand';
import './globals.css';

export const metadata: Metadata = {
  title: `${brand.appName} — ${brand.organizationName}`,
  description: 'Institutional Ecological Momentary Assessment Researcher Workspace',
};

export const viewport: Viewport = {
  colorScheme: 'light dark',
};

const THEME_INIT_SCRIPT = `(function(){try{var raw=localStorage.getItem('ema_researcher_settings_v1');var s=raw?JSON.parse(raw):null;var t=s&&s.theme;if(!t){var leg=localStorage.getItem('ema_theme');if(leg==='dark'||leg==='light')t=leg;}var resolved=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';document.documentElement.setAttribute('data-theme',resolved);document.documentElement.setAttribute('data-density',(s&&s.density)==='compact'?'compact':'comfortable');}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ClientProviders>
          <FeedbackProvider>
            <AuthGate>
              <StudyProvider>
                <PageHelpProvider>
                  <div id="app-shell-frame" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
                    <a href="#main-content" className="skip-link">
                      Skip to main content
                    </a>
                    <Sidebar />
                    <main
                      id="main-content"
                      tabIndex={-1}
                      style={{
                        flex: 1,
                        width: '100%',
                        maxWidth: '1380px',
                        margin: '0 auto',
                        padding: 'var(--space-6) var(--space-7) var(--space-12)',
                        minWidth: 0,
                      }}
                    >
                      <DisplayTimeBoundary>{children}</DisplayTimeBoundary>
                    </main>
                  </div>
                </PageHelpProvider>
              </StudyProvider>
            </AuthGate>
          </FeedbackProvider>
        </ClientProviders>
      </body>
    </html>
  );
}
