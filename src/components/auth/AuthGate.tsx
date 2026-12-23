import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { BookOpen, Building2, Eye, EyeOff, LoaderCircle, Lock, Mail, Trash2, User } from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import { authErrorAtom, authLoadingAtom, passwordRecoveryAtom, userAtom } from '@/store/atoms';
import {
  completePasswordRecovery,
  requestMagicLink,
  requestPasswordRecovery,
  signOutUser,
  useAuthBootstrap,
} from '@/hooks/useAuth';
import {
  cancelAccountDeletion,
  getDeletionStatus,
  type DeletionStatus,
} from '@/lib/accountDeletion';
import {
  currentLockRemainingMs,
  noteLoginFailure,
  noteLoginSuccess,
} from '@/lib/loginThrottle';
import '@/styles/auth.css';

export default function AuthGate({ children }: { children: ReactNode }) {
  useAuthBootstrap();

  const user = useAtomValue(userAtom);
  const loading = useAtomValue(authLoadingAtom);
  const authError = useAtomValue(authErrorAtom);
  const passwordRecovery = useAtomValue(passwordRecoveryAtom);
  const setPasswordRecovery = useSetAtom(passwordRecoveryAtom);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [mode, setMode] = useState<'magic' | 'password' | 'reset'>('magic');
  const [passwordAction, setPasswordAction] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  /* Item 74: failed-login throttle. Seconds left on the
     password sign-in lock (0 = not locked); persisted in
     localStorage, so it survives reloads. */
  const [lockSeconds, setLockSeconds] = useState(
    () => Math.ceil(currentLockRemainingMs() / 1000),
  );
  const signInLocked = mode === 'password' && passwordAction === 'sign-in' && lockSeconds > 0;

  /* Item 92: AuthGate stays mounted across sign-in/out, so
     typed credentials survived sign-out in state and the
     form came back pre-filled. Clear passwords once signed
     in, and every field when the session ends. */
  const hadUserRef = useRef(false);
  useEffect(() => {
    if (user) {
      hadUserRef.current = true;
      setPassword('');
      setConfirmPassword('');
    } else if (hadUserRef.current) {
      hadUserRef.current = false;
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setDisplayName('');
      setCompanyName('');
      setSent(false);
      setSuccess('');
      setError('');
    }
  }, [user]);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockSeconds(Math.ceil(currentLockRemainingMs() / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [lockSeconds > 0]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }
    if (mode === 'password' && passwordAction === 'sign-up') {
      if (!companyName.trim()) {
        setError('Enter your organisation / company name.');
        return;
      }
      if (password !== confirmPassword) {
        setError('The passwords do not match.');
        return;
      }
    }
    if (signInLocked) {
      setError(`Too many failed attempts. Try again in ${lockSeconds} seconds, or use an email sign-in link.`);
      return;
    }

    setSending(true);
    setError('');
    setSuccess('');
    try {
      const supabase = getSupabaseClient();
      if (mode === 'magic') {
        await requestMagicLink(email.trim(), window.location.origin);
        setSuccess('If this email belongs to an account that can sign in with a link, a link will be sent.');
        setSent(true);
      } else if (mode === 'reset') {
        await requestPasswordRecovery(email.trim(), window.location.origin);
        setSuccess('If an account exists for this email, a recovery link will be sent.');
        setSent(true);
      } else if (passwordAction === 'sign-up') {
        const { error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { display_name: displayName.trim(), company_name: companyName.trim() },
          },
        });
        if (signUpError) throw signUpError;
        setSuccess('Account created. Check your email to confirm your address.');
        setSent(true);
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
        noteLoginSuccess();
        setLockSeconds(0);
      }
    } catch (authError) {
      /* Item 74: count failed password sign-ins; from the
         third consecutive failure the button locks with a
         growing cooldown. */
      let lockNote = '';
      if (mode === 'password' && passwordAction === 'sign-in') {
        const lockMs = noteLoginFailure();
        if (lockMs > 0) {
          setLockSeconds(Math.ceil(lockMs / 1000));
          lockNote = ` Too many failed attempts — sign-in is locked for ${Math.ceil(lockMs / 1000)} seconds.`;
        }
      }
      const errorCode = (authError as { code?: string } | null)?.code;
      const errorMessage = authError instanceof Error ? authError.message : '';
      const isUnregisteredEmail =
        errorCode === 'otp_disabled' || /signups not allowed for otp/i.test(errorMessage);
      setError(
        mode === 'magic' && isUnregisteredEmail
          ? 'This email is not registered. Create an account first (use "Create account" below), then request a sign-in link.'
          : mode === 'magic'
            ? 'Could not request a sign-in link. Please try again later.'
            : mode === 'reset'
              ? 'Could not request password recovery. Please try again later.'
              : (authError instanceof Error ? authError.message : 'Could not complete authentication.') + lockNote,
      );
    } finally {
      setSending(false);
    }
  }

  async function submitRecoveredPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 8) {
      setError('Use at least 8 characters for your new password.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }

    setSending(true);
    setError('');
    try {
      await completePasswordRecovery(password);
      setPasswordRecovery(false);
    } catch (recoveryError) {
      setError(recoveryError instanceof Error
        ? recoveryError.message
        : 'Could not update the password. Request a new recovery link and try again.');
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return (
      <main className="auth-page" aria-live="polite">
        <LoaderCircle className="auth-spinner" aria-hidden="true" />
        <p>Restoring your session…</p>
      </main>
    );
  }

  if (passwordRecovery && user) {
    return (
      <main dir="ltr" className="auth-page">
        <section className="auth-card" aria-labelledby="recovery-title">
          <div className="auth-heading">
            <BookOpen size={36} aria-hidden="true" />
            <h1 id="recovery-title">Choose a new password</h1>
          </div>
          <form onSubmit={submitRecoveredPassword}>
            <label htmlFor="recovery-password">New password</label>
            <PasswordField
              placeholder="Enter a new password"
              id="recovery-password"
              autoComplete="new-password"
              value={password}
              onChange={setPassword}
            />
            <label htmlFor="recovery-confirm-password">Confirm new password</label>
            <PasswordField
              placeholder="Confirm the new password"
              id="recovery-confirm-password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={setConfirmPassword}
            />
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button type="submit" disabled={sending} data-loading={sending || undefined}>
              {sending ? 'Please wait…' : 'Update password'}
            </button>
          </form>
        </section>
      </main>
    );
  }

  if (user) return <DeletionGate userId={user.id}>{children}</DeletionGate>;

  return (
    <main dir='ltr' className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-heading">
          <BookOpen size={36} aria-hidden="true" />
          <h1 id="auth-title">
            {mode === 'reset'
              ? 'Reset your password'
              : mode === 'password' && passwordAction === 'sign-up'
                ? 'Create your account'
                : 'Sign in to Roznamcha'}
          </h1>
        </div>
        <p>Your data is linked to your account and synced across your devices.</p>

        {!isSupabaseConfigured() ? (
          <p className="auth-error" role="alert">{authError}</p>
        ) : sent ? (
          <>
            <p className="auth-success" role="status">{success}</p>
            {/* Item 89: the sent state was a dead end — no way
                back short of reloading (e.g. a mistyped email). */}
            <button
              type="button"
              className="auth-back"
              onClick={() => { setSent(false); setSuccess(''); setError(''); setMode('magic'); setPasswordAction('sign-in'); }}
            >
              Back to sign in
            </button>
          </>
        ) : (
          <form onSubmit={submitAuth}>
            <label htmlFor="auth-email">Email address</label>
            <div className="auth-input-row">
              <Mail size={18} aria-hidden="true" />
              <input
                id="auth-email"
                autoComplete="email"
                type="email"
                placeholder="you@example.com"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            {mode === 'password' && passwordAction === 'sign-up' && (
              <>
                <label htmlFor="auth-company-name">Organisation / company name</label>
                <div className="auth-input-row">
                  <Building2 size={18} aria-hidden="true" />
                  <input
                    id="auth-company-name"
                    autoComplete="organization"
                    placeholder="e.g. Al-Jannat Flex Printers"
                    required
                    value={companyName}
                    onChange={(event) => setCompanyName(event.target.value)}
                  />
                </div>
                <label htmlFor="auth-display-name">Your name (optional)</label>
                <div className="auth-input-row">
                  <User size={18} aria-hidden="true" />
                  <input
                    id="auth-display-name"
                    autoComplete="name"
                    placeholder="Your name"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                  />
                </div>
              </>
            )}
            {mode === 'password' && (
              <>
                <label htmlFor="auth-password">Password</label>
                <PasswordField
                  placeholder={passwordAction === 'sign-up' ? 'Create a password' : 'Enter your password'}
                  id="auth-password"
                  autoComplete={passwordAction === 'sign-up' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={setPassword}
                />
                {passwordAction === 'sign-up' && (
                  <>
                    <label htmlFor="auth-confirm-password">Confirm password</label>
                    <PasswordField
                      placeholder="Confirm your password"
                      id="auth-confirm-password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                    />
                  </>
                )}
              </>
            )}
            {error && <p className="auth-error" role="alert">{error}</p>}
            {authError && <p className="auth-error" role="alert">{authError}</p>}
            {success && <p className="auth-success" role="status">{success}</p>}
            <button type="submit" disabled={sending || signInLocked} data-loading={sending || undefined}>
              {sending
                ? 'Please wait…'
                : signInLocked
                  ? `Try again in ${lockSeconds}s`
                  : mode === 'magic'
                  ? 'Send sign-in link'
                  : mode === 'reset'
                    ? 'Send recovery link'
                    : passwordAction === 'sign-up'
                      ? 'Create account'
                      : 'Sign in'}
            </button>
            {mode === 'password' && passwordAction === 'sign-in' && (
              <button type="button" className="auth-forgot" onClick={() => { setMode('reset'); setSent(false); setError(''); }}>
                Forgot password?
              </button>
            )}
            <div className="auth-actions" role="group" aria-label="Sign-in method">
              <button
                type="button"
                className={mode === 'magic' ? 'auth-mode active' : 'auth-mode'}
                aria-pressed={mode === 'magic'}
                onClick={() => { setMode('magic'); setSent(false); setError(''); }}
              >
                Email link
              </button>
              <button
                type="button"
                className={mode === 'password' && passwordAction === 'sign-in' ? 'auth-mode active' : 'auth-mode'}
                aria-pressed={mode === 'password' && passwordAction === 'sign-in'}
                onClick={() => { setMode('password'); setPasswordAction('sign-in'); setSent(false); setError(''); }}
              >
                Password sign-in
              </button>
              <button
                type="button"
                className={mode === 'password' && passwordAction === 'sign-up' ? 'auth-mode active' : 'auth-mode'}
                aria-pressed={mode === 'password' && passwordAction === 'sign-up'}
                onClick={() => { setMode('password'); setPasswordAction('sign-up'); setSent(false); setError(''); }}
              >
                Create account
              </button>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}

/* Item 87: password input with show/hide eye toggle. */
function PasswordField({
  id,
  autoComplete,
  placeholder,
  value,
  onChange,
}: {
  id: string;
  autoComplete: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-password-field">
      <Lock size={18} aria-hidden="true" className="auth-password-icon" />
      <input
        id={id}
        autoComplete={autoComplete}
        placeholder={placeholder}
        type={visible ? 'text' : 'password'}
        minLength={8}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="auth-eye"
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}

/* Item 76: while an account deletion is pending (14-day
   grace period), signing in lands here instead of the app:
   cancel the deletion to keep the account, or sign out.
   Fail-open: if the status check errors (e.g. the migration
   is not applied yet), the app opens normally. */
function DeletionGate({ userId, children }: { userId: string; children: ReactNode }) {
  const [status, setStatus] = useState<DeletionStatus | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getDeletionStatus()
      .then((result) => {
        if (active) setStatus(result);
      })
      .catch(() => {
        if (active) setStatus(null);
      })
      .finally(() => {
        if (active) setChecked(true);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  if (!checked) {
    return (
      <main className="auth-page" aria-live="polite">
        <LoaderCircle className="auth-spinner" aria-hidden="true" />
        <p>Restoring your session…</p>
      </main>
    );
  }

  if (!status) return <>{children}</>;

  const purgeDate = new Date(status.purgeAfter).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <main dir="ltr" className="auth-page">
      <section className="auth-card deletion-card" aria-labelledby="deletion-title">
        <Trash2 size={36} aria-hidden="true" />
        <h1 id="deletion-title">Account scheduled for deletion</h1>
        <p>
          This account and all its data will be permanently deleted.
          Until then your data is kept unchanged. Cancel the deletion
          to keep using Roznamcha.
        </p>
        <p className="deletion-date">Deletion date: {purgeDate}</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="deletion-actions">
          <button
            type="button"
            disabled={busy}
            data-loading={busy || undefined}
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              setError('');
              try {
                await cancelAccountDeletion();
                setStatus(null);
              } catch {
                setError('Could not cancel the deletion. Please try again.');
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Please wait…' : 'Cancel deletion and keep my account'}
          </button>
          <button
            type="button"
            className="auth-link"
            disabled={busy}
            onClick={() => void signOutUser()}
          >
            Sign out
          </button>
        </div>
      </section>
    </main>
  );
}
