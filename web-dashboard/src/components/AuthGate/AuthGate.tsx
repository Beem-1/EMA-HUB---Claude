'use client';

import { useState, useEffect, useRef } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ShieldCheck, Lock, Eye, EyeOff, ArrowRight, Building2 } from 'lucide-react';
import { supabase } from '@/utils/supabase';
import BrandMark from '@/components/BrandMark/BrandMark';
import { SegmentedControl } from '@/components/UI/SegmentedControl';
import { SkeletonBlock } from '@/components/UI/Skeleton';
import { brand } from '@/config/brand';

import { tx } from '@/utils/i18n';
import { passwordProblem, PASSWORD_MIN_LENGTH } from '@/utils/passwordPolicy';
import {
  IDLE_LIMIT_MS,
  SIGN_OUT_REASON_KEY,
  readLastActivity,
  signOutOnThisDevice,
  writeLastActivity,
} from '@/utils/session';
import { MfaStep } from './MfaStep';
import { SetNewPassword } from './SetNewPassword';

// A password reset link opens the dashboard with type=recovery in the URL.
// Read it now: the Supabase client removes it from the URL once it has the session.
const RECOVERY_IN_URL =
  typeof window !== 'undefined' && /type=recovery/.test(window.location.hash + window.location.search);

type Stage = 'checking' | 'signed_out' | 'mfa_enroll' | 'mfa_verify' | 'set_password' | 'ready';

const IDLE_NOTICE = 'You were signed out after 30 minutes without activity.';

// Where a session stands: no session, needs the second step, or ready.
async function stageFor(session: Session | null, recoveryPending: boolean): Promise<Stage> {
  if (!session) return 'signed_out';
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data) {
    // Decide from the account's factors instead. If that fails too, the
    // verify step shows a "reload and try again" error.
    const { data: factors } = await supabase.auth.mfa.listFactors();
    if (factors && !factors.totp.some((f) => f.status === 'verified')) return 'mfa_enroll';
    return 'mfa_verify';
  }
  if (data.currentLevel === 'aal2') return recoveryPending ? 'set_password' : 'ready';
  return data.nextLevel === 'aal2' ? 'mfa_verify' : 'mfa_enroll';
}

