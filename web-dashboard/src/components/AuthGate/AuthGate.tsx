'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/utils/supabase';

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [authenticated, setAuthenticated] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  // 'signin' or 'signup'. A new account sees nothing until a study owner adds
  // it to a team (or it is put on the researcher list to create studies).
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setAuthenticated(true);
      }
      setChecking(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        setAuthenticated(true);
      } else {
        setAuthenticated(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) {
          setError(error.message);
        } else if (data.session) {
          setAuthenticated(true);
        } else {
          setNotice('Check your email and open the confirmation link, then log in here.');
          setMode('signin');
        }
        return;
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setError(error.message);
      } else if (data.session) {
        setAuthenticated(true);
      }
    } catch (err) {
      setError('An error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (checking) return null;

  if (!authenticated) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--background)',
        fontFamily: 'var(--font-geist-sans)',
      }}>
        <form onSubmit={handleSubmit} style={{
          background: 'var(--surface)',
          border: '1px solid var(--surface-border)',
          borderRadius: '16px',
          padding: '3rem',
          width: '100%',
          maxWidth: '400px',
          boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
          textAlign: 'center',
        }}>
          <div style={{
            width: '48px',
            height: '48px',
            background: 'var(--primary)',
            borderRadius: '12px',
            margin: '0 auto 1.5rem',
          }} />
          <h1 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>EMA Hub</h1>
          <p style={{ opacity: 0.6, marginBottom: '2rem', fontSize: '0.9rem' }}>
            {mode === 'signin'
              ? 'Log in with your researcher credentials.'
              : 'Create a researcher account. You will see a study once its owner adds you to the team.'}
          </p>
          {notice && <p style={{ color: 'var(--primary)', fontSize: '0.85rem', margin: '0 0 1rem' }}>{notice}</p>}
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={e => { setEmail(e.target.value); setError(''); }}
            style={{
              width: '100%',
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              border: `1px solid var(--surface-border)`,
              background: 'var(--background)',
              color: 'var(--foreground)',
              fontSize: '1rem',
              fontFamily: 'inherit',
              marginBottom: '1rem',
              boxSizing: 'border-box',
            }}
            autoFocus
          />
          <input
            type="password"
            placeholder="Password"
            minLength={mode === 'signup' ? 10 : undefined}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            value={password}
            onChange={e => { setPassword(e.target.value); setError(''); }}
            style={{
              width: '100%',
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              border: `1px solid ${error ? '#ef4444' : 'var(--surface-border)'}`,
              background: 'var(--background)',
              color: 'var(--foreground)',
              fontSize: '1rem',
              fontFamily: 'inherit',
              marginBottom: '0.5rem',
              boxSizing: 'border-box',
            }}
          />
          {error && <p style={{ color: '#ef4444', fontSize: '0.85rem', margin: '0 0 0.5rem' }}>{error}</p>}
          <button type="submit" disabled={loading} style={{
            width: '100%',
            padding: '0.75rem',
            borderRadius: '8px',
            border: 'none',
            background: loading ? '#94a3b8' : 'var(--primary)',
            color: 'var(--primary-foreground)',
            fontSize: '1rem',
            fontWeight: 600,
            cursor: loading ? 'not-allowed' : 'pointer',
            marginTop: '0.5rem',
          }}>
            {loading ? 'Please wait...' : mode === 'signin' ? 'Log In' : 'Create Account'}
          </button>
          <button
            type="button"
            onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); setNotice(''); }}
            style={{ marginTop: '1rem', background: 'none', border: 'none', color: 'var(--foreground)', opacity: 0.7, cursor: 'pointer', fontSize: '0.85rem', textDecoration: 'underline' }}
          >
            {mode === 'signin' ? 'No account yet? Create one' : 'Already have an account? Log in'}
          </button>
        </form>
      </div>
    );
  }

  return <>{children}</>;
}
