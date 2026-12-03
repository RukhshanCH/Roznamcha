// src/db/trash.ts
// Feature‑specific re‑exports for trash utilities
export {
  getTrashEntries,
  getTrashEntriesCs,
  getTrashEntriesEx,
  restoreEntry,
  restoreEntryCs,
  restoreEntryEx,
  permanentlyDeleteEntry,
  permanentlyDeleteEntryCs,
  permanentlyDeleteEntryEx,
  emptyTrash,
  emptyTrashCs,
  emptyTrashEx
} from '@/db/primaryRepository';
