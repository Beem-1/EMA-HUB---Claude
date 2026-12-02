'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled dashboard error:', error);
  }, [error]);

  return (
    <div
      role="alert"
      style={{
        minHeight: '60vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
      }}
    >
      <div
        className="card"
        style={{
          maxWidth: 480,
          width: '100%',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: '9999px',
            background: 'var(--danger-bg)',
            color: 'var(--danger)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AlertTriangle size={24} aria-hidden="true" />
        </div>
        <h1 style={{ fontSize: '1.35rem', margin: 0 }}>Something went wrong</h1>
        <p style={{ color: 'var(--foreground-muted)', margin: 0, fontSize: '0.92rem' }}>
          {error.message || 'An unexpected error occurred while rendering this view.'}
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center', marginTop: '0.5rem' }}>
          <button type="button" className="btn-primary" onClick={reset}>
            <RotateCcw size={16} aria-hidden="true" /> Try again
          </button>
          <Link href="/" className="btn-secondary">
            <Home size={16} aria-hidden="true" /> Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
