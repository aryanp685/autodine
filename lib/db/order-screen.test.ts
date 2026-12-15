import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  readPublicRestaurant: vi.fn(),
}));

vi.mock('@/lib/supabase/env', () => ({ isSupabaseConfigured: true }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock('@/lib/db/public-restaurant', () => ({ readPublicRestaurant: mocks.readPublicRestaurant }));

import { getOrderScreenData } from './order-screen';

beforeEach(() => {
  mocks.createSupabaseServerClient.mockReset();
  mocks.readPublicRestaurant.mockReset();
});

describe('guest order-page credentials', () => {
  it('returns not found for a malformed token without creating a client or calling the UUID RPC', async () => {
    await expect(getOrderScreenData('restaurant', 'OR-12345', 'malformed-token')).resolves.toBeNull();

    expect(mocks.createSupabaseServerClient).not.toHaveBeenCalled();
    expect(mocks.readPublicRestaurant).not.toHaveBeenCalled();
  });
});

describe('paid guest review destination', () => {
  it('reads only the requested outlet link and hides missing or unsafe links', async () => {
    const client = { rpc: vi.fn().mockResolvedValue({ data: { id: 'order', payment_status: 'paid' } }) };
    mocks.createSupabaseServerClient.mockResolvedValue(client);
    for (const [slug, link, expected] of [
      ['north', 'https://g.page/r/North/review', 'https://g.page/r/North/review'],
      ['south', 'https://maps.app.goo.gl/South?g_st=ic', 'https://maps.app.goo.gl/South?g_st=ic'],
      ['empty', null, null],
      ['unsafe', 'https://example.org/review', null],
    ] as const) {
      mocks.readPublicRestaurant.mockResolvedValueOnce({ data: { slug, google_review_url: link } });
      const order = await getOrderScreenData(slug, 'OR-12345', '11111111-2222-3333-4444-555555555555');
      expect(mocks.readPublicRestaurant).toHaveBeenLastCalledWith(client, slug);
      expect(order?.googleReviewUrl).toBe(expected);
    }
  });
});
