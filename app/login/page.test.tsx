import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The reported symptom: signed in in one tab, and a second tab opened the
 * sign-in form. A visitor who already holds a live session must be sent into
 * the app instead, and the `next` they carried must stay on this site — and
 * must never point back at /login, which would bounce forever.
 */

const mocks = vi.hoisted(() => ({
  client: { value: null as unknown },
  user: { value: null as unknown },
  redirect: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    mocks.redirect(url);
    throw new Error(`redirect:${url}`);
  },
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: () => Promise.resolve(mocks.client.value),
  getValidStoredUser: () => Promise.resolve(mocks.user.value),
}));

vi.mock('@/components/screens/LoginScreen', () => ({
  LoginScreen: () => null,
}));

import LoginPage from './page';

async function render(query: { error?: string; notice?: string; next?: string } = {}) {
  return LoginPage({ searchParams: Promise.resolve(query) });
}

beforeEach(() => {
  mocks.client.value = { auth: {} };
  mocks.user.value = null;
  mocks.redirect.mockReset();
});

describe('Login page', () => {
  it('sends an already signed-in visitor where they were going', async () => {
    mocks.user.value = { id: 'staff-1' };

    await expect(render({ next: '/dashboard/orders' })).rejects.toThrow(
      'redirect:/dashboard/orders',
    );
  });

  it('falls back to the dashboard when no destination was carried', async () => {
    mocks.user.value = { id: 'staff-1' };

    await expect(render()).rejects.toThrow('redirect:/dashboard');
  });

  it('refuses an off-site destination and a return to this page', async () => {
    mocks.user.value = { id: 'staff-1' };

    await expect(render({ next: 'https://evil.example/login' })).rejects.toThrow(
      'redirect:/dashboard',
    );

    mocks.redirect.mockReset();
    await expect(render({ next: '/login?next=/login' })).rejects.toThrow('redirect:/dashboard');
  });

  it('shows the form when there is no live session', async () => {
    const page = await render({ next: '/dashboard' });

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect((page as { props: unknown }).props).toEqual({
      error: undefined,
      notice: undefined,
      next: '/dashboard',
    });
  });

  it('shows the form when Supabase is not configured, as in demo mode', async () => {
    mocks.client.value = null;

    expect(await render()).toBeTruthy();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
