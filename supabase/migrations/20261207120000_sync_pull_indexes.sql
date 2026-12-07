-- Item 46: indexes for incremental synchronization pulls.
--
-- The incremental pull filters and orders by (user_id, updated_at,
-- id). The existing indexes lead with (user_id, date), which serve
-- the date reads but cannot serve the updated_at range, so without
-- these the planner scans every row the user owns on each pull.
-- Plain CREATE INDEX rather than CONCURRENTLY: Supabase migrations
-- run inside a transaction (CONCURRENTLY is not allowed there) and
-- these tables hold one user's ledger per user_id, so the build
-- lock is brief. IF NOT EXISTS keeps the file safe to re-run.
create index if not exists journal_entries_user_updated_idx
  on public.journal_entries (user_id, updated_at, id);

create index if not exists customers_user_updated_idx
  on public.customers (user_id, updated_at, id);

create index if not exists expenses_user_updated_idx
  on public.expenses (user_id, updated_at, id);

create index if not exists user_settings_user_updated_idx
  on public.user_settings (user_id, updated_at);
