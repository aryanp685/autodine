import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  requestOrigin: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  signInWithOAuth: vi.fn(),
  consumeAuthActionBudgetForCaller: vi.fn(),
  reportAuthActionBudgetUnavailable: vi.fn(),
  googleCallbackRedirectTo: vi.fn(),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/site-origin', () => ({ requestOrigin: mocks.requestOrigin }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock('@/lib/google-auth', () => ({
  googleCallbackRedirectTo: mocks.googleCallbackRedirectTo,
}));
vi.mock('@/lib/server/auth-action-rate-limit', () => ({
  consumeAuthActionBudgetForCaller: mocks.consumeAuthActionBudgetForCaller,
  reportAuthActionBudgetUnavailable: mocks.reportAuthActionBudgetUnavailable,
}));

import { signInWithGoogleAction } from './google-actions';

function form(mode: 'signin' | 'signup' = 'signin'): FormData {
  const value = new FormData();
  value.set('mode', mode);
  return value;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((destination: string) => {
    throw new Error(`REDIRECT:${destination}`);
  });
  mocks.requestOrigin.mockResolvedValue('https://autodine.example');
  mocks.googleCallbackRedirectTo.mockReturnValue('https://autodine.example/auth/callback');
  mocks.createSupabaseServerClient.mockResolvedValue({
    auth: { signInWithOAuth: mocks.signInWithOAuth },
  });
  mocks.signInWithOAuth.mockResolvedValue({
    data: { url: 'https://accounts.google.com/o/oauth2/auth?client_id=x' },
    error: null,
  });
  mocks.consumeAuthActionBudgetForCaller.mockResolvedValue({ allowed: true });
});

describe('signInWithGoogleAction budget', () => {
  it('refuses to start a Google flow when the caller is over the limit', async () => {
    mocks.consumeAuthActionBudgetForCaller.mockResolvedValueOnce({
      allowed: false,
      reason: 'limited',
      retryAfterSeconds: 300,
    });

    await expect(signInWithGoogleAction(form())).rejects.toThrow(/Too\+many\+Google\+sign-in\+attempts/);

    expect(mocks.consumeAuthActionBudgetForCaller).toHaveBeenCalledWith('googleStart');
    expect(mocks.signInWithOAuth).not.toHaveBeenCalled();
    expect(mocks.redirect.mock.calls[0][0]).toContain('/login?');
  });

  it('returns to the sign-up page when the flow was started from there', async () => {
    mocks.consumeAuthActionBudgetForCaller.mockResolvedValueOnce({
      allowed: false,
      reason: 'limited',
      retryAfterSeconds: 60,
    });

    await expect(signInWithGoogleAction(form('signup'))).rejects.toThrow(/^REDIRECT:/);

    expect(mocks.redirect.mock.calls[0][0]).toContain('/signup?');
  });

  it('starts the flow and reports it when the limiter cannot answer', async () => {
    mocks.consumeAuthActionBudgetForCaller.mockResolvedValueOnce({
      allowed: false,
      reason: 'unavailable',
      retryAfterSeconds: null,
    });

    await expect(signInWithGoogleAction(form())).rejects.toThrow(/^REDIRECT:/);

    expect(mocks.reportAuthActionBudgetUnavailable).toHaveBeenCalledWith('googleStart');
    expect(mocks.signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/auth?client_id=x');
  });

  it('starts the flow without a warning when the caller is inside the limit', async () => {
    await expect(signInWithGoogleAction(form())).rejects.toThrow(/^REDIRECT:/);

    expect(mocks.reportAuthActionBudgetUnavailable).not.toHaveBeenCalled();
    const call = mocks.signInWithOAuth.mock.calls[0][0] as {
      provider: string;
      options: { queryParams?: { prompt?: string }; skipBrowserRedirect?: boolean };
    };
    expect(call.provider).toBe('google');
    expect(call.options.queryParams?.prompt).toBe('select_account');
    expect(call.options.skipBrowserRedirect).toBe(true);
  });
});
