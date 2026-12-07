import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkScheduledSyncDue,
  getDueScheduledSlot,
  getMostRecentSlot,
  getNextScheduledSync,
  getSyncStatusRecord,
  markScheduledSlotDone,
  recordSyncOutcome,
  slotKey,
} from '@/lib/syncSchedule';

/* Local-time constructor: the schedule is defined in the user's
   local timezone, so the tests build dates from local parts. */
function at(day: number, hours: number, minutes = 0): Date {
  return new Date(2026, 0, day, hours, minutes, 0, 0);
}

describe('scheduled sync times (item 47)', () => {
  it('computes the next slot across all four daily times', () => {
    expect(slotKey(getNextScheduledSync(at(5, 8, 0)))).toBe('2026-01-05T09:00');
    expect(slotKey(getNextScheduledSync(at(5, 9, 0)))).toBe('2026-01-05T12:00');
    expect(slotKey(getNextScheduledSync(at(5, 11, 59)))).toBe('2026-01-05T12:00');
    expect(slotKey(getNextScheduledSync(at(5, 13, 30)))).toBe('2026-01-05T15:00');
    expect(slotKey(getNextScheduledSync(at(5, 17, 59)))).toBe('2026-01-05T18:00');
    expect(slotKey(getNextScheduledSync(at(5, 18, 0)))).toBe('2026-01-06T09:00');
    expect(slotKey(getNextScheduledSync(at(5, 23, 30)))).toBe('2026-01-06T09:00');
  });

  it('finds the most recent slot, including yesterday evening before 9 AM', () => {
    expect(getMostRecentSlot(at(5, 8, 0)).key).toBe('2026-01-04T18:00');
    expect(getMostRecentSlot(at(5, 9, 0)).key).toBe('2026-01-05T09:00');
    expect(getMostRecentSlot(at(5, 13, 0)).key).toBe('2026-01-05T12:00');
    expect(getMostRecentSlot(at(5, 19, 0)).key).toBe('2026-01-05T18:00');
  });

  it('marks a slot due only when it is newer than the last completed one', () => {
    // 9 AM done, now 1 PM: the 12 PM slot is due.
    expect(getDueScheduledSlot(at(5, 13, 0), '2026-01-05T09:00')).toBe('2026-01-05T12:00');
    // 12 PM done, now 1 PM: nothing due.
    expect(getDueScheduledSlot(at(5, 13, 0), '2026-01-05T12:00')).toBeNull();
    // Nothing ever completed, 8 AM: yesterday's 6 PM slot is the catch-up.
    expect(getDueScheduledSlot(at(5, 8, 0), null)).toBe('2026-01-04T18:00');
    // Yesterday's 6 PM completed, now 8 AM: nothing due yet.
    expect(getDueScheduledSlot(at(5, 8, 0), '2026-01-04T18:00')).toBeNull();
  });

  it('collapses several missed slots into a single catch-up', () => {
    // Last completed Monday 9 AM; it is now Wednesday 1 PM. Only
    // the single most recent slot is owed — one sync catches up.
    const monday = new Date(2026, 0, 5, 9, 0);
    const wednesday = new Date(2026, 0, 7, 13, 0);
    expect(getDueScheduledSlot(wednesday, slotKey(monday))).toBe('2026-01-07T12:00');
  });
});

describe('persisted schedule and status records (item 47)', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
    });
  });

  it('prevents duplicate execution of a completed slot, per user', () => {
    const now = at(5, 13, 0);
    expect(checkScheduledSyncDue('user-a', now)).toBe('2026-01-05T12:00');
    markScheduledSlotDone('user-a', '2026-01-05T12:00');
    expect(checkScheduledSyncDue('user-a', now)).toBeNull();
    // Another account's schedule is unaffected.
    expect(checkScheduledSyncDue('user-b', now)).toBe('2026-01-05T12:00');
  });

  it('records outcomes per user: success stamps the time and clears the error', () => {
    recordSyncOutcome('user-a', { ok: false, error: 'network down' });
    let record = getSyncStatusRecord('user-a');
    expect(record.lastSuccessAt).toBeNull();
    expect(record.lastError).toBe('network down');

    recordSyncOutcome('user-a', { ok: true });
    record = getSyncStatusRecord('user-a');
    expect(record.lastSuccessAt).not.toBeNull();
    expect(record.lastError).toBeNull();

    // A later failure keeps the last success time.
    const successAt = record.lastSuccessAt;
    recordSyncOutcome('user-a', { ok: false, error: 'permission denied' });
    record = getSyncStatusRecord('user-a');
    expect(record.lastSuccessAt).toBe(successAt);
    expect(record.lastError).toBe('permission denied');

    expect(getSyncStatusRecord('user-b')).toEqual({ lastSuccessAt: null, lastError: null });
  });
});
