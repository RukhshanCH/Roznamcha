-- Fix: verify_user_migration must not rely on PL/pgSQL FOUND after
-- EXECUTE ... INTO. Measured live (2026-11-30): the dynamic per-record
-- lookup returns the row (all INTO targets populated, every field
-- comparison equal) while FOUND still reads false in some sessions,
-- so the function's "if not found or ..." check failed the whole
-- verification on perfectly matching data ("Atomic migration
-- verification failed"). Existence is now tested on the fetched
-- values themselves (EXECUTE/SELECT ... INTO sets the targets to
-- NULL when no row matches), which is deterministic.
-- The two plain SELECT ... INTO checks in the same function
-- (settings, invoice counter) get the same treatment for safety.
-- Everything else is byte-identical to the deployed function.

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
      ('expenses', 'expenses'),
      ('payments', 'payments')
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
