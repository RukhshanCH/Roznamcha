-- Roznamcha: restore the sync functions' security mode (2026-12-05)
-- Symptom: "permission denied for table journal_entries" persists
-- even though SELECT is granted. That means the error is raised
-- INSIDE the sync RPC while it writes: in the intended setup the
-- RPCs run as SECURITY DEFINER (migration
-- 20261120190000_secure_rpc_write_boundary.sql), so the write is
-- allowed even though the app role itself is read-only. In this
-- database the functions are not running as definer.
-- These statements restore exactly that state. Idempotent.

alter function public.sync_user_record(text, jsonb, bigint) security definer;
alter function public.sync_user_record(text, jsonb, bigint) set search_path = '';
alter function public.delete_user_record(text, uuid, bigint) security definer;
alter function public.delete_user_record(text, uuid, bigint) set search_path = '';
alter function public.sync_user_setting(text, jsonb, uuid, bigint) security definer;
alter function public.sync_user_setting(text, jsonb, uuid, bigint) set search_path = '';

grant execute on function public.sync_user_record(text, jsonb, bigint) to authenticated;
grant execute on function public.delete_user_record(text, uuid, bigint) to authenticated;
grant execute on function public.sync_user_setting(text, jsonb, uuid, bigint) to authenticated;

-- Check afterwards: is_security_definer must be true for all three.
select p.proname,
       p.prosecdef as is_security_definer,
       pg_get_userbyid(p.proowner) as owner,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('sync_user_record', 'delete_user_record', 'sync_user_setting')
order by p.proname;
