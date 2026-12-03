-- Remove the payments store from Supabase (item 33, 2026-12-03).
-- The payments feature was removed from the app in November; this
-- migration removes its cloud side:
--   * sync_user_record / delete_user_record / migrate_user_record
--     no longer accept the 'payments' store (bodies are the current
--     deployed definitions with only the payments arms removed).
--   * verify_user_migration no longer checks a payments table
--     (the store pair is dropped from its loop; a client payload
--     that still carries payments records is simply not checked
--     for that store).
--   * the public.payments table is dropped, with its RLS policy,
--     index and triggers (payments_sync_metadata,
--     payments_lock_identity).
-- After this runs, a client that still holds legacy payments
-- records in its sync outbox gets 'Unsupported local data store'
-- for those records only; entries/customers/expenses are
-- unaffected.

create or replace function public.sync_user_record(
  p_store text,
  p_payload jsonb,
  p_expected_version bigint default null
)
returns table (applied boolean, row_id uuid, sync_version bigint)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_payload_user_id uuid := (p_payload ->> 'user_id')::uuid;
  v_id uuid := (p_payload ->> 'id')::uuid;
  v_installation_id uuid := (p_payload ->> 'installation_id')::uuid;
  v_local_id bigint := (p_payload ->> 'local_id')::bigint;
  v_applied boolean := false;
  v_same boolean := false;
