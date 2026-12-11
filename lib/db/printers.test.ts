import { describe, expect, it, vi } from 'vitest';
import { loadRestaurantPrinterState } from './printers';

function supabaseStub(
  ...responses: Array<{ data: unknown; error: { code?: string; message?: string } | null }>
) {
  let calls = 0;
  const client = {
    from: () => {
      const response = responses[calls++] ?? { data: [], error: null };
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.order = () => chain;
      chain.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(response).then(resolve, reject);
      return chain;
    },
    calls: () => calls,
  };
  return client;
}

describe('loadRestaurantPrinterState', () => {
  it('distinguishes a successfully loaded empty list from a failed read', async () => {
    const supabase = supabaseStub({ data: [], error: null });
    await expect(
      loadRestaurantPrinterState(supabase as never as Parameters<typeof loadRestaurantPrinterState>[0], 'r-1'),
    ).resolves.toEqual({ printers: [] });
    expect(supabase.calls()).toBe(1);
  });

  it('does not retry a transient read error as if it were a schema mismatch', async () => {
    const supabase = supabaseStub({ data: null, error: { code: '08006', message: 'connection reset' } });
    const state = await loadRestaurantPrinterState(
      supabase as never as Parameters<typeof loadRestaurantPrinterState>[0],
      'r-1',
    );
    expect(state.printers).toEqual([]);
    expect(state.unavailable).toMatch(/could not be loaded/i);
    expect(supabase.calls()).toBe(1);
  });

  it('falls back to the base columns when only the newer KOT columns are missing', async () => {
    const supabase = supabaseStub(
      { data: null, error: { code: '42703', message: 'column station_key does not exist' } },
      { data: [], error: null },
    );
    await expect(
      loadRestaurantPrinterState(supabase as never as Parameters<typeof loadRestaurantPrinterState>[0], 'r-1'),
    ).resolves.toEqual({ printers: [] });
    expect(supabase.calls()).toBe(2);
  });

  it('reports a missing printer table instead of claiming that none are saved', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const supabase = supabaseStub({ data: null, error: { code: '42P01', message: 'relation missing' } });
    const state = await loadRestaurantPrinterState(
      supabase as never as Parameters<typeof loadRestaurantPrinterState>[0],
      'r-1',
    );
    expect(state.printers).toEqual([]);
    expect(state.unavailable).toMatch(/database update/i);
    log.mockRestore();
  });
});
