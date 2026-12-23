// Item 76: account deletion with a 14-day grace period.
//
// The request/cancel/status state lives in Supabase behind
// SECURITY DEFINER RPCs (migration 20261222120000). Emails
// are sent by api/account-deletion.ts, which needs server
// secrets; the notify call is best-effort — the deletion
// schedule stands even if the email cannot be sent.

import { getSupabaseClient } from '@/lib/supabase';

export interface DeletionStatus {
  requestedAt: string;
  purgeAfter: string;
}

/** Pending deletion for the signed-in user, or null. */
export async function getDeletionStatus(): Promise<DeletionStatus | null> {
  const { data, error } = await getSupabaseClient().rpc('get_account_deletion_status');
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return { requestedAt: row.requested_at, purgeAfter: row.purge_after };
}

/** Schedule deletion 14 days out. Returns the purge date. */
export async function requestAccountDeletion(): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc('request_account_deletion');
  if (error) throw error;
  // Awaited: the caller signs out immediately after, and a
  // fire-and-forget fetch can lose that race.
  await notifyDeletionMail('notify-requested');
  return data as string;
}

/** Cancel a pending deletion. */
export async function cancelAccountDeletion(): Promise<void> {
  const { error } = await getSupabaseClient().rpc('cancel_account_deletion');
  if (error) throw error;
  await notifyDeletionMail('notify-cancelled');
}

async function notifyDeletionMail(action: 'notify-requested' | 'notify-cancelled'): Promise<void> {
  try {
    const { data } = await getSupabaseClient().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    const res = await fetch('/api/account-deletion', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      console.error('Deletion email notify failed:', res.status, await res.text().catch(() => ''));
    }
  } catch {
    // Best effort: the schedule/cancel already succeeded.
  }
}
