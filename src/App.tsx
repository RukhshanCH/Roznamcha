import { Routes, Route, Navigate } from '@/router'
import AppLayout from '@/components/layout/AppLayout'
import AuthGate from '@/components/auth/AuthGate'
import LocalDataGate from '@/components/auth/LocalDataGate'
import AlertItem from './components/ui/AlertItem'
import { Suspense, lazy, useEffect, useState } from 'react'
import { checkMonthlyBackup, recordMonthlyBackup } from '@/db/backup';
import { Download, LoaderCircle, X } from 'lucide-react';
import { useModalKeyboard } from '@/lib/useModalKeyboard';
import { emptyTrash, emptyTrashCs, emptyTrashEx } from '@/db/trash';
import { describeSyncError } from '@/db/cloudSync';
import { getAllEntries, initDB, updateEntry } from '@/db/roznamcha';
import { getEntriesByDateEx, getExpenses } from '@/db/expenses';
import { getSetting, setSetting } from '@/db/core';
import {
  alertMessageAtom,
  alertTypeAtom,
  expensesAtom,
  searchAtom,
  selectedDateAtom,
  showAllAtom,
  syncRequestAtom,
  syncStatusAtom,
  userAtom,
} from './store/atoms'
import { useAtom, useAtomValue } from 'jotai'
import { getSyncConflicts, getSyncQueueCount, synchronizeUserData } from '@/db/cloudSync';
import { getActiveInstallationId } from '@/db/syncContext';
import {
  SYNC_INTERVAL_MS,
  checkScheduledSyncDue,
  getNextScheduledSync,
  markScheduledSlotDone,
  recordSyncOutcome,
} from '@/lib/syncSchedule';

const RoznamchaPage = lazy(() => import('@/pages/RoznamchaPage'))
const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const CustomersPage = lazy(() => import('@/pages/CustomersPage'))
const ExpensesPage = lazy(() => import('@/pages/ExpensesPage'))
const BackupPage = lazy(() => import('@/pages/BackupPage'))
const Remainings = lazy(() => import('./pages/Remainings'))
const Invoice = lazy(() => import('./pages/Invoice'))
const Trash = lazy(() => import('./pages/Trash'))
const Settings = lazy(() => import('./pages/Settings'))

export default function App() {
  return (
    <AuthGate>
      <LocalDataGate>
        <AuthenticatedApp />
      </LocalDataGate>
    </AuthGate>
  );
}

