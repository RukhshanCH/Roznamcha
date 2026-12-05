-- Insurance for the write boundary (audit, 2026-12-06).
--
-- 20261120190000_secure_rpc_write_boundary.sql ALTERs every write
-- RPC to SECURITY DEFINER — required, because the `authenticated`
-- role holds SELECT-only grants on the data tables and all writes
-- must run with the function owner's rights. But any LATER
-- migration that re-creates one of these functions with the
-- default (invoker) header silently undoes that protection:
-- 20261203120000_remove_payments.sql did exactly that for
-- sync_user_record and migrate_user_record, so a fresh
-- `supabase db push` would have ended with cloud writes failing
-- again with "permission denied for table journal_entries".
--
-- This migration runs last in the chain and pins every write RPC
-- to SECURITY DEFINER with an empty search_path, whatever header
-- its most recent CREATE carried. It is idempotent and changes
-- no function logic.
alter function public.sync_user_record(text, jsonb, bigint) security definer;
alter function public.sync_user_record(text, jsonb, bigint) set search_path = '';
alter function public.delete_user_record(text, uuid, bigint) security definer;
alter function public.delete_user_record(text, uuid, bigint) set search_path = '';
alter function public.sync_user_setting(text, jsonb, uuid, bigint) security definer;
alter function public.sync_user_setting(text, jsonb, uuid, bigint) set search_path = '';
alter function public.migrate_user_record(text, jsonb) security definer;
alter function public.migrate_user_record(text, jsonb) set search_path = '';
alter function public.migrate_user_setting(text, jsonb, text, bigint, jsonb) security definer;
alter function public.migrate_user_setting(text, jsonb, text, bigint, jsonb) set search_path = '';
alter function public.migrate_invoice_counter(date, bigint) security definer;
alter function public.migrate_invoice_counter(date, bigint) set search_path = '';
alter function public.next_invoice_sequence(date) security definer;
alter function public.next_invoice_sequence(date) set search_path = '';
alter function public.verify_user_migration(uuid, integer, jsonb, jsonb, jsonb, jsonb) security definer;
alter function public.verify_user_migration(uuid, integer, jsonb, jsonb, jsonb, jsonb) set search_path = '';
alter function public.set_user_migration_status(uuid, integer, text, jsonb, text) security definer;
alter function public.set_user_migration_status(uuid, integer, text, jsonb, text) set search_path = '';
