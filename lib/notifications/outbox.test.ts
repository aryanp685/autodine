import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendEmail = vi.fn();

vi.mock('@/lib/email/provider', () => ({
  sendEmail: (...args: unknown[]) => sendEmail(...args),
}));

vi.mock('server-only', () => ({}));

const { deliverClaimed, drainNotifications, queueStaffInvitation } = await import('./outbox');

type RpcCall = { name: string; args: Record<string, unknown> };

function fakeAdmin(handlers: Record<string, (args: Record<string, unknown>) => unknown>) {
  const calls: RpcCall[] = [];
  return {
    calls,
    admin: {
      rpc: async (name: string, args: Record<string, unknown> = {}) => {
        calls.push({ name, args });
        const handler = handlers[name];
        return handler ? handler(args) : { data: null, error: { message: 'not mocked' } };
      },
    } as never,
  };
}

const PAYLOAD = {
  restaurantName: 'Tandoor House',
  roleLabel: 'Manager',
  joinUrl: 'https://example.test/join/abc',
  expiresAt: '2026-12-11T00:00:00.000Z',
};

beforeEach(() => {
  sendEmail.mockReset();
});

describe('queueStaffInvitation', () => {
  it('queues through the RPC and returns the row id', async () => {
    const { admin, calls } = fakeAdmin({ enqueue_notification: () => ({ data: 'row-1', error: null }) });
    const id = await queueStaffInvitation(admin, { restaurantId: 'rest-1', recipient: 'a@b.co', ...PAYLOAD });
    expect(id).toBe('row-1');
    expect(calls[0]).toMatchObject({
      name: 'enqueue_notification',
      args: { p_restaurant_id: 'rest-1', p_kind: 'staff_invitation', p_recipient: 'a@b.co' },
    });
  });

  it('returns null when the write is refused, so the caller can fall back', async () => {
    const { admin } = fakeAdmin({ enqueue_notification: () => ({ data: null, error: { message: 'no' } }) });
    expect(await queueStaffInvitation(admin, { restaurantId: 'rest-1', recipient: 'a@b.co', ...PAYLOAD })).toBeNull();
  });
});

describe('deliverClaimed', () => {
  it('marks a delivered message sent', async () => {
    sendEmail.mockResolvedValue({ outcome: 'delivered' });
    const { admin, calls } = fakeAdmin({ finish_notification: () => ({ data: 'sent', error: null }) });
    const outcome = await deliverClaimed(admin, { id: 'row-1', kind: 'staff_invitation', recipient: 'a@b.co', payload: PAYLOAD });
    expect(outcome).toBe('sent');
    expect(calls[0]).toMatchObject({ name: 'finish_notification', args: { p_id: 'row-1', p_ok: true } });
  });

  it('leaves a transient failure queued for the cron', async () => {
    sendEmail.mockResolvedValue({ outcome: 'failed' });
    const { admin, calls } = fakeAdmin({ finish_notification: () => ({ data: 'retry', error: null }) });
    const outcome = await deliverClaimed(admin, { id: 'row-2', kind: 'staff_invitation', recipient: 'a@b.co', payload: PAYLOAD });
    expect(outcome).toBe('retry');
    expect(calls[0].args).toMatchObject({ p_ok: false, p_error: 'failed', p_max_attempts: 5 });
  });

  it('closes a permanent refusal instead of retrying it forever', async () => {
    for (const outcome of ['invalid_recipient', 'not_configured']) {
      sendEmail.mockResolvedValue({ outcome });
      const { admin, calls } = fakeAdmin({ finish_notification: () => ({ data: 'dead', error: null }) });
      const result = await deliverClaimed(admin, { id: 'row-3', kind: 'staff_invitation', recipient: 'a@b.co', payload: PAYLOAD });
      expect(result).toBe('dead');
      expect(calls[0].args).toMatchObject({ p_max_attempts: 1 });
    }
  });

  it('kills a row whose kind or payload cannot be rebuilt, without sending anything', async () => {
    const { admin, calls } = fakeAdmin({ finish_notification: () => ({ data: 'dead', error: null }) });
    const outcome = await deliverClaimed(admin, { id: 'row-4', kind: 'something_else', recipient: 'a@b.co', payload: {} });
    expect(outcome).toBe('dead');
    expect(sendEmail).not.toHaveBeenCalled();
    expect(calls[0].args).toMatchObject({ p_max_attempts: 1 });
  });
});

describe('drainNotifications', () => {
  const row = (id: string) => ({ id, kind: 'staff_invitation', recipient: 'a@b.co', payload: PAYLOAD });

  it('counts what each claimed row did', async () => {
    sendEmail
      .mockResolvedValueOnce({ outcome: 'delivered' })
      .mockResolvedValueOnce({ outcome: 'failed' })
      .mockResolvedValueOnce({ outcome: 'invalid_recipient' });
    const { admin } = fakeAdmin({
      claim_notifications: () => ({ data: [row('1'), row('2'), row('3')], error: null }),
      finish_notification: (args) => ({ data: args.p_ok ? 'sent' : args.p_max_attempts === 1 ? 'dead' : 'retry', error: null }),
    });
    expect(await drainNotifications(admin, 20)).toEqual({ claimed: 3, sent: 1, retry: 1, dead: 1, skipped: 0 });
  });

  it('does not let one bad row stop the rest', async () => {
    sendEmail.mockResolvedValue({ outcome: 'delivered' });
    const { admin } = fakeAdmin({
      claim_notifications: () => ({ data: [row('boom'), row('fine')], error: null }),
      finish_notification: (args) => {
        if (args.p_id === 'boom') throw new Error('network');
        return { data: 'sent', error: null };
      },
    });
    const summary = await drainNotifications(admin, 20);
    expect(summary).toEqual({ claimed: 2, sent: 1, retry: 0, dead: 0, skipped: 1 });
  });

  it('sends nothing when the claim fails', async () => {
    const { admin } = fakeAdmin({ claim_notifications: () => ({ data: null, error: { message: 'down' } }) });
    expect(await drainNotifications(admin, 20)).toEqual({ claimed: 0, sent: 0, retry: 0, dead: 0, skipped: 0 });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