// Shown once after an automatic sign-out (the reason survives the reload).
function takeIdleNotice(): string {
  try {
    if (typeof window !== 'undefined' && sessionStorage.getItem(SIGN_OUT_REASON_KEY) === 'idle') {
      sessionStorage.removeItem(SIGN_OUT_REASON_KEY);
      return tx(IDLE_NOTICE);
    }
  } catch {
    // Storage blocked: no notice.
  }
  return '';
}
const DEMO_SSO_ROLES = [
  { role: 'pi', label: 'Principal Investigator (PI)', email: 'pi@university.edu' },
  { role: 'institution_admin', label: 'Institution Admin', email: 'admin@university.edu' },
  { role: 'researcher', label: 'Researcher / Coordinator', email: 'researcher@university.edu' },
  { role: 'ra', label: 'Research Assistant (RA)', email: 'ra@university.edu' },
  { role: 'data_manager', label: 'Data Manager', email: 'datamanager@university.edu' },
  { role: 'clinical_monitor', label: 'Clinical Monitor', email: 'clinical@university.edu' },
];

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [stage, setStage] = useState<Stage>('checking');
  const recoveryPending = useRef(RECOVERY_IN_URL);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [notice, setNotice] = useState(takeIdleNotice);
  const [ssoOpen, setSsoOpen] = useState(false);
  const [ssoDomain, setSsoDomain] = useState('helsinki.fi');
  const isLocalMock =
    typeof process !== 'undefined' &&
    (process.env.NEXT_PUBLIC_SUPABASE_URL || '').includes('127.0.0.1');

  const handleInstitutionalSSO = async () => {
    const domain = ssoDomain.trim().toLowerCase();
    if (!domain) {
      setError(tx("Enter your university domain (e.g. helsinki.fi or university.edu)."));
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data, error: ssoError } = await supabase.auth.signInWithSSO({ domain });
      if (ssoError) {
        setError(ssoError.message);
      } else if (data?.url) {
        window.location.href = data.url;
      } else {
        setNotice(tx("Continue signing in on your university's page."));
      }
    } catch {
      setError(tx("University sign-in is not set up yet. Use the demo sign-in below to try the roles locally."));
    } finally {
      setLoading(false);
    }
  };

  const handleDemoSSORole = async (demoEmail: string) => {
    if (!isLocalMock) return;
    setLoading(true);
    setError('');
    try {
      const { data, error: err } = await supabase.auth.signInWithPassword({
        email: demoEmail,
        password: 'demo-sso-password',
      });
      if (err) {
        setError(err.message);
      } else if (data.session) {
        await resolveStage(data.session);
      }
    } finally {
      setLoading(false);
    }
  };

  const resolveStage = async (session: Session | null) => {
    setStage(await stageFor(session, recoveryPending.current));
  };

  useEffect(() => {
    const update = async (session: Session | null) => {
      setStage(await stageFor(session, recoveryPending.current));
    };

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      // A session left open on this computer for longer than the limit ends here.
      const last = readLastActivity();
      if (session && last && Date.now() - last > IDLE_LIMIT_MS) {
        await signOutOnThisDevice('idle');
        setNotice(tx(IDLE_NOTICE));
        setStage('signed_out');
        return;
      }
      await update(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') recoveryPending.current = true;
      // Supabase calls inside this callback can deadlock; run them after it.
      setTimeout(() => void update(session), 0);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Sign out after 30 minutes without activity in any tab.
  useEffect(() => {
    if (stage !== 'ready') return;
    let lastWrite = 0;
    const mark = () => {
      const now = Date.now();
      if (now - lastWrite > 15_000) {
        lastWrite = now;
        writeLastActivity(now);
      }
    };
    mark();
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    events.forEach((name) => window.addEventListener(name, mark, { passive: true }));
    const timer = window.setInterval(() => {
      const last = readLastActivity() ?? lastWrite;
      if (Date.now() - last > IDLE_LIMIT_MS) {
        void signOutOnThisDevice('idle').then(() => {
          setNotice(tx(IDLE_NOTICE));
          setStage('signed_out');
        });
      }
    }, 30_000);
    return () => {
      events.forEach((name) => window.removeEventListener(name, mark));
      window.clearInterval(timer);
    };
  }, [stage]);

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setError(tx('Type your email first, then choose Forgot password.'));
      return;
    }
    setLoading(true);
    setError('');
    await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
    setLoading(false);
    // The same message whether or not the account exists.
    setNotice(tx('If an account uses that email, we sent it a link to choose a new password.'));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError(tx("Please enter both your institutional email and password."));
      return;
    }
    if (mode === 'signup') {
      const problem = passwordProblem(password);
      if (problem) {
        setError(problem);
        return;
      }
    }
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
          await resolveStage(data.session);
        } else {
          setNotice(tx("Check your email and open the confirmation link, then sign in here."));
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
        await resolveStage(data.session);
      }
    } catch {
      setError(tx("Could not connect to the authentication server. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  if (stage === 'mfa_enroll' || stage === 'mfa_verify') {
    return (
      <MfaStep
        key={stage}
        mode={stage === 'mfa_enroll' ? 'enroll' : 'verify'}
        onDone={() => supabase.auth.getSession().then(({ data }) => resolveStage(data.session))}
        onUseAnotherAccount={() => signOutOnThisDevice().then(() => setStage('signed_out'))}
      />
    );
  }

  if (stage === 'set_password') {
    return (
      <SetNewPassword
        onDone={() => {
          recoveryPending.current = false;
          setStage('ready');
        }}
      />
    );
  }

  if (stage === 'checking') {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 'var(--space-3)',
          background: 'var(--background)',
        }}
        aria-busy="true"
        aria-label={tx("Checking researcher session")}
      >
        <BrandMark size={38} />
        <SkeletonBlock width="140px" height="10px" borderRadius="var(--radius-full)" />
      </div>
    );
  }

  if (stage === 'signed_out') {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--background)',
          padding: 'var(--space-6)',
        }}
      >
        <div
          className="fade-in"
          style={{
            width: '100%',
            maxWidth: '980px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 'var(--space-6)',
            alignItems: 'stretch',
          }}
        >
          {/* Left Botanical Sage Institutional Showcase Card */}
          <div
            style={{
              borderRadius: 'var(--radius-xl)',
              padding: 'var(--space-12)',
              color: 'var(--primitive-white)',
              background:
                'var(--gradient-hero)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              minHeight: '440px',
              boxShadow: 'var(--shadow)',
            }}
          >
            <div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 'var(--space-2)',
                  background: 'rgba(255, 255, 255, 0.16)',
                  backdropFilter: 'blur(8px)',
                  padding: 'var(--space-2) var(--space-4)',
                  borderRadius: 'var(--radius-full)',
                  fontSize: 'var(--text-sm)',
                  fontWeight: 600,
                  marginBottom: 'var(--space-8)',
                }}
              >
                <ShieldCheck size={15} />
                <span>{tx(brand.departmentBadge)}</span>
              </div>

              <h1
                style={{
                  fontSize: 'var(--text-3xl)',
                  lineHeight: 1.12,
                  margin: '0 0 var(--space-4)',
                  fontWeight: 700,
                }}
              >
                {brand.appName}
              </h1>
              <p
                style={{
                  fontSize: 'var(--text-base)',
                  lineHeight: 1.6,
                  margin: 0,
                  color: 'rgba(255, 255, 255, 0.9)',
                }}
              >
                {tx("{org}. Plan EMA studies, follow how participants answer, and export data with a codebook.", { org: tx(brand.organizationName) })}
              </p>
            </div>

            <div
              style={{
                marginTop: 'var(--space-10)',
                padding: 'var(--space-4) var(--space-5)',
                borderRadius: '1.1rem',
                background: 'rgba(15, 15, 15, 0.22)',
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-3)',
                fontSize: 'var(--text-sm)',
              }}
            >
              <Lock size={16} style={{ flexShrink: 0 }} />
              <span>{tx(brand.complianceNote)}</span>
            </div>
          </div>

          {/* Right Crisp Bento Authentication Card */}
          <form
            onSubmit={handleSubmit}
            className="bento-card"
            style={{
              borderRadius: 'var(--radius-xl)',
              padding: 'var(--space-12)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-3)', flexWrap: 'wrap', marginBottom: 'var(--space-6)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                <BrandMark size={32} />
                <div>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--text-lg)' }}>
                    {tx("Researcher Portal")}
                  </div>
                  <div style={{ fontSize: 'var(--text-sm)', color: 'var(--foreground-muted)' }}>
                    {mode === 'signin' ? tx("Sign in with your institutional account") : tx("Register a researcher account")}
                  </div>
                </div>
              </div>
              <SegmentedControl
                ariaLabel={tx("Authentication mode")}
                size="sm"
                value={mode}
                onChange={(nextMode) => {
                  setMode(nextMode);
                  setError('');
                  setNotice('');
                }}
                options={[
                  { value: 'signin', label: tx("Sign In") },
                  { value: 'signup', label: tx("Create Account") },
                ]}
              />
            </div>

            {notice && (
              <div
                className="fade-in"
                style={{
                  padding: 'var(--space-3) var(--space-4)',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--success-bg)',
                  color: 'var(--success)',
                  fontSize: 'var(--text-sm)',
                  marginBottom: 'var(--space-4)',
                }}
              >
                {notice}
              </div>
            )}

            <label style={{ display: 'block', marginBottom: 'var(--space-4)' }}>
              <span style={{ display: 'block', fontSize: 'var(--text-sm)', fontWeight: 600, marginBottom: 'var(--space-2)' }}>
                {tx("Institutional Email")}
              </span>
              <input
                type="email"
                placeholder="researcher@university.edu"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError('');
                }}
                className="ema-input"
                autoComplete="email"
                autoFocus
              />
            </label>

            <label style={{ display: 'block', marginBottom: 'var(--space-3)' }}>
              <span style={{ display: 'block', fontSize: 'var(--text-sm)', fontWeight: 600, marginBottom: 'var(--space-2)' }}>
                {tx("Password")}
              </span>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder={mode === 'signup' ? tx("Minimum {n} characters", { n: PASSWORD_MIN_LENGTH }) : tx("Enter password")}
                  minLength={mode === 'signup' ? PASSWORD_MIN_LENGTH : undefined}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  className="ema-input"
                  style={{ paddingRight: 'var(--space-12)' }}
                />
                <button
                  type="button"
                  aria-label={showPassword ? tx("Hide password") : tx("Show password")}
                  onClick={() => setShowPassword((v) => !v)}
                  style={{
                    position: 'absolute',
                    right: '0.75rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--foreground-muted)',
                    cursor: 'pointer',
                    display: 'flex',
                    padding: 'var(--space-1)',
                  }}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            {mode === 'signin' && (
              <button
                type="button"
                onClick={handleForgotPassword}
                disabled={loading}
                style={{
                  alignSelf: 'flex-start',
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  marginBottom: 'var(--space-2)',
                  color: 'var(--primary)',
                  fontSize: 'var(--text-sm)',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                {tx('Forgot password?')}
              </button>
            )}

            {error && (
              <p
                role="alert"
                className="fade-in"
                style={{
                  color: 'var(--danger)',
                  fontSize: 'var(--text-sm)',
                  margin: 'var(--space-1) 0 var(--space-3)',
                  fontWeight: 500,
                }}
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
              style={{ width: '100%', padding: 'var(--space-3) var(--space-5)', marginTop: 'var(--space-3)', fontSize: 'var(--text-md)' }}
            >
              <span>{loading ? tx("Authenticating...") : mode === 'signin' ? tx("Sign In") : tx("Create Account")}</span>
              {!loading && <ArrowRight size={16} />}
            </button>

            <div style={{ marginTop: 'var(--space-5)', paddingTop: 'var(--space-4)', borderTop: '1px solid var(--border-subtle)' }}>
              <button
                type="button"
                className="btn"
                onClick={() => setSsoOpen((v) => !v)}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                <Building2 size={16} />
                <span>{tx("Haka / eduGAIN / Entra ID (SAML 2.0 SSO)")}</span>
              </button>

              {ssoOpen && (
                <div style={{ marginTop: 'var(--space-3)', display: 'grid', gap: 'var(--space-2)' }}>
                  <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                    <input
                      type="text"
                      className="ema-input"
                      value={ssoDomain}
                      onChange={(e) => setSsoDomain(e.target.value)}
                      placeholder="university.edu"
                      aria-label={tx("University SSO domain")}
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleInstitutionalSSO}
                      disabled={loading}
                    >
                      {tx("SSO")}
                    </button>
                  </div>

                  {isLocalMock && (
                    <div
                      style={{
                        background: 'var(--surface-muted)',
                        borderRadius: 'var(--radius-md)',
                        padding: 'var(--space-3)',
                        fontSize: 'var(--text-sm)',
                      }}
                    >
                      <div style={{ fontWeight: 600, marginBottom: 'var(--space-2)', color: 'var(--foreground-muted)' }}>
                        {tx("Local Prototype — Quick Demo University SSO by Role:")}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-1)' }}>
                        {DEMO_SSO_ROLES.map((item) => (
                          <button
                            key={item.role}
                            type="button"
                            className="btn"
                            style={{ padding: 'var(--space-1) var(--space-2)', fontSize: 'var(--text-xs)' }}
                            onClick={() => handleDemoSSORole(item.email)}
                          >
                            {tx(item.label)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </form>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
