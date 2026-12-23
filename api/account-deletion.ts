// Item 76: account-deletion emails + daily purge cron.
//
// The deletion request itself is recorded by the
// request_account_deletion RPC (migration 20261222120000);
// this endpoint only sends the emails and runs the purge,
// because both need secrets that must never reach the
// browser:
//
//   SUPABASE_URL               project URL
//   SUPABASE_SERVICE_ROLE_KEY  service-role key (server only)
//   BREVO_API_KEY              Brevo transactional API key
//   BREVO_SENDER_EMAIL         verified sender address
//   CRON_SECRET                shared secret for the cron
//
// Actions:
//   POST { action: "notify-requested" | "notify-cancelled" }
//     with the user's access token. Sends that email once,
//     verified against the marker row, and stamps it.
//   GET ?action=cron with Authorization: Bearer CRON_SECRET
//     (Vercel Cron). Sends the 3-day and last-day reminders,
//     and purges accounts whose 14-day grace period ended:
//     subscriptions rows, then the auth user (every data
//     table cascades from auth.users), then the completed
//     email, then the marker row.

interface Marker {
  user_id: string;
  email: string;
  requested_at: string;
  purge_after: string;
  cancelled_at: string | null;
  requested_mail_sent_at: string | null;
  cancelled_mail_sent_at: string | null;
  reminder_3d_sent_at: string | null;
  reminder_1d_sent_at: string | null;
}

const env = (name: string): string => process.env[name] ?? '';

function serviceHeaders(): Record<string, string> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  // New-format secret keys (sb_secret_...) are not JWTs:
  // Supabase requires them on the apikey header only, and
  // rejects them parsed as a Bearer JWT. Legacy service_role
  // keys are JWTs and must also go on Authorization, which
  // is where PostgREST reads the role from.
  if (key.startsWith('sb_')) {
    return { apikey: key, 'Content-Type': 'application/json' };
  }
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
}

async function rest(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: { ...serviceHeaders(), ...(init.headers ?? {}) },
  });
}

async function getMarker(userId: string): Promise<Marker | null> {
  const res = await rest(
    `account_deletions?user_id=eq.${userId}&select=*`,
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as Marker[];
  return rows[0] ?? null;
}

async function stampMarker(userId: string, fields: Record<string, string>): Promise<void> {
  await rest(`account_deletions?user_id=eq.${userId}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(fields),
  });
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Karachi',
  });
}

async function sendMail(to: string, subject: string, heading: string, body: string): Promise<boolean> {
  if (!to || !env('BREVO_API_KEY') || !env('BREVO_SENDER_EMAIL')) {
    console.error('sendMail skipped: missing', [
      !to && 'recipient',
      !env('BREVO_API_KEY') && 'BREVO_API_KEY',
      !env('BREVO_SENDER_EMAIL') && 'BREVO_SENDER_EMAIL',
    ].filter(Boolean).join(', '));
    return false;
  }
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': env('BREVO_API_KEY'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: 'Roznamcha', email: env('BREVO_SENDER_EMAIL') },
      to: [{ email: to }],
      subject,
      htmlContent:
        `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1D2942">` +
        `<h2 style="margin:0 0 16px">${heading}</h2>` +
        `<p style="line-height:1.6">${body}</p>` +
        `<p style="line-height:1.6;color:#4B5563">If you did not request this, sign in to Roznamcha and cancel the deletion, or contact support.</p>` +
        `<p style="color:#4B5563">— Roznamcha</p></div>`,
    }),
  });
  if (!res.ok) {
    console.error('Brevo send failed:', res.status, await res.text().catch(() => ''));
  }
  return res.ok;
}

const MAILS = {
  requested: (m: Marker) => ({
    subject: 'Your Roznamcha account is scheduled for deletion',
    heading: 'Account deletion requested',
    body:
      `We received a request to delete your Roznamcha account. ` +
      `Your account and all its data will be permanently deleted on <strong>${formatDate(m.purge_after)}</strong>. ` +
      `Until then your data is kept unchanged, and you can sign in at any time to cancel the deletion.`,
  }),
  cancelled: () => ({
    subject: 'Your Roznamcha account deletion was cancelled',
    heading: 'Account deletion cancelled',
    body:
      `Your account deletion request has been cancelled. ` +
      `Your Roznamcha account and data remain exactly as they were.`,
  }),
  reminder3d: (m: Marker) => ({
    subject: 'Your Roznamcha account will be deleted in 3 days',
    heading: 'Deletion in 3 days',
    body:
      `Your Roznamcha account is scheduled for permanent deletion on <strong>${formatDate(m.purge_after)}</strong>. ` +
      `Sign in before then if you want to cancel and keep your data.`,
  }),
  reminder1d: (m: Marker) => ({
    subject: 'Your Roznamcha account will be deleted tomorrow',
    heading: 'Deletion tomorrow',
    body:
      `This is the last day to cancel. Your Roznamcha account and all its data will be ` +
      `permanently deleted on <strong>${formatDate(m.purge_after)}</strong>. ` +
      `Sign in today if you want to keep your account.`,
  }),
  completed: () => ({
    subject: 'Your Roznamcha account has been deleted',
    heading: 'Account deleted',
    body:
      `Your Roznamcha account and all its cloud data have now been permanently deleted. ` +
      `Thank you for using Roznamcha.`,
  }),
};

