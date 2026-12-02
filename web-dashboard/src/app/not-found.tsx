import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';

export default function NotFound() {
  return (
    <div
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
          maxWidth: 440,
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
            background: 'var(--accent-sage-subtle)',
            color: 'var(--accent-sage-deep)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Compass size={24} aria-hidden="true" />
        </div>
        <h1 style={{ fontSize: '1.4rem', margin: 0 }}>Page not found</h1>
        <p style={{ color: 'var(--foreground-muted)', margin: 0, fontSize: '0.92rem' }}>
          The study, survey, or dashboard route you requested does not exist.
        </p>
        <Link href="/" className="btn-primary" style={{ marginTop: '0.5rem' }}>
          <ArrowLeft size={16} aria-hidden="true" /> Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
