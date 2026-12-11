import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const mocks = vi.hoisted(() => ({
  staff: null as unknown,
  dashboard: vi.fn(),
  outlet: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff),
}));
vi.mock('@/lib/db/dashboard-screen', () => ({
  getDashboardScreenData: (...args: unknown[]) => mocks.dashboard(...args),
}));
vi.mock('@/lib/db/outlet-bar', () => ({
  getOutletBar: (...args: unknown[]) => mocks.outlet(...args),
}));
vi.mock('@/components/screens/DashboardScreen', () => ({
  Dashboard: () => <div data-testid="dashboard-overview" />,
}));

import DashboardPage from './page';

beforeEach(() => {
  mocks.staff = null;
  mocks.dashboard.mockReset().mockResolvedValue(null);
  mocks.outlet.mockReset().mockResolvedValue(null);
});

describe('dashboard overview role boundary', () => {
  it('sends a waiter to Orders before loading financial overview data', async () => {
    mocks.staff = { ok: true, context: { role: 'waiter' } };

    await expect(DashboardPage()).rejects.toThrow('redirect:/dashboard/orders');
    expect(mocks.dashboard).not.toHaveBeenCalled();
    expect(mocks.outlet).not.toHaveBeenCalled();
  });

  it('keeps the overview available to owner and manager', async () => {
    mocks.staff = { ok: true, context: { role: 'owner' } };

    const tree = await DashboardPage();

    expect(renderToStaticMarkup(tree)).toContain('data-testid="dashboard-overview"');
    expect(mocks.dashboard).toHaveBeenCalledOnce();
    expect(mocks.outlet).toHaveBeenCalledOnce();
  });
});
