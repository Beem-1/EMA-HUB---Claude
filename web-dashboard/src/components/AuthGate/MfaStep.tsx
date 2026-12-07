'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, KeyRound } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import { brand } from '@/config/brand';
import { tx } from '@/utils/i18n';
import { AuthCard, AuthError } from './AuthCard';

// Two-step sign-in. The database shows a researcher nothing until the session
// has passed this step (aal2), so the dashboard cannot be used without it.
//   enroll: first time: scan a QR code into an authenticator app, type a code.
//   verify: every sign-in after that: type the app's current code.
export function MfaStep({
  mode,
  onDone,
  onUseAnotherAccount,
}: {
  mode: 'enroll' | 'verify';
  onDone: () => void;
  onUseAnotherAccount: () => void;
}) {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    // React runs effects twice in development; enrolling twice would leave a stray factor.
    if (started.current) return;
    started.current = true;
    (async () => {
      const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError) {
        setError(tx('Could not load two-step sign-in. Reload the page and try again.'));
        return;
      }
      if (mode === 'verify') {
        const verified = factors.totp.find((f) => f.status === 'verified');
        if (verified) setFactorId(verified.id);
        else setError(tx('No authenticator app is set up for this account.'));
        return;
      }
      // A setup that was left unfinished: start over with a fresh code.
      for (const factor of factors.all) {
        if (factor.factor_type === 'totp' && factor.status === 'unverified') {
          await supabase.auth.mfa.unenroll({ factorId: factor.id });
        }
      }
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `${brand.appName} ${new Date().toISOString().slice(0, 16)}`,
        issuer: brand.appName,
      });
      if (enrollError || !data) {
        setError(tx('Could not start two-step sign-in setup. Reload the page and try again.'));
        return;
      }
      setFactorId(data.id);
      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
    })();
  }, [mode]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId) return;
    if (!/^\d{6}$/.test(code)) {
      setError(tx('Enter the 6-digit code from your authenticator app.'));
      return;
    }
    setBusy(true);
    setError('');
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    setBusy(false);
    if (verifyError) {
      setCode('');
      setError(tx('That code did not work. Check that the time on your phone is right and type the newest code.'));
      return;
    }
    onDone();
  };

  return (
    <AuthCard
      title={mode === 'enroll' ? tx('Set up two-step sign-in') : tx('Two-step sign-in')}
      subtitle={
        mode === 'enroll'
          ? tx('Participant data needs more than a password. You only do this once.')
          : tx('Type the code from your authenticator app.')
      }
    >
      <form onSubmit={submit} style={{ display: 'grid', gap: 'var(--space-4)' }}>
        {mode === 'enroll' && (
          <ol style={{ margin: 0, paddingLeft: 'var(--space-5)', display: 'grid', gap: 'var(--space-2)', fontSize: 'var(--text-sm)' }}>
            <li>{tx('Open an authenticator app on your phone (for example Microsoft Authenticator, Google Authenticator or 1Password).')}</li>
            <li>{tx('Scan this QR code with it.')}</li>
            <li>{tx('Type the 6-digit code the app shows.')}</li>
          </ol>
        )}

        {mode === 'enroll' && (
          <div style={{ display: 'grid', justifyItems: 'center', gap: 'var(--space-2)' }}>
            <div
              style={{
                width: 184,
                height: 184,
                borderRadius: 'var(--radius-md)',
                background: 'var(--primitive-white)',
                display: 'grid',
                placeItems: 'center',
                padding: 'var(--space-2)',
              }}
              aria-busy={!qrCode}
            >
              {qrCode && (
                // A data: URL made by Supabase; next/image adds nothing here.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrCode} alt={tx('QR code for your authenticator app')} width={168} height={168} />
              )}
            </div>
            {secret && (
              <details style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)', textAlign: 'center' }}>
                <summary style={{ cursor: 'pointer' }}>{tx("Can't scan? Type this key instead")}</summary>
                <code
                  style={{
                    display: 'block',
                    marginTop: 'var(--space-2)',
                    fontFamily: 'var(--font-mono)',
                    wordBreak: 'break-all',
                    userSelect: 'all',
                  }}
                >
                  {secret}
                </code>
              </details>
            )}
          </div>
        )}

        <label style={{ display: 'block' }}>
          <span style={{ display: 'block', fontSize: 'var(--text-sm)', fontWeight: 600, marginBottom: 'var(--space-2)' }}>
            {tx('6-digit code')}
          </span>
          <input
            className="ema-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
              setError('');
            }}
            autoFocus
            style={{ fontVariantNumeric: 'tabular-nums', letterSpacing: '0.3em', fontSize: 'var(--text-lg)' }}
          />
        </label>

        <AuthError message={error} />

        <button type="submit" className="btn btn-primary" disabled={busy || !factorId} style={{ width: '100%' }}>
          <KeyRound size={16} />
          <span>{busy ? tx('Checking...') : mode === 'enroll' ? tx('Turn on two-step sign-in') : tx('Continue')}</span>
          {!busy && <ArrowRight size={16} />}
        </button>

        {mode === 'verify' && (
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)', margin: 0, textWrap: 'pretty' }}>
            {tx('Lost your phone? Ask the platform administrator to reset two-step sign-in for your account.')}
          </p>
        )}

        <button type="button" className="btn" onClick={onUseAnotherAccount} style={{ width: '100%', justifyContent: 'center' }}>
          {tx('Sign in with another account')}
        </button>
      </form>
    </AuthCard>
  );
}
