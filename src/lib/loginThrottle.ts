// Item 74: client-side throttle on failed password sign-ins.
//
// This slows down guessing from this browser: after a few
// consecutive failures the sign-in button locks for a growing
// cooldown, persisted in localStorage so a page reload does not
// reset it. It is friction, not a security boundary — anyone can
// clear localStorage or call the Supabase Auth API directly.
// The real enforcement is Supabase's server-side Auth rate
// limits (dashboard: Authentication -> Rate Limits). Magic-link
// and password-reset stay available during a lock so a locked
// owner still has a way in.

export interface LoginThrottleState {
  failures: number;
  lockedUntil: number;
  lastFailureAt: number;
}

export const LOGIN_THROTTLE_KEY = 'roznamcha:login-throttle';

/** Failures allowed before the first lock. */
export const FREE_FAILURES = 2;
/** Cooldown after each failure past the free ones (ms), capped. */
export const LOCK_SCHEDULE_MS = [30_000, 60_000, 120_000, 300_000, 600_000];
/** A quiet hour forgets the failure count. */
export const DECAY_MS = 60 * 60 * 1000;

const EMPTY: LoginThrottleState = { failures: 0, lockedUntil: 0, lastFailureAt: 0 };

export function lockMsForFailures(failures: number): number {
  if (failures <= FREE_FAILURES) return 0;
  const index = Math.min(failures - FREE_FAILURES - 1, LOCK_SCHEDULE_MS.length - 1);
  return LOCK_SCHEDULE_MS[index];
}

/** Pure transition for one more failed attempt. */
export function recordFailure(state: LoginThrottleState, now: number): LoginThrottleState {
  const base = now - state.lastFailureAt > DECAY_MS ? EMPTY : state;
  const failures = base.failures + 1;
  return {
    failures,
    lockedUntil: now + lockMsForFailures(failures),
    lastFailureAt: now,
  };
}

export function lockRemainingMs(state: LoginThrottleState, now: number): number {
  return Math.max(0, state.lockedUntil - now);
}

function readState(): LoginThrottleState {
  try {
    const raw = localStorage.getItem(LOGIN_THROTTLE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<LoginThrottleState>;
    return {
      failures: Number(parsed.failures) || 0,
      lockedUntil: Number(parsed.lockedUntil) || 0,
      lastFailureAt: Number(parsed.lastFailureAt) || 0,
    };
  } catch {
    return EMPTY;
  }
}

function writeState(state: LoginThrottleState): void {
  try {
    localStorage.setItem(LOGIN_THROTTLE_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable (private mode): throttle simply
    // does not persist; sign-in itself is unaffected.
  }
}

/** Milliseconds left on the current lock (0 when not locked). */
export function currentLockRemainingMs(now: number = Date.now()): number {
  return lockRemainingMs(readState(), now);
}

/** Record a failed sign-in; returns the new lock duration. */
export function noteLoginFailure(now: number = Date.now()): number {
  const next = recordFailure(readState(), now);
  writeState(next);
  return lockRemainingMs(next, now);
}

/** A successful sign-in clears the throttle completely. */
export function noteLoginSuccess(): void {
  try {
    localStorage.removeItem(LOGIN_THROTTLE_KEY);
  } catch {
    // See writeState.
  }
}