async function verifyUser(req: Request): Promise<{ id: string; email: string } | null> {
  const auth = req.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return null;
  const res = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, {
    headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), Authorization: auth },
  });
  if (!res.ok) return null;
  const user = (await res.json()) as { id?: string; email?: string };
  return user.id ? { id: user.id, email: user.email ?? '' } : null;
}

async function handleNotify(req: Request, action: string): Promise<Response> {
  const user = await verifyUser(req);
  if (!user) {
    console.error('notify: user verification failed (check SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)');
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  const marker = await getMarker(user.id);
  if (!marker) {
    console.error('notify: no deletion marker for user', user.id);
    return Response.json({ error: 'no deletion marker' }, { status: 404 });
  }

  const now = Date.now();
  const recent = (iso: string | null) =>
    iso !== null && now - new Date(iso).getTime() < 60 * 60 * 1000;

  if (action === 'notify-requested') {
    if (marker.cancelled_at || marker.requested_mail_sent_at || !recent(marker.requested_at)) {
      return Response.json({ sent: false, reason: 'not applicable' });
    }
    const mail = MAILS.requested(marker);
    const sent = await sendMail(marker.email, mail.subject, mail.heading, mail.body);
    if (sent) await stampMarker(user.id, { requested_mail_sent_at: new Date().toISOString() });
    return Response.json({ sent });
  }

  // notify-cancelled
  if (!marker.cancelled_at || marker.cancelled_mail_sent_at || !recent(marker.cancelled_at)) {
    return Response.json({ sent: false, reason: 'not applicable' });
  }
  const mail = MAILS.cancelled();
  const sent = await sendMail(marker.email, mail.subject, mail.heading, mail.body);
  if (sent) await stampMarker(user.id, { cancelled_mail_sent_at: new Date().toISOString() });
  return Response.json({ sent });
}

async function purgeAccount(marker: Marker): Promise<boolean> {
  // Subscriptions may not cascade (created outside the
  // migration chain); remove explicitly, best effort.
  await rest(`subscriptions?user_id=eq.${marker.user_id}`, { method: 'DELETE' }).catch(() => null);

  const res = await fetch(
    `${env('SUPABASE_URL')}/auth/v1/admin/users/${marker.user_id}`,
    { method: 'DELETE', headers: serviceHeaders() },
  );
  if (!res.ok && res.status !== 404) return false;

  const mail = MAILS.completed();
  await sendMail(marker.email, mail.subject, mail.heading, mail.body);
  await rest(`account_deletions?user_id=eq.${marker.user_id}`, { method: 'DELETE' });
  return true;
}

async function handleCron(req: Request): Promise<Response> {
  const secret = env('CRON_SECRET');
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }

  const res = await rest(
    'account_deletions?cancelled_at=is.null&select=*',
  );
  if (!res.ok) return Response.json({ error: 'marker read failed' }, { status: 502 });
  const markers = (await res.json()) as Marker[];

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  let purged = 0;
  let reminders = 0;

  for (const marker of markers) {
    const remaining = new Date(marker.purge_after).getTime() - now;
    if (remaining <= 0) {
      if (await purgeAccount(marker)) purged += 1;
    } else if (remaining <= day && !marker.reminder_1d_sent_at) {
      const mail = MAILS.reminder1d(marker);
      if (await sendMail(marker.email, mail.subject, mail.heading, mail.body)) {
        await stampMarker(marker.user_id, { reminder_1d_sent_at: new Date().toISOString() });
        reminders += 1;
      }
    } else if (remaining <= 3 * day && !marker.reminder_3d_sent_at) {
      const mail = MAILS.reminder3d(marker);
      if (await sendMail(marker.email, mail.subject, mail.heading, mail.body)) {
        await stampMarker(marker.user_id, { reminder_3d_sent_at: new Date().toISOString() });
        reminders += 1;
      }
    }
  }

  return Response.json({ checked: markers.length, purged, reminders });
}

async function handler(req: Request): Promise<Response> {
  if (!env('SUPABASE_URL') || !env('SUPABASE_SERVICE_ROLE_KEY')) {
    console.error('account-deletion: missing env', [
      !env('SUPABASE_URL') && 'SUPABASE_URL',
      !env('SUPABASE_SERVICE_ROLE_KEY') && 'SUPABASE_SERVICE_ROLE_KEY',
    ].filter(Boolean).join(', '));
    return Response.json({ error: 'server not configured' }, { status: 503 });
  }
  const url = new URL(req.url);
  if (url.searchParams.get('action') === 'cron') return handleCron(req);

  if (req.method !== 'POST') {
    return Response.json({ error: 'method not allowed' }, { status: 405 });
  }
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  if (body.action === 'notify-requested' || body.action === 'notify-cancelled') {
    return handleNotify(req, body.action);
  }
  return Response.json({ error: 'unknown action' }, { status: 400 });
}

// Standalone Vercel Web Standard handler. The default function
// signature receives Node request/response objects instead.
export default { fetch: handler };