function AuthenticatedApp() {
  const [, setExpenses] = useAtom(expensesAtom);
  const user = useAtomValue(userAtom);
  const syncRequest = useAtomValue(syncRequestAtom);
  const [, setSyncStatus] = useAtom(syncStatusAtom);
  const selectedDate = useAtomValue(selectedDateAtom);
  const showAll = useAtomValue(showAllAtom);
  const search = useAtomValue(searchAtom);
  const [dbReady, setDbReady] = useState(false);
  const [type,] = useAtom(alertTypeAtom);
  const [message,] = useAtom(alertMessageAtom);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    let inFlight = false;

    async function refreshQueue() {
      if (!user?.id) return;
      const [queued, conflicts] = await Promise.all([
        getSyncQueueCount(user.id),
        getSyncConflicts(user.id),
      ]);
      if (active) {
        setSyncStatus((state) => ({
          ...state,
          queued,
          conflicts,
        }));
      }
    }

    async function synchronize() {
      if (!user?.id || inFlight) return;
      if (!navigator.onLine) {
        try {
          await refreshQueue();
          if (active) setSyncStatus((state) => ({ ...state, phase: 'offline' }));
        } catch (queueError) {
          if (active) {
            setSyncStatus((state) => ({
              ...state,
              phase: 'error',
              error: queueError instanceof Error ? queueError.message : 'Could not read the local sync queue.',
            }));
          }
        }
        return;
      }
      const installationId = getActiveInstallationId();
      if (!installationId) {
        setSyncStatus((state) => ({
          ...state,
          phase: 'error',
          error: 'The local installation identity is unavailable.',
        }));
        return;
      }
      inFlight = true;
      if (active) setSyncStatus((state) => ({ ...state, phase: 'syncing', error: undefined }));
      try {
        const result = await synchronizeUserData(user.id, installationId);
        const [queued, conflicts] = await Promise.all([
          getSyncQueueCount(user.id),
          getSyncConflicts(user.id),
        ]);
        if (!active) return;
        setSyncStatus({
          phase: conflicts.length > 0
            ? 'conflict'
            : result.failures.length > 0
              ? 'error'
              : queued > 0
                ? 'pending'
                : 'synced',
          queued,
          conflicts,
          error: result.failures[0],
        });
        /* Item 47: persist the outcome for the Settings status
           card, and let any successful run satisfy a scheduled
           slot that came due (the catch-up rule: one successful
           reconciliation covers every missed slot). A run with
           push failures still pulled, but it does not count as
           the slot's reconciliation. */
        recordSyncOutcome(user.id, result.failures.length > 0
          ? { ok: false, error: result.failures[0] }
          : { ok: true });
        if (result.failures.length === 0) {
          const dueSlot = checkScheduledSyncDue(user.id, new Date());
          if (dueSlot) markScheduledSlotDone(user.id, dueSlot);
        }
      } catch (syncError) {
        if (!active) return;
        const syncMessage = describeSyncError(syncError);
        recordSyncOutcome(user.id, { ok: false, error: syncMessage });
        try {
          const [queued, conflicts] = await Promise.all([
            getSyncQueueCount(user.id),
            getSyncConflicts(user.id),
          ]);
          setSyncStatus({
            phase: conflicts.length > 0 ? 'conflict' : 'error',
            queued,
            conflicts,
            error: syncMessage,
          });
        } catch (queueError) {
          setSyncStatus((state) => ({
            ...state,
            phase: 'error',
            error: `${syncMessage} Could not inspect the local sync queue: ${queueError instanceof Error ? queueError.message : 'unknown error'}`,
          }));
        }
      } finally {
        inFlight = false;
      }
    }

    const handleOnline = () => { void synchronize(); };
    const handleOffline = () => {
      void refreshQueue().then(() => {
        if (active) setSyncStatus((state) => ({ ...state, phase: 'offline' }));
      }).catch((queueError) => {
        if (active) {
          setSyncStatus((state) => ({
            ...state,
            phase: 'error',
            error: queueError instanceof Error ? queueError.message : 'Could not read the local sync queue.',
          }));
        }
      });
    };
    /* Item 47: the periodic tick is 60 seconds and skips hidden
       tabs (item 46) — the focus/visibility handlers run a sync
       the moment the tab is used again, so an idle background
       tab costs no requests at all. Overlapping triggers are
       harmless: synchronize() has its in-flight guard and the
       sync engine's coordinator joins duplicate runs. */
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void synchronize();
    }, SYNC_INTERVAL_MS);
    /* Item 47: a one-shot timer aimed at the next scheduled
       slot (9:00, 12:00, 15:00, 18:00 local) so a slot fires on
       time while the app is open, re-armed after every firing.
       If the app is closed or the tab hidden at the slot, the
       timer does nothing — the next successful sync of any kind
       satisfies the missed slot (see the catch-up marking in
       synchronize()). */
    let slotTimer: number | undefined;
    const armSlotTimer = () => {
      const next = getNextScheduledSync(new Date());
      slotTimer = window.setTimeout(() => {
        if (!document.hidden) void synchronize();
        armSlotTimer();
      }, Math.max(1000, next.getTime() - Date.now()));
    };
    armSlotTimer();
    const handleVisibility = () => {
      if (!document.hidden) void synchronize();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('roznamcha:sync-needed', handleOnline);
    void synchronize();

    return () => {
      active = false;
      window.clearInterval(timer);
      if (slotTimer !== undefined) window.clearTimeout(slotTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('roznamcha:sync-needed', handleOnline);
      setSyncStatus({ phase: 'idle', queued: 0, conflicts: [] });
    };
  }, [setSyncStatus, syncRequest, user?.id]);

  // Initialize DB once
  useEffect(() => {
    async function setup() {
      try {
        await initDB();
        // Run trash cleanup in parallel
        await Promise.all([emptyTrash(), emptyTrashCs(), emptyTrashEx()]);
        setDbReady(true);

        // One-time migration: add debtId to entries that don't have it
        const migrationDone = await getSetting('debtIdMigrationDone');
        if (!migrationDone) {
          const entries = await getAllEntries();
          let needsMigration = false;
          for (const entry of entries) {
            if (!entry.debtId) {
              needsMigration = true;
              await updateEntry({
                ...entry,
                debtId: crypto.randomUUID(),
              });
            }
          }
          // Mark migration as done even if no entries needed it
          await setSetting('debtIdMigrationDone', 'true');
          if (needsMigration) {
            console.log('debtId migration completed');
          }
        }
      } catch (err) {
        console.error("Error initializing DB:", err);
      }
    }

    setup();
  }, []);

  /* Item 73: expenses follow the same scope as entries —
     all-time while Show All or search is active, otherwise
     the selected date — so the summary cards agree. The
     search dependency is the active boolean, not the text,
     so keystrokes filter in memory without refetching. */
  const searchActive = search.trim() !== '';
  useEffect(() => {
    if (!dbReady) return;

    let requestId = 0;
    const loadExpenses = async () => {
      const id = ++requestId;
      const data = showAll || searchActive
        ? await getExpenses()
        : await getEntriesByDateEx(selectedDate);
      // A slower earlier load must not overwrite a newer one.
      if (id === requestId) setExpenses(data);
    };
    void loadExpenses();
    window.addEventListener('roznamcha:data-changed', loadExpenses);
    return () => window.removeEventListener('roznamcha:data-changed', loadExpenses);
  }, [dbReady, selectedDate, showAll, searchActive, setExpenses]);

  const [backupPromptOpen, setBackupPromptOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void checkMonthlyBackup().then((due) => {
      if (active && due) setBackupPromptOpen(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const [backupBusy, setBackupBusy] = useState(false);

  const answerBackupPrompt = (download: boolean) => {
    if (backupBusy) return;
    setBackupBusy(true);
    void recordMonthlyBackup(download).then(() => {
      setBackupBusy(false);
      setBackupPromptOpen(false);
    });
  };

  useModalKeyboard(backupPromptOpen, () => answerBackupPrompt(false), () => answerBackupPrompt(true));

  return (
    <AppLayout>

      <AlertItem message={message} type={type as 'success' | 'error' | 'info'} />

      <Suspense
        fallback={
          <div className="page-loading" role="status" aria-live="polite">
            <LoaderCircle className="page-loading-spinner" size={36} aria-hidden="true" />
            <span className="urdu-btn-text">لوڈ ہو رہا ہے...</span>
          </div>
        }
      >
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/roznamcha" element={<RoznamchaPage />} />
          <Route path="/invoice" element={<Invoice />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/recycle" element={<Trash />} />
          <Route path="/remainings" element={<Remainings />} />
          <Route path="/backup" element={<BackupPage />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </Suspense>

      {backupPromptOpen && (
        <div
          className="modal-overlay"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) answerBackupPrompt(false);
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Monthly backup reminder"
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="modal-close-x" disabled={backupBusy} onClick={() => answerBackupPrompt(false)} aria-label="Close">
              <X size={18} />
            </button>
            <div className="confirm-badge blue"><Download /></div>
            <h4>Monthly Backup</h4>
            <p>Would you like to download a monthly backup of your Roznamcha data now? (Recommended)</p>
            <div className="modal-actions">
              <button type="button" className="btn cancel-btn" disabled={backupBusy} onClick={() => answerBackupPrompt(false)}>
                Not now
              </button>
              <button type="button" className="btn export-btn" autoFocus disabled={backupBusy} data-loading={backupBusy || undefined} onClick={() => answerBackupPrompt(true)}>
                <Download size={16} /> Download
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  )
}
