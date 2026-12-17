import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The People screen's loader.
 *
 * What it must never do is turn a failed read into an empty team: an owner who
 * sees "0 people" and no error will believe their staff were removed. Every
 * failure path here therefore produces a sentence, and the tests below pin
 * that.
 *
 * The SQL itself is not covered here. The RPCs, the last-owner rule and the
 * single-use redemption are database behaviour and are only verifiable against
 * a real Postgres.
 */

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
}));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.result),
}));

import { getTeamScreenData, homeForRole, roleLabel } from './team';

type Row = Record<string, unknown>;

function fakeSupabase({
  history = [] as Row[] | null,
  members = [] as Row[],
  invites = [] as Row[],
  membersError = null as { message: string } | null,
  invitesError = null as { message: string } | null,
  membersReject = false,
  invitesReject = false,
  onRpc,
}: {
  history?: Row[] | null;
  members?: Row[];
  invites?: Row[];
  membersError?: { message: string } | null;
  invitesError?: { message: string } | null;
  membersReject?: boolean;
  invitesReject?: boolean;
  onRpc?: () => void;
}) {
  const from = () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      is: () => chain,
      order: () => chain,
      limit: () => chain,
      then: (onFulfilled?: unknown, onRejected?: unknown) =>
        (invitesReject
          ? Promise.reject(new Error('connection reset'))
          : Promise.resolve({ data: invites, error: invitesError })
        ).then(onFulfilled as () => unknown, onRejected as () => unknown),
    };
    return chain;
  };

  const rpc = (name: string) => {
    onRpc?.();
    if (name === 'list_staff_security_audit') {
      if (!history) return Promise.reject(new Error('offline'));
      return Promise.resolve({ data: history, error: null });
    }
    if (membersReject) return Promise.reject(new Error('connection reset'));
    return Promise.resolve({ data: membersError ? null : members, error: membersError });
  };

  return { from, rpc } as never;
}

function signedIn(supabase: unknown, role = 'owner') {
  return {
    ok: true as const,
    context: { supabase, restaurantId: 'r-1', restaurantName: 'Maddi', role },
  };
}

beforeEach(() => {
  mocks.staff.result = null;
});