begin
  if v_user_id is null or v_payload_user_id is distinct from v_user_id then
    raise exception 'Authenticated user does not own this record';
  end if;
  if v_id is null or v_installation_id is null or v_local_id is null then
    raise exception 'Record identity is incomplete';
  end if;

  if p_store = 'entries' then
    if p_expected_version is null then
      insert into public.journal_entries (
        id, user_id, installation_id, local_id, serial_no, name, mobile_number,
        total, advance, remaining, remaining_plus, note, payment_method, date,
        created_at, debt_id, is_backup, backup_id, is_deleted, deleted_at
      ) values (
        v_id, v_user_id, v_installation_id, v_local_id,
        (p_payload ->> 'serial_no')::integer, p_payload ->> 'name',
        p_payload ->> 'mobile_number', (p_payload ->> 'total')::numeric,
        (p_payload ->> 'advance')::numeric, (p_payload ->> 'remaining')::numeric,
        (p_payload ->> 'remaining_plus')::numeric, p_payload ->> 'note',
        p_payload ->> 'payment_method', (p_payload ->> 'date')::date,
        (p_payload ->> 'created_at')::timestamptz, p_payload ->> 'debt_id',
        coalesce((p_payload ->> 'is_backup')::boolean, false),
        p_payload ->> 'backup_id', coalesce((p_payload ->> 'is_deleted')::boolean, false),
        nullif(p_payload ->> 'deleted_at', '')::timestamptz
      )
      on conflict (user_id, installation_id, local_id) do nothing
      returning id, journal_entries.sync_version into row_id, sync_version;
      v_applied := found;
    else
      update public.journal_entries as target set
        serial_no = (p_payload ->> 'serial_no')::integer,
        name = p_payload ->> 'name',
        mobile_number = p_payload ->> 'mobile_number',
        total = (p_payload ->> 'total')::numeric,
        advance = (p_payload ->> 'advance')::numeric,
        remaining = (p_payload ->> 'remaining')::numeric,
        remaining_plus = (p_payload ->> 'remaining_plus')::numeric,
        note = p_payload ->> 'note',
        payment_method = p_payload ->> 'payment_method',
        date = (p_payload ->> 'date')::date,
        created_at = (p_payload ->> 'created_at')::timestamptz,
        debt_id = p_payload ->> 'debt_id',
        is_backup = coalesce((p_payload ->> 'is_backup')::boolean, false),
        backup_id = p_payload ->> 'backup_id',
        is_deleted = coalesce((p_payload ->> 'is_deleted')::boolean, false),
        deleted_at = nullif(p_payload ->> 'deleted_at', '')::timestamptz
      where target.user_id = v_user_id and target.id = v_id
        and target.sync_version = p_expected_version
      returning target.id, target.sync_version into row_id, sync_version;
      v_applied := found;
    end if;
    if row_id is null then
      select target.id, target.sync_version,
        (pg_catalog.to_jsonb(target) - 'sync_version' - 'updated_at' - 'created_at')
          = (p_payload - 'created_at')
        into row_id, sync_version, v_same
      from public.journal_entries as target
      where target.user_id = v_user_id and target.id = v_id;
      v_applied := found and v_same;
    end if;
  elsif p_store = 'customers' then
    if p_expected_version is null then
      insert into public.customers (
        id, user_id, installation_id, local_id, serial_no, name, mobile_number,
        date, created_at, is_deleted, deleted_at
      ) values (
        v_id, v_user_id, v_installation_id, v_local_id,
        (p_payload ->> 'serial_no')::integer, p_payload ->> 'name',
        p_payload ->> 'mobile_number', (p_payload ->> 'date')::date,
        (p_payload ->> 'created_at')::timestamptz,
        coalesce((p_payload ->> 'is_deleted')::boolean, false),
        nullif(p_payload ->> 'deleted_at', '')::timestamptz
      )
      on conflict (user_id, installation_id, local_id) do nothing
      returning id, customers.sync_version into row_id, sync_version;
      v_applied := found;
    else
      update public.customers as target set
        serial_no = (p_payload ->> 'serial_no')::integer,
        name = p_payload ->> 'name',
        mobile_number = p_payload ->> 'mobile_number',
        date = (p_payload ->> 'date')::date,
        created_at = (p_payload ->> 'created_at')::timestamptz,
        is_deleted = coalesce((p_payload ->> 'is_deleted')::boolean, false),
        deleted_at = nullif(p_payload ->> 'deleted_at', '')::timestamptz
      where target.user_id = v_user_id and target.id = v_id
        and target.sync_version = p_expected_version
      returning target.id, target.sync_version into row_id, sync_version;
      v_applied := found;
    end if;
    if row_id is null then
      select target.id, target.sync_version,
        (pg_catalog.to_jsonb(target) - 'sync_version' - 'updated_at' - 'created_at')
          = (p_payload - 'created_at')
        into row_id, sync_version, v_same
      from public.customers as target
      where target.user_id = v_user_id and target.id = v_id;
      v_applied := found and v_same;
    end if;
  elsif p_store = 'expenses' then
    if p_expected_version is null then
      insert into public.expenses (
        id, user_id, installation_id, local_id, serial_no, name, description,
        amount, date, created_at, is_deleted, deleted_at
      ) values (
        v_id, v_user_id, v_installation_id, v_local_id,
        (p_payload ->> 'serial_no')::integer, p_payload ->> 'name',
        p_payload ->> 'description', (p_payload ->> 'amount')::numeric,
        (p_payload ->> 'date')::date, (p_payload ->> 'created_at')::timestamptz,
        coalesce((p_payload ->> 'is_deleted')::boolean, false),
        nullif(p_payload ->> 'deleted_at', '')::timestamptz
      )
      on conflict (user_id, installation_id, local_id) do nothing
      returning id, expenses.sync_version into row_id, sync_version;
      v_applied := found;
    else
      update public.expenses as target set
        serial_no = (p_payload ->> 'serial_no')::integer,
        name = p_payload ->> 'name',
        description = p_payload ->> 'description',
        amount = (p_payload ->> 'amount')::numeric,
        date = (p_payload ->> 'date')::date,
        created_at = (p_payload ->> 'created_at')::timestamptz,
        is_deleted = coalesce((p_payload ->> 'is_deleted')::boolean, false),
        deleted_at = nullif(p_payload ->> 'deleted_at', '')::timestamptz
      where target.user_id = v_user_id and target.id = v_id
        and target.sync_version = p_expected_version
      returning target.id, target.sync_version into row_id, sync_version;
      v_applied := found;
    end if;
    if row_id is null then
      select target.id, target.sync_version,
        (pg_catalog.to_jsonb(target) - 'sync_version' - 'updated_at' - 'created_at')
          = (p_payload - 'created_at')
        into row_id, sync_version, v_same
      from public.expenses as target
      where target.user_id = v_user_id and target.id = v_id;
      v_applied := found and v_same;
    end if;
  else
    raise exception 'Unsupported local data store';
  end if;

  return query select v_applied, row_id, sync_version;
end;
$$;

create or replace function public.delete_user_record(
  p_store text,
  p_id uuid,
  p_expected_version bigint
)
returns table (applied boolean, sync_version bigint)
language plpgsql
security invoker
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
    update public.journal_entries set is_deleted = true, deleted_at = pg_catalog.now()
    where user_id = v_user_id and id = p_id and sync_version = p_expected_version
    returning journal_entries.sync_version into v_version;
    if found then
      v_deleted := true;
    else
      select sync_version, is_deleted into v_version, v_deleted from public.journal_entries
      where user_id = v_user_id and id = p_id;
    end if;
  elsif p_store = 'customers' then
    update public.customers set is_deleted = true, deleted_at = pg_catalog.now()
    where user_id = v_user_id and id = p_id and sync_version = p_expected_version
    returning customers.sync_version into v_version;
    if found then
      v_deleted := true;
    else
      select sync_version, is_deleted into v_version, v_deleted from public.customers
      where user_id = v_user_id and id = p_id;
    end if;
  elsif p_store = 'expenses' then
    update public.expenses set is_deleted = true, deleted_at = pg_catalog.now()
    where user_id = v_user_id and id = p_id and sync_version = p_expected_version
    returning expenses.sync_version into v_version;
    if found then
      v_deleted := true;
    else
      select sync_version, is_deleted into v_version, v_deleted from public.expenses
      where user_id = v_user_id and id = p_id;
    end if;
  else
    raise exception 'Unsupported local data store';
  end if;

  return query select v_version is null or v_deleted, v_version;
