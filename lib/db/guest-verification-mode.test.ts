import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Database } from './database';
import { getGuestVerificationMode, parseGuestVerificationMode } from './guest-verification-mode';

function supabaseAnswer(data: unknown, error: unknown = null) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({ data, error })),
  };
  return {
    client: { from: vi.fn(() => query) } as unknown as SupabaseClient<Database>,
    query,
  };
}

afterEach(() => vi.restoreAllMocks());

describe('parseGuestVerificationMode', () => {
  it.each(['code', 'scan_confirm', 'scan'] as const)('accepts the explicit %s value', (mode) => {
    expect(parseGuestVerificationMode(mode)).toBe(mode);
  });

  it.each([null, undefined, '', 'unknown', 'telepathy'])('keeps an absent or invalid value unknown (%s)', (value) => {
    expect(parseGuestVerificationMode(value)).toBe('unknown');
  });
});

describe('getGuestVerificationMode', () => {
  it.each(['code', 'scan_confirm', 'scan'] as const)('returns the saved %s mode', async (mode) => {
    const { client, query } = supabaseAnswer({ guest_verification_mode: mode });

    await expect(getGuestVerificationMode(client, 'restaurant-1')).resolves.toBe(mode);
    expect(client.from).toHaveBeenCalledWith('restaurants');
    expect(query.select).toHaveBeenCalledWith('guest_verification_mode');
    expect(query.eq).toHaveBeenCalledWith('id', 'restaurant-1');
  });

  it('fails closed when the row is missing, invalid, or unreadable', async () => {
    const missing = supabaseAnswer(null);
    await expect(getGuestVerificationMode(missing.client, 'restaurant-1')).resolves.toBe('unknown');

    const invalid = supabaseAnswer({ guest_verification_mode: 'telepathy' });
    await expect(getGuestVerificationMode(invalid.client, 'restaurant-1')).resolves.toBe('unknown');

    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const unreadable = supabaseAnswer(null, { message: 'permission denied' });
    await expect(getGuestVerificationMode(unreadable.client, 'restaurant-1')).resolves.toBe('unknown');
    expect(log).toHaveBeenCalledOnce();
  });
});
