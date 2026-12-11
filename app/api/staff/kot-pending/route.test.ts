import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staff: null as unknown,
  printerState: null as unknown,
  canUseKot: vi.fn(),
  loadPending: vi.fn(),
}));
vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff),
}));
vi.mock('@/lib/db/kot', () => ({
  canUseKot: (...args: unknown[]) => mocks.canUseKot(...args),
  loadPendingAutoPrintKots: (...args: unknown[]) => mocks.loadPending(...args),
}));
vi.mock('@/lib/db/printers', () => ({
  loadRestaurantPrinterState: () => Promise.resolve(mocks.printerState),
}));

import { GET } from './route';

const staff = {
  ok: true,
  context: {
    supabase: {},
    restaurantId: 'restaurant-1',
    restaurantName: 'Saffron & Smoke',
    timezone: 'Asia/Kolkata',
    role: 'owner',
  },
};

beforeEach(() => {
  mocks.staff = staff;
  mocks.printerState = { printers: [] };
  mocks.canUseKot.mockReset().mockReturnValue(true);
  mocks.loadPending.mockReset().mockResolvedValue([]);
});

describe('GET /api/staff/kot-pending unavailable reads', () => {
  it('pauses auto-print when saved printer configuration cannot be read', async () => {
    mocks.printerState = { printers: [], unavailable: 'Saved printers could not be loaded.' };

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error).toContain('KOT auto-print is paused');
    expect(mocks.loadPending).not.toHaveBeenCalled();
  });

  it('returns an unavailable response instead of an empty queue when ticket loading fails', async () => {
    mocks.printerState = {
      printers: [
        {
          id: 'printer-1',
          name: 'Kitchen',
          printerType: 'thermal',
          autoPrintKot: true,
          connectionType: 'windows_bridge',
        },
      ],
    };
    mocks.loadPending.mockRejectedValueOnce(new Error('connection reset'));

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error).toContain('Pending KOTs could not be read');
  });

  it('returns a healthy empty state when there are no configured auto-print printers', async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ hasAutoPrinters: false, tickets: [], printers: [] });
    expect(mocks.loadPending).not.toHaveBeenCalled();
  });
});
