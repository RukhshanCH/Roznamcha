-- delete_user_record fails at runtime with
--   column reference "sync_version" is ambiguous
-- The function RETURNS TABLE (applied boolean, sync_version bigint),
-- which puts an OUT variable named sync_version in scope for every
-- query in the body. The fallback SELECTs (and the UPDATE WHERE
-- clauses) referenced the sync_version column unqualified, so
-- PL/pgSQL could not tell the column from the OUT variable and
-- raised 42702 — every delete that reached those statements
-- returned 400. (The sibling RPCs qualify their column references
-- with a table alias, which is why only deletes broke.)
-- This replacement is the current body (from
-- 20261203120000_remove_payments.sql) with every column reference
-- qualified through a `target` alias; no logic changes. The header
-- states security definer directly, matching the effective deployed
-- state (20261120190000 alters it to definer after creation).
create or replace function public.delete_user_record(
  p_store text,
  p_id uuid,
  p_expected_version bigint
)
returns table (applied boolean, sync_version bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_version bigint;
  v_deleted boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_store = 'entries' then
    update public.journal_entries as target
    set is_deleted = true, deleted_at = pg_catalog.now()
    where target.user_id = v_user_id and target.id = p_id
      and target.sync_version = p_expected_version
    returning target.sync_version into v_version;
    if found then
      v_deleted := true;
    else
      select target.sync_version, target.is_deleted into v_version, v_deleted
      from public.journal_entries as target
      where target.user_id = v_user_id and target.id = p_id;
    end if;
  elsif p_store = 'customers' then
    update public.customers as target
    set is_deleted = true, deleted_at = pg_catalog.now()
    where target.user_id = v_user_id and target.id = p_id
      and target.sync_version = p_expected_version
    returning target.sync_version into v_version;
    if found then
      v_deleted := true;
    else
      select target.sync_version, target.is_deleted into v_version, v_deleted
      from public.customers as target
      where target.user_id = v_user_id and target.id = p_id;
    end if;
  elsif p_store = 'expenses' then
    update public.expenses as target
    set is_deleted = true, deleted_at = pg_catalog.now()
    where target.user_id = v_user_id and target.id = p_id
      and target.sync_version = p_expected_version
    returning target.sync_version into v_version;
    if found then
      v_deleted := true;
    else
      select target.sync_version, target.is_deleted into v_version, v_deleted
      from public.expenses as target
      where target.user_id = v_user_id and target.id = p_id;
    end if;
  else
    raise exception 'Unsupported local data store';
  end if;

  return query select v_version is null or v_deleted, v_version;
end;
$$;

revoke all on function public.delete_user_record(text, uuid, bigint) from public, anon;
grant execute on function public.delete_user_record(text, uuid, bigint) to authenticated;
