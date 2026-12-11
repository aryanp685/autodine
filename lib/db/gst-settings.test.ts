import { describe, expect, it } from 'vitest';
import { loadGstSettings, NOT_READY } from './gst-settings';

function supabaseStub(result: { data: unknown; error: { code: string; message: string } | null }) {
  return {
    from: () => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.maybeSingle = () => Promise.resolve(result);
      return chain;
    },
  };
}

describe('loadGstSettings', () => {
  it.each(['42P01', '42703', 'PGRST204', 'PGRST205'])('reports missing schema code %s as not ready', async (code) => {
    const result = await loadGstSettings(
      supabaseStub({ data: null, error: { code, message: 'schema is not available' } }) as never,
      'r-1',
    );
    expect(result).toEqual(NOT_READY);
  });

  it('does not mislabel a permissions error that names the GST table as a missing migration', async () => {
    await expect(
      loadGstSettings(
        supabaseStub({
          data: null,
          error: { code: '42501', message: 'permission denied for table restaurant_gst_config' },
        }) as never,
        'r-1',
      ),
    ).rejects.toThrow('Could not load the GST configuration: permission denied for table restaurant_gst_config');
  });
});