end;
$$;

revoke all on function public.sync_user_record(text, jsonb, bigint) from public, anon;
revoke all on function public.delete_user_record(text, uuid, bigint) from public, anon;
grant execute on function public.sync_user_record(text, jsonb, bigint) to authenticated;
grant execute on function public.delete_user_record(text, uuid, bigint) to authenticated;

create or replace function public.migrate_user_record(
  p_store text,
  p_payload jsonb
)
returns table (applied boolean, row_id uuid, sync_version bigint)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_applied boolean;
  v_row_id uuid;
  v_sync_version bigint;
  v_remote jsonb;
  v_same boolean := false;
begin
  if v_user_id is null or (p_payload ->> 'user_id')::uuid is distinct from v_user_id then
    raise exception 'Authenticated user does not own this record';
  end if;
  if p_store not in ('entries', 'customers', 'expenses') then
    raise exception 'Unsupported local data store';
  end if;

  select result.applied, result.row_id, result.sync_version
  into v_applied, v_row_id, v_sync_version
  from public.sync_user_record(p_store, p_payload, null) as result;

  if p_store = 'entries' then
    select pg_catalog.to_jsonb(target), target.id, target.sync_version
    into v_remote, v_row_id, v_sync_version
    from public.journal_entries as target
    where target.user_id = v_user_id
      and target.installation_id = (p_payload ->> 'installation_id')::uuid
      and target.local_id = (p_payload ->> 'local_id')::bigint
    for update;
  elsif p_store = 'customers' then
    select pg_catalog.to_jsonb(target), target.id, target.sync_version
    into v_remote, v_row_id, v_sync_version
    from public.customers as target
    where target.user_id = v_user_id
      and target.installation_id = (p_payload ->> 'installation_id')::uuid
      and target.local_id = (p_payload ->> 'local_id')::bigint
    for update;
  elsif p_store = 'expenses' then
    select pg_catalog.to_jsonb(target), target.id, target.sync_version
    into v_remote, v_row_id, v_sync_version
    from public.expenses as target
    where target.user_id = v_user_id
      and target.installation_id = (p_payload ->> 'installation_id')::uuid
      and target.local_id = (p_payload ->> 'local_id')::bigint
    for update;
  end if;

  if found then
    v_same :=
      (v_remote - 'id' - 'sync_version' - 'updated_at' - 'created_at')
        = (p_payload - 'id' - 'sync_version' - 'updated_at' - 'created_at')
      and (v_remote ->> 'created_at')::timestamptz
        is not distinct from (p_payload ->> 'created_at')::timestamptz;
    return query select v_same, v_row_id, v_sync_version;
    return;
  end if;

  return query select coalesce(v_applied, false), v_row_id, v_sync_version;
end;
$$;

