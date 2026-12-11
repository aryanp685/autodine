import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Settings → Tax and money, GST panel.
 *
 * This is the one place a restaurant can start issuing GST documents, so every
 * test here is a fail-closed test: a form that does not carry the exact
 * declaration the mode requires gets a sentence and no write. The two regular
 * profiles are the only ones that exist; composition needs the registration
 * type plus the acknowledgment; normal billing needs the owner's declaration.
 */

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
  redirect: vi.fn(),
  revalidate: vi.fn(),
  state: { upserts: [] as unknown[], counts: {} as Record<string, number> },
}));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    mocks.redirect(url);
    throw new Error(`redirect:${url}`);
  },
}));

vi.mock('next/cache', () => ({ revalidatePath: (path: string) => mocks.revalidate(path) }));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.result),
}));

import { saveGstAction } from './gst-actions';

function supabaseStub() {
  return {
    from(table: string) {
      const chain: Record<string, unknown> = {};
      let writing = false;
      chain.upsert = (patch: unknown) => {
        mocks.state.upserts.push(patch);
        writing = true;
        return chain;
      };
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.then = (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => {
        const value = writing
          ? { data: [{ restaurant_id: 'restaurant-1', config_version: 3 }], error: null }
          : { data: null, error: null, count: mocks.state.counts[table] ?? 0 };
        return Promise.resolve(value).then(resolve, reject);
      };
      return chain;
    },
  };
}

function signedIn(role = 'owner') {
  mocks.staff.result = {
    ok: true,
    context: { role, restaurantId: 'restaurant-1', supabase: supabaseStub() },
  };
}

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const REGISTERED = {
  gstin: '27AAAAA0000A1Z2',
  legalName: 'Spice Route Foods LLP',
  address: '12 Main Road, Indore, Madhya Pradesh',
};

function refusedWith(fragment: string) {
  const url = decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0] ?? ''));
  expect(url).toContain('error=');
  expect(url).toContain(fragment);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.upserts.length = 0;
  mocks.state.counts = {};
  signedIn();
});

describe('normal billing', () => {
  it('is never a silent default: the declaration is required', async () => {
    await expect(saveGstAction(form({ mode: 'off' }))).rejects.toThrow('redirect:');
    refusedWith('Confirm the Normal-Billing declaration');
    expect(mocks.state.upserts).toHaveLength(0);
  });

  it('refuses a restaurant that declares a GST obligation', async () => {
    await expect(
      saveGstAction(form({ mode: 'off', offDeclared: 'on', offHasObligation: 'on' })),
    ).rejects.toThrow('redirect:');
    refusedWith('required to be registered for GST');
    expect(mocks.state.upserts).toHaveLength(0);
  });

  it('records the declaration when it is given', async () => {
    await expect(saveGstAction(form({ mode: 'off', offDeclared: 'on' }))).rejects.toThrow('redirect:');
    expect(mocks.state.upserts).toEqual([
      expect.objectContaining({ mode: 'off', off_declared: true }),
    ]);
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).toContain('GST is off');
  });
});

describe('GST configuration roles', () => {
  it('allows a manager to save, matching the owner/manager database policy', async () => {
    signedIn('manager');

    await expect(saveGstAction(form({ mode: 'off', offDeclared: 'on' }))).rejects.toThrow('redirect:');

    expect(mocks.state.upserts).toEqual([
      expect.objectContaining({ restaurant_id: 'restaurant-1', mode: 'off', off_declared: true }),
    ]);
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).toContain('GST is off');
  });

  it('refuses a cashier before writing the GST configuration', async () => {
    signedIn('cashier');

    await expect(saveGstAction(form({ mode: 'off', offDeclared: 'on' }))).rejects.toThrow('redirect:');

    refusedWith('Only the owner or a manager');
    expect(mocks.state.upserts).toHaveLength(0);
  });
});

describe('registered modes', () => {
  it('refuses an unverifiable GSTIN before any write', async () => {
    await expect(
      saveGstAction(form({ mode: 'regular', ...REGISTERED, gstin: '27AAAAA0000A1Z3', registrationType: 'regular', regularProfile: 'other_than_specified_premises' })),
    ).rejects.toThrow('redirect:');
    refusedWith('GSTIN is not usable');
    expect(mocks.state.upserts).toHaveLength(0);
  });

  it('refuses the 18% profile without the specified-premises attestation', async () => {
    await expect(
      saveGstAction(
        form({ mode: 'regular', ...REGISTERED, registrationType: 'regular', regularProfile: 'specified_premises' }),
      ),
    ).rejects.toThrow('redirect:');
    refusedWith('only for restaurants in specified premises');
    expect(mocks.state.upserts).toHaveLength(0);
  });

  it('refuses a composition GSTIN in regular mode', async () => {
    await expect(
      saveGstAction(form({ mode: 'regular', ...REGISTERED, registrationType: 'composition', regularProfile: 'other_than_specified_premises' })),
    ).rejects.toThrow('redirect:');
    refusedWith('Composition Scheme GSTIN cannot issue GST tax invoices');
    expect(mocks.state.upserts).toHaveLength(0);
  });

  it('refuses composition without the owner acknowledgment', async () => {
    await expect(
      saveGstAction(form({ mode: 'composition', ...REGISTERED, registrationType: 'composition' })),
    ).rejects.toThrow('redirect:');
    expect(mocks.state.upserts).toHaveLength(0);
  });

  it('refuses composition when the menu carries alcohol', async () => {
    mocks.state.counts.items = 1;
    await expect(
      saveGstAction(
        form({ mode: 'composition', ...REGISTERED, registrationType: 'composition', compositionAcknowledged: 'on' }),
      ),
    ).rejects.toThrow('redirect:');
    refusedWith('alcoholic items');
    expect(mocks.state.upserts).toHaveLength(0);
  });

  it('starts composition once the acknowledgment is given and the menu is clean', async () => {
    await expect(
      saveGstAction(
        form({ mode: 'composition', ...REGISTERED, registrationType: 'composition', compositionAcknowledged: 'on' }),
      ),
    ).rejects.toThrow('redirect:');
    expect(mocks.state.upserts).toEqual([
      expect.objectContaining({ mode: 'composition', gstin: '27AAAAA0000A1Z2', state_code: '27', pan: 'AAAAA0000A' }),
    ]);
  });
});
