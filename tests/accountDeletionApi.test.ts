import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import endpoint from '../api/account-deletion';

const fetchMock = vi.fn();
const marker = {
  user_id: 'user-1',
  email: 'person@example.test',
  requested_at: new Date().toISOString(),
  purge_after: new Date(Date.now() + 14 * 86400000).toISOString(),
  cancelled_at: null as string | null,
  requested_mail_sent_at: null,
  cancelled_mail_sent_at: null,
};

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://supabase.example.test');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-key');
  vi.stubEnv('BREVO_API_KEY', 'brevo-key');
  vi.stubEnv('BREVO_SENDER_EMAIL', 'sender@example.test');
  vi.stubEnv('CRON_SECRET', 'cron-secret');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function notify(action: string) {
  return endpoint.fetch(new Request('https://app.example.test/api/account-deletion', {
    method: 'POST',
    headers: { Authorization: 'Bearer user-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  }));
}

describe('account deletion Web Standard endpoint', () => {
  it.each(['requested', 'cancelled'] as const)('sends and stamps the %s notification', async (kind) => {
    const row = { ...marker, cancelled_at: kind === 'cancelled' ? new Date().toISOString() : null };
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/v1/user')) return Response.json({ id: row.user_id, email: row.email });
      if (url.includes('/rest/v1/account_deletions') && init?.method === 'PATCH') {
        return new Response(null, { status: 204 });
      }
      if (url.includes('/rest/v1/account_deletions')) return Response.json([row]);
      if (url === 'https://api.brevo.com/v3/smtp/email') return Response.json({ messageId: 'test' });
      throw new Error(`Unexpected URL: ${url}`);
    });

    const response = await notify(`notify-${kind}`);
    expect(await response.json()).toEqual({ sent: true });
    const brevoCall = fetchMock.mock.calls.find(([url]) => url.includes('api.brevo.com'));
    expect(JSON.parse(brevoCall![1].body)).toMatchObject({
      sender: { email: 'sender@example.test' },
      to: [{ email: row.email }],
    });
    const stamp = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(stamp![1].body)).toHaveProperty(`${kind}_mail_sent_at`);
  });

  it('rejects unauthenticated notifications without calling Brevo', async () => {
    const response = await endpoint.fetch(new Request('https://app.example.test/api/account-deletion', {
      method: 'POST', body: JSON.stringify({ action: 'notify-requested' }),
    }));
    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('checks the cron secret on the same Web Standard export', async () => {
    const response = await endpoint.fetch(new Request('https://app.example.test/api/account-deletion?action=cron'));
    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