create or replace function public.verify_user_migration(
  p_installation_id uuid,
  p_source_db_version integer,
  p_store_counts jsonb,
  p_records jsonb,
  p_settings jsonb,
  p_invoice_counter jsonb
)
returns table (verified boolean, record_versions jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_store text;
  v_table text;
  v_record jsonb;
  v_remote jsonb;
  v_record_id uuid;
  v_local_id bigint;
  v_sync_version bigint;
  v_actual_count bigint;
  v_key text;
  v_setting jsonb;
  v_remote_value jsonb;
  v_remote_version bigint;
  v_invoice_date date;
  v_expected_sequence bigint;
  v_actual_sequence bigint;
  v_versions jsonb := '[]'::jsonb;
  v_settings_installation_id constant uuid := '00000000-0000-0000-0000-000000000000';
begin
  if v_user_id is null or p_installation_id is null then
    raise exception 'Authenticated user and installation are required';
  end if;
  if pg_catalog.jsonb_typeof(p_records) is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_settings) is distinct from 'array'
    or pg_catalog.jsonb_typeof(p_store_counts) is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_invoice_counter) is distinct from 'object' then
    raise exception 'Migration verification payload is invalid';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':' || p_installation_id::text, 0)
  );

  -- Lock order is installation identity, sorted setting keys, then invoice-counter identity.
  -- Do not row-lock records: their triggers may acquire the installation lock after tuple locking.
  -- Custom transactions taking these identities in another order can deadlock; retry 40P01/40001.
  for v_store, v_table in
    select pairs.store_name, pairs.table_name
    from (values
      ('entries', 'journal_entries'),
      ('customers', 'customers'),
      ('expenses', 'expenses')
    ) as pairs(store_name, table_name)
  loop
    if pg_catalog.jsonb_typeof(p_records -> v_store) is distinct from 'array'
      or pg_catalog.jsonb_array_length(p_records -> v_store)
        <> coalesce((p_store_counts ->> v_store)::bigint, -1) then
      return query select false, v_versions;
      return;
    end if;

    execute pg_catalog.format(
      'select count(*) from public.%I where user_id = $1 and installation_id = $2',
      v_table
    ) into v_actual_count using v_user_id, p_installation_id;
    if v_actual_count <> pg_catalog.jsonb_array_length(p_records -> v_store) then
      return query select false, v_versions;
      return;
    end if;

    for v_record in
      select item.value from pg_catalog.jsonb_array_elements(p_records -> v_store) as item(value)
    loop
      execute pg_catalog.format(
        'select pg_catalog.to_jsonb(target), target.id, target.local_id, target.sync_version
         from public.%I as target
         where target.user_id = $1 and target.installation_id = $2 and target.local_id = $3',
        v_table
      )
      into v_remote, v_record_id, v_local_id, v_sync_version
      using v_user_id, p_installation_id, (v_record ->> 'local_id')::bigint;

      if v_remote is null
        or v_remote ->> 'sync_version' is distinct from v_record ->> 'sync_version'
        or (v_remote - 'sync_version' - 'updated_at' - 'created_at')
          is distinct from (v_record - 'sync_version' - 'updated_at' - 'created_at')
        or (v_remote ->> 'created_at')::timestamptz
          is distinct from (v_record ->> 'created_at')::timestamptz then
        return query select false, v_versions;
        return;
      end if;

      v_versions := v_versions || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'store', v_store,
          'id', v_record_id,
          'local_id', v_local_id,
          'sync_version', v_sync_version
        )
      );
    end loop;
  end loop;

  if pg_catalog.jsonb_array_length(p_settings)
    <> coalesce((p_store_counts ->> 'settings')::bigint, -1) then
    return query select false, v_versions;
    return;
  end if;

  for v_key in
    select distinct item.value ->> 'key'
    from pg_catalog.jsonb_array_elements(p_settings) as item(value)
    order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(v_user_id::text || ':' || v_key, 0)
    );
  end loop;

  for v_setting in
    select item.value from pg_catalog.jsonb_array_elements(p_settings) as item(value)
  loop
    select target.value, target.sync_version
    into v_remote_value, v_remote_version
    from public.user_settings as target
    where target.user_id = v_user_id
      and target.key = v_setting ->> 'key'
      and target.source_installation_id = v_settings_installation_id;
    if v_remote_version is null
      or v_remote_value is distinct from v_setting -> 'value'
      or v_remote_version is distinct from (v_setting ->> 'sync_version')::bigint then
      return query select false, v_versions;
      return;
    end if;
  end loop;

  if p_invoice_counter <> '{}'::jsonb then
    if not (p_invoice_counter ? 'invoice_date')
      or not (p_invoice_counter ? 'sequence') then
      raise exception 'Invoice counter verification payload is invalid';
    end if;
    v_invoice_date := (p_invoice_counter ->> 'invoice_date')::date;
    v_expected_sequence := (p_invoice_counter ->> 'sequence')::bigint;
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        v_user_id::text || ':invoice-counter:' || v_invoice_date::text,
        0
      )
    );
    select target.sequence
    into v_actual_sequence
    from public.invoice_counters as target
    where target.user_id = v_user_id and target.invoice_date = v_invoice_date;
    if v_actual_sequence is null or v_actual_sequence is distinct from v_expected_sequence then
      return query select false, v_versions;
      return;
    end if;
  end if;

  update public.migration_runs
  set status = 'verified',
      store_counts = p_store_counts,
      source_db_version = p_source_db_version,
      last_error = null,
      completed_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  where user_id = v_user_id and installation_id = p_installation_id;
  if not found then
    raise exception 'Migration run was not initialized';
  end if;

  return query select true, v_versions;
end;
$$;

revoke all on function public.verify_user_migration(uuid, integer, jsonb, jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.migrate_user_record(text, jsonb) from public, anon;
grant execute on function public.verify_user_migration(uuid, integer, jsonb, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.migrate_user_record(text, jsonb) to authenticated;

-- Drop the table last, once no function references it. Its
-- policy, indexes and triggers are removed with it.
drop table if exists public.payments cascade;
