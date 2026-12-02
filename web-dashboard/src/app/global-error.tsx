'use client';

// global-error replaces the root layout, so load the brand fonts/tokens explicitly.
import './globals.css';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: "var(--font-sans, 'Red Hat Text'), system-ui, -apple-system, sans-serif",
          background: '#EEF1EA',
          color: '#0F0F0F',
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2rem',
        }}
      >
        <div
          role="alert"
          style={{
            background: '#FFFFFF',
            borderRadius: '1.5rem',
            padding: '2rem',
            maxWidth: 460,
            width: '100%',
            boxShadow: '0 8px 24px rgba(15,15,15,0.08)',
            textAlign: 'center',
          }}
        >
          <h1 style={{ marginTop: 0, fontSize: '1.4rem' }}>Application Error</h1>
          <p style={{ color: '#555E50', fontSize: '0.92rem' }}>
            {error.message || 'A critical error prevented the application from loading.'}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: '0.75rem',
              padding: '0.7rem 1.4rem',
              borderRadius: '9999px',
              border: 'none',
              background: '#0F0F0F',
              color: '#FFFFFF',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reload application
          </button>
        </div>
      </body>
    </html>
  );
}