describe('team data', () => {
  it('is null when there is no restaurant to read', async () => {
    mocks.staff.result = { ok: false, reason: 'signed-out' };
    expect(await getTeamScreenData()).toBeNull();
  });

  it('does not even ask the database for a kitchen login', async () => {
    let asked = false;
    mocks.staff.result = signedIn(fakeSupabase({ onRpc: () => (asked = true) }), 'kitchen');

    const data = await getTeamScreenData();

    expect(asked).toBe(false);
    expect(data?.canManage).toBe(false);
    expect(data?.members).toEqual([]);
  });

  it('lists people with the name, email and role the screen draws', async () => {
    const joined = '2026-10-01T09:00:00.000Z';
    mocks.staff.result = signedIn(
      fakeSupabase({
        members: [
          {
            membership_id: 'm-1',
            user_id: 'u-1',
            role: 'owner',
            full_name: 'Asha Rao',
            email: 'asha@example.test',
            joined_at: joined,
            is_self: true,
          },
          {
            membership_id: 'm-2',
            user_id: 'u-2',
            role: 'kitchen',
            full_name: null,
            email: 'cook@example.test',
            joined_at: joined,
            is_self: false,
          },
        ],
        invites: [],
      }),
    );

    const data = await getTeamScreenData();

    expect(data?.canManage).toBe(true);
    expect(data?.isOwner).toBe(true);
    expect(data?.members).toHaveLength(2);
    expect(data?.members[0]).toMatchObject({ name: 'Asha Rao', isSelf: true, role: 'owner' });
    // A person who never filled a name in is still identifiable by email.
    expect(data?.members[1]).toMatchObject({ name: null, email: 'cook@example.test' });
  });

  it('marks an invitation that has run out of time', async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 86_400_000).toISOString();
    mocks.staff.result = signedIn(
      fakeSupabase({
        members: [],
        invites: [
          { id: 'i-1', role: 'cashier', created_at: past, expires_at: past },
          { id: 'i-2', role: 'kitchen', created_at: past, expires_at: future },
        ],
      }),
    );

    const data = await getTeamScreenData();

    expect(data?.invites.map((invite) => invite.expired)).toEqual([true, false]);
  });

  it('says the team could not be read instead of showing an empty team', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({ membersError: { message: 'function public.list_staff_members does not exist' } }),
    );

    const data = await getTeamScreenData();

    expect(data?.members).toEqual([]);
    expect(data?.unavailable).toMatch(/could not be read/i);
    expect(data?.unavailable).toMatch(/migration/i);
  });

  it('still lists the team when only the invitations failed', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        members: [
          {
            membership_id: 'm-1',
            user_id: 'u-1',
            role: 'owner',
            full_name: 'Asha Rao',
            email: 'asha@example.test',
            joined_at: '2026-10-01T09:00:00.000Z',
            is_self: true,
          },
        ],
        invitesError: { message: 'permission denied' },
      }),
    );

    const data = await getTeamScreenData();

    expect(data?.members).toHaveLength(1);
    expect(data?.invites).toEqual([]);
    expect(data?.invitesUnavailable).toBe(true);
    expect(data?.unavailable).toMatch(/invitations could not be read/i);
  });

  it('keeps Settings available when an invitation read rejects instead of returning an error result', async () => {
    mocks.staff.result = signedIn(fakeSupabase({ invitesReject: true }));

    const data = await getTeamScreenData();

    expect(data?.members).toEqual([]);
    expect(data?.invites).toEqual([]);
    expect(data?.invitesUnavailable).toBe(true);
    expect(data?.unavailable).toMatch(/invitations could not be read/i);
  });

  it('returns an unavailable state when the staff-list read rejects', async () => {
    mocks.staff.result = signedIn(fakeSupabase({ membersReject: true }));

    const data = await getTeamScreenData();

    expect(data?.members).toEqual([]);
    expect(data?.invitesUnavailable).toBe(true);
    expect(data?.unavailable).toMatch(/team list could not be read/i);
  });
});

/**
 * Where each role lands.
 *
 * This is the difference between a new kitchen login arriving on the board and
 * arriving on a wall that says "not your role" -- so it is worth pinning in
 * one line each.
 */
describe('where a role works', () => {
  it('sends each role to its own screen', () => {
    expect(homeForRole('owner')).toBe('/dashboard');
    expect(homeForRole('manager')).toBe('/dashboard');
    expect(homeForRole('cashier')).toBe('/cashier');
    expect(homeForRole('waiter')).toBe('/dashboard/orders');
    expect(homeForRole('kitchen')).toBe('/kitchen');
  });

  it('names the roles the way the product does', () => {
    expect(roleLabel('owner')).toBe('Owner');
    expect(roleLabel('manager')).toBe('Manager');
    expect(roleLabel('cashier')).toBe('Cashier');
    expect(roleLabel('waiter')).toBe('Waiter');
    expect(roleLabel('kitchen')).toBe('Kitchen');
  });
});

it('projects team activity without exposing identifiers or additional metadata', async () => {
  mocks.staff.result = signedIn(fakeSupabase({
    members: [{ user_id: 'u1', full_name: 'Riya' }, { user_id: 'u2', full_name: 'Aman' }],
    history: [{ event_type: 'staff_member.role_changed', target_type: 'membership',
      actor_id: 'u1', created_at: '2026-12-17T09:00:00Z',
      metadata: { old_role: 'waiter', new_role: 'cashier', member_user_id: 'u2', private: 'hidden' } }],
  }), 'manager');
  expect((await getTeamScreenData())?.history).toEqual([{
    event: 'Role changed · Aman · Waiter → Cashier', actor: 'Riya', createdAt: '2026-12-17T09:00:00Z',
  }]);
});

it('distinguishes unavailable history from no activity without breaking team access', async () => {
  mocks.staff.result = signedIn(fakeSupabase({ history: null }));
  expect(await getTeamScreenData()).toMatchObject({ canManage: true, history: null });
});
