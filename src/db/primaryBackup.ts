import {
  exportAllData as exportAllDataLocal,
  exportByDateRange as exportByDateRangeLocal,
  exportMonthlyData as exportMonthlyDataLocal,
  exportWeeklyData as exportWeeklyDataLocal,
  importBackup as importBackupLocal,
} from '@/db/indexedDB';
import {
  getSyncConflicts,
  pushPendingChanges,
  refreshCloudSettings,
  refreshCloudStore,
} from '@/db/cloudSync';
import { getActiveInstallationId, getActiveSyncUser } from '@/db/syncContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import { getSetting, setSetting } from '@/db/primaryRepository';

function isCloudOnline(): boolean {
  return Boolean(
    getActiveSyncUser()
      && getActiveInstallationId()
      && isSupabaseConfigured()
      && typeof navigator !== 'undefined'
      && navigator.onLine,
  );
}

async function prepareSnapshot(): Promise<'supabase' | 'indexeddb-cache'> {
  if (!isCloudOnline()) return 'indexeddb-cache';
  const userId = getActiveSyncUser();
  if (!userId) throw new Error('Sign in before creating a cloud backup.');
  const installationId = getActiveInstallationId();
  if (!installationId) throw new Error('The local installation identity is unavailable.');
  const failures = await pushPendingChanges(userId, installationId);
  const conflicts = await getSyncConflicts(userId);
  if (conflicts.length > 0) {
    throw new Error('Resolve pending cloud conflicts before creating an authoritative backup.');
  }
  if (failures.length > 0) {
    throw new Error(`Pending changes could not be included in the cloud backup: ${failures[0]}`);
  }
  await Promise.all([
    refreshCloudStore(userId, 'entries'),
    refreshCloudStore(userId, 'customers'),
    refreshCloudStore(userId, 'expenses'),
    refreshCloudStore(userId, 'payments'),
    refreshCloudSettings(userId),
  ]);
  return 'supabase';
}

export async function exportAllData(): Promise<void> {
  const source = await prepareSnapshot();
  await exportAllDataLocal(source);
}

export async function exportWeeklyData(): Promise<void> {
  const source = await prepareSnapshot();
  await exportWeeklyDataLocal(source);
}

export async function exportMonthlyData(): Promise<void> {
  const source = await prepareSnapshot();
  await exportMonthlyDataLocal(source);
}

export async function exportByDateRange(startDate: string, endDate: string): Promise<void> {
  const source = await prepareSnapshot();
  await exportByDateRangeLocal(startDate, endDate, source);
}

export async function importBackup(file: File) {
  if (isCloudOnline()) {
    const userId = getActiveSyncUser();
    if (!userId) throw new Error('Sign in before restoring a cloud backup.');
    await Promise.all([
      refreshCloudStore(userId, 'entries'),
      refreshCloudStore(userId, 'customers'),
      refreshCloudStore(userId, 'expenses'),
      refreshCloudStore(userId, 'payments'),
    ]);
  }
  const result = await importBackupLocal(file);
  if (isCloudOnline()) {
    const userId = getActiveSyncUser();
    const installationId = getActiveInstallationId();
    if (!userId || !installationId) {
      throw new Error('The imported data is safely stored locally, but its cloud account context is unavailable.');
    }
    const failures = await pushPendingChanges(userId, installationId);
    const conflicts = await getSyncConflicts(userId);
    if (conflicts.length > 0) {
      throw new Error('The backup was restored locally, but some records need cloud conflict review.');
    }
    if (failures.length > 0) {
      throw new Error(`The backup was restored locally and queued, but cloud sync failed: ${failures[0]}`);
    }
  }
  return result;
}

// Monthly backup reminder. The check only decides whether the prompt
// is due (a calendar month after the last recorded backup); App.tsx
// shows the confirmation as a modal and reports the choice back via
// recordMonthlyBackup. The first visit only stamps the first-seen
// date and never prompts.
export async function checkMonthlyBackup(): Promise<boolean> {
  const lastBackup = await getSetting<string>('localStorage:lastBackup');
  const firstSeen = await getSetting<string>('localStorage:backupFirstVisitSeen');

  if (!firstSeen) {
    await setSetting('localStorage:backupFirstVisitSeen', Date.now().toString());
    return false;
  }
  if (!lastBackup) return true;

  const dueDate = new Date(Number(lastBackup));
  dueDate.setMonth(dueDate.getMonth() + 1);
  return Date.now() >= dueDate.getTime();
}

// Records the user's answer to the reminder. Downloading runs the
// usual export; either way the time is stamped, so declining snoozes
// the reminder for another month (same behaviour as the old prompt).
export async function recordMonthlyBackup(download: boolean): Promise<void> {
  if (download) await exportWeeklyData();
  await setSetting('localStorage:lastBackup', Date.now().toString());
}
