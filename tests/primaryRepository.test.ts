import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/* Local-first writes (item 41): a repository write must return
   as soon as the local change lands. The cloud module is mocked
   so its push NEVER resolves — if a write ever goes back to
   awaiting the cloud, these tests hang and fail. The background
   sync loop (App) owns pushing, retrying and error reporting. */
vi.mock('@/db/cloudSync', () => ({
  pushPendingChanges: vi.fn(() => new Promise<string[]>(() => {})),
  getSyncConflicts: vi.fn(async () => [] as unknown[]),
  refreshCloudStore: vi.fn(async () => {}),
  refreshCloudSettings: vi.fn(async () => {}),
}));

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: vi.fn(),
  isSupabaseConfigured: () => false,
}));

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted.'));
    transaction.onerror = () => reject(transaction.error ?? new Error('Transaction failed.'));
  });
}

const userId = 'user-a';
const installationId = '00000000-0000-4000-8000-000000000001';

async function outboxKeys(): Promise<string[]> {
  const { initDB } = await import('@/db/indexedDB');
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const request = db.transaction('syncOutbox', 'readonly').objectStore('syncOutbox').getAllKeys();
    request.onsuccess = () => resolve(request.result as string[]);
    request.onerror = () => reject(request.error);
  });
}

describe('primaryRepository local-first writes', () => {
  beforeEach(async () => {
    const { initDB } = await import('@/db/indexedDB');
    const db = await initDB();
    const stores = ['entries', 'customers', 'expenses', 'settings', 'syncOutbox', 'syncTombstones'];
    const transaction = db.transaction(stores, 'readwrite');
    const complete = transactionDone(transaction);
    for (const store of stores) transaction.objectStore(store).clear();
    await complete;
    const { setActiveSyncContext } = await import('@/db/syncContext');
    setActiveSyncContext(userId, installationId);
  });

  it('addEntry resolves without waiting for the cloud and queues a sync', async () => {
    const { addEntry, getEntriesByDate } = await import('@/db/primaryRepository');
    const id = await addEntry({
      name: 'Instant Entry',
      mobileNumber: '0300-0000000',
      total: 100,
      advance: 40,
      remaining: 60,
      remainingPlus: 0,
      note: '',
      paymentMethod: 'cash',
      date: '2026-12-05',
      createdAt: Date.now(),
    });
    expect(typeof id).toBe('number');

    // The change sits in the durable outbox for the background
    // sync loop to deliver.
    const keys = await outboxKeys();
    expect(keys.some((key) => key.includes(':entries:'))).toBe(true);

    const entries = await getEntriesByDate('2026-12-05');
    expect(entries.some((entry) => entry.name === 'Instant Entry')).toBe(true);
  });

  it('updateEntry and deleteEntry also resolve locally', async () => {
    const { addEntry, updateEntry, deleteEntry, getEntriesByDate } = await import('@/db/primaryRepository');
    const id = await addEntry({
      name: 'Edit Me',
      mobileNumber: '0300-0000000',
      total: 50,
      advance: 50,
      remaining: 0,
      remainingPlus: 0,
      note: '',
      paymentMethod: 'cash',
      date: '2026-12-05',
      createdAt: Date.now(),
    });
    const [stored] = await getEntriesByDate('2026-12-05');
    await updateEntry({ ...stored, id, name: 'Edited' });
    const [afterEdit] = await getEntriesByDate('2026-12-05');
    expect(afterEdit.name).toBe('Edited');

    await deleteEntry(id);
    const afterDelete = await getEntriesByDate('2026-12-05');
    expect(afterDelete.some((entry) => entry.id === id)).toBe(false);
  });
});
