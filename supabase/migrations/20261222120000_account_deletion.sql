-- Item 76: account deletion with a 14-day grace period.
--
-- Requesting deletion only records a marker here; all user
-- data stays intact and the owner can sign in and cancel
-- during the grace period. After purge_after, the daily
-- cron endpoint (api/account-deletion.ts, service role)
-- deletes the auth user, and every data table cascades from
-- auth.users, so the cloud copy is wiped in one step.
--
-- The marker table is RPC-only for signed-in users (same
-- write boundary as the data tables): request, cancel and
-- status go through SECURITY DEFINER functions scoped to
-- auth.uid(). The cron reads and stamps the table with the
-- service role, which bypasses RLS.

create table public.account_deletions (
  user_id uuid primary key,
  email text not null,
  requested_at timestamptz not null default now(),
  purge_after timestamptz not null,
  cancelled_at timestamptz,
  requested_mail_sent_at timestamptz,
  cancelled_mail_sent_at timestamptz,
  reminder_3d_sent_at timestamptz,
  reminder_1d_sent_at timestamptz
);

alter table public.account_deletions enable row level security;
revoke all on public.account_deletions from anon, authenticated;

-- Record (or re-record after a cancel) a deletion request
-- for the signed-in user. Returns the purge date.
create or replace function public.request_account_deletion()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_purge_after timestamptz := now() + interval '14 days';
begin
  if v_user_id is null then
    raise exception 'Sign in before requesting account deletion.';
  end if;

  select u.email into v_email from auth.users u where u.id = v_user_id;

  insert into public.account_deletions (user_id, email, requested_at, purge_after)
  values (v_user_id, coalesce(v_email, ''), now(), v_purge_after)
  on conflict (user_id) do update
    set email = excluded.email,
        requested_at = excluded.requested_at,
        purge_after = excluded.purge_after,
        cancelled_at = null,
        requested_mail_sent_at = null,
        cancelled_mail_sent_at = null,
        reminder_3d_sent_at = null,
        reminder_1d_sent_at = null;

  return v_purge_after;
end;
$$;

-- Cancel a pending deletion. The row is kept (with
-- cancelled_at) so the notification endpoint can verify a
-- recent cancel before sending the cancelled email; the
-- status function treats a cancelled row as no deletion.
create or replace function public.cancel_account_deletion()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_rows integer;
begin
  if v_user_id is null then
    raise exception 'Sign in before cancelling account deletion.';
  end if;

  update public.account_deletions
     set cancelled_at = now(),
         cancelled_mail_sent_at = null
   where user_id = v_user_id
     and cancelled_at is null;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- Pending-deletion status for the signed-in user, or no row.
create or replace function public.get_account_deletion_status()
returns table (requested_at timestamptz, purge_after timestamptz)
language sql
security definer
set search_path = ''
stable
as $$
  select d.requested_at, d.purge_after
    from public.account_deletions d
   where d.user_id = auth.uid()
     and d.cancelled_at is null;
$$;

revoke all on function public.request_account_deletion() from public, anon;
revoke all on function public.cancel_account_deletion() from public, anon;
revoke all on function public.get_account_deletion_status() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;
grant execute on function public.cancel_account_deletion() to authenticated;
grant execute on function public.get_account_deletion_status() to authenticated;
