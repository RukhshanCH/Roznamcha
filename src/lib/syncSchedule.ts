/* Item 47: synchronization scheduling and status bookkeeping.
 *
 * The schedule is four fixed local times a day. A browser app
 * cannot run code while it is closed, so nothing here pretends
 * to: each slot is identified by a durable key ("2026-12-07T09:00",
 * local time), the last completed slot is persisted per user,
 * and whenever the app is active — startup, focus, reconnect,
 * the periodic tick, or the slot timer — a slot that came due
 * since the last completed one is satisfied by the next
 * successful sync. One successful incremental reconciliation
 * catches up every missed slot at once, so missed slots never
 * queue up multiple runs.
 *
 * The same store keeps the last sync outcome (success time /
 * error) per user so the Settings status card can show real
 * figures for the automatic syncs as well as manual ones.
 * Everything is keyed by user id: accounts never share slots,
 * checkpoints, or status. */

export const SYNC_INTERVAL_MS = 60_000;

/* Configurable in one place: the daily scheduled sync times,
   24-hour local time. */
export const SCHEDULED_SYNC_TIMES: readonly string[] = ['09:00', '12:00', '15:00', '18:00'];

const SCHEDULE_STORAGE_KEY = 'roznamcha:sync-schedule';
const STATUS_STORAGE_KEY = 'roznamcha:sync-status';

function slotDate(day: Date, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes, 0, 0);
  return at;
}

export function slotKey(at: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/* The first scheduled slot strictly after `from`. */
export function getNextScheduledSync(from: Date): Date {
  for (const time of SCHEDULED_SYNC_TIMES) {
    const at = slotDate(from, time);
    if (at.getTime() > from.getTime()) return at;
  }
  const tomorrow = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1);
  return slotDate(tomorrow, SCHEDULED_SYNC_TIMES[0]);
}

/* The most recent scheduled slot at or before `now` — today, or
   yesterday's last slot early in the morning. */
export function getMostRecentSlot(now: Date): { key: string; at: Date } {
  for (let i = SCHEDULED_SYNC_TIMES.length - 1; i >= 0; i -= 1) {
    const at = slotDate(now, SCHEDULED_SYNC_TIMES[i]);
    if (at.getTime() <= now.getTime()) return { key: slotKey(at), at };
  }
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const at = slotDate(yesterday, SCHEDULED_SYNC_TIMES[SCHEDULED_SYNC_TIMES.length - 1]);
  return { key: slotKey(at), at };
}

/* Pure due check: the most recent slot is due when it is newer
   than the last completed one. Returns that slot's key, or null
   when nothing is owed. */
export function getDueScheduledSlot(now: Date, lastCompletedSlot: string | null): string | null {
  const recent = getMostRecentSlot(now);
  if (lastCompletedSlot !== null && recent.key <= lastCompletedSlot) return null;
  return recent.key;
}

function readJson<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    /* Scheduling state is best-effort; a missing record only
       ever causes one extra catch-up sync, never data loss. */
  }
}

export function getLastCompletedSlot(userId: string): string | null {
  const record = readJson<Record<string, string>>(SCHEDULE_STORAGE_KEY);
  return record?.[userId] ?? null;
}

export function checkScheduledSyncDue(userId: string, now: Date): string | null {
  return getDueScheduledSlot(now, getLastCompletedSlot(userId));
}

export function markScheduledSlotDone(userId: string, slot: string): void {
  const record = readJson<Record<string, string>>(SCHEDULE_STORAGE_KEY) ?? {};
  if (record[userId] === slot) return;
  record[userId] = slot;
  writeJson(SCHEDULE_STORAGE_KEY, record);
}

export interface SyncStatusRecord {
  lastSuccessAt: string | null;
  lastError: string | null;
}

export function getSyncStatusRecord(userId: string): SyncStatusRecord {
  const record = readJson<Record<string, SyncStatusRecord>>(STATUS_STORAGE_KEY);
  return record?.[userId] ?? { lastSuccessAt: null, lastError: null };
}

export function recordSyncOutcome(
  userId: string,
  outcome: { ok: boolean; error?: string },
): SyncStatusRecord {
  const all = readJson<Record<string, SyncStatusRecord>>(STATUS_STORAGE_KEY) ?? {};
  const current = all[userId] ?? { lastSuccessAt: null, lastError: null };
  const next: SyncStatusRecord = outcome.ok
    ? { lastSuccessAt: new Date().toISOString(), lastError: null }
    : { lastSuccessAt: current.lastSuccessAt, lastError: outcome.error ?? 'Synchronization failed.' };
  all[userId] = next;
  writeJson(STATUS_STORAGE_KEY, all);
  return next;
}
