import { describe, expect, it } from 'vitest';
import {
  DECAY_MS,
  lockMsForFailures,
  lockRemainingMs,
  recordFailure,
  type LoginThrottleState,
} from '@/lib/loginThrottle';

const EMPTY: LoginThrottleState = { failures: 0, lockedUntil: 0, lastFailureAt: 0 };

describe('login throttle (item 74)', () => {
  it('allows the first two failures without a lock', () => {
    let state = recordFailure(EMPTY, 1_000);
    expect(lockRemainingMs(state, 1_000)).toBe(0);
    state = recordFailure(state, 2_000);
    expect(lockRemainingMs(state, 2_000)).toBe(0);
  });

  it('locks with a growing cooldown from the third failure', () => {
    let state = EMPTY;
    const locks: number[] = [];
    for (let i = 0; i < 8; i++) {
      state = recordFailure(state, 10_000 + i * 1000);
      locks.push(lockMsForFailures(state.failures));
    }
    expect(locks).toEqual([0, 0, 30_000, 60_000, 120_000, 300_000, 600_000, 600_000]);
    expect(state.lockedUntil).toBe(17_000 + 600_000);
  });

  it('counts the lock down and expires it', () => {
    let state = EMPTY;
    for (let i = 0; i < 3; i++) state = recordFailure(state, 50_000);
    expect(lockRemainingMs(state, 50_000)).toBe(30_000);
    expect(lockRemainingMs(state, 65_000)).toBe(15_000);
    expect(lockRemainingMs(state, 80_000)).toBe(0);
    expect(lockRemainingMs(state, 90_000)).toBe(0);
  });

  it('forgets the failure count after a quiet hour', () => {
    let state = EMPTY;
    for (let i = 0; i < 5; i++) state = recordFailure(state, 100_000);
    expect(state.failures).toBe(5);
    state = recordFailure(state, 100_000 + DECAY_MS + 1);
    expect(state.failures).toBe(1);
    expect(lockRemainingMs(state, 100_000 + DECAY_MS + 1)).toBe(0);
  });
});
