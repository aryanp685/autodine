// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AccountSecurity } from './AccountSecurity';

const rpc = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({
  signOut: vi.fn(), getUser: vi.fn(),
  mfa: { enroll: vi.fn(), challengeAndVerify: vi.fn(), unenroll: vi.fn() },
}));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({
  auth, rpc,
}) }));
import { accountSecurityAction } from './actions';
let root: Root;
let host: HTMLDivElement;
const current = { is_current: true, started_at: '2026-12-15T12:00:00Z', device: null };
const props = { challenge: false, sessions: [current], factors: [], destination: '/dashboard' };
beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue({ data: [current] });
  auth.getUser.mockResolvedValue({ data: { user: { factors: [] } } });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
async function press(label: string) {
  const button = [...host.querySelectorAll('button')].find(el => el.textContent === label);
  expect(button).toBeDefined();
  await act(async () => { button!.click(); });
}

it('does not offer enrollment before the database guard is available', () => {
  act(() => root.render(<AccountSecurity {...props} sessions={null} />));
  expect(host.textContent).toContain('Device checks are unavailable');
  expect(host.textContent).not.toContain('Set up authenticator');
});

it('requires confirmation and only signs out other sessions', async () => {
  auth.signOut.mockResolvedValueOnce({ error: null });
  act(() => root.render(<AccountSecurity {...props} />));
  await press('Sign out other devices');
  expect(auth.signOut).not.toHaveBeenCalled();
  await press('Confirm sign-out');
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'others' });
  expect(host.textContent).toContain('Other sessions signed out');
});

it('keeps account controls out of the challenge and never echoes provider details', async () => {
  auth.getUser.mockResolvedValue({ data: { user: { factors: [{ id: 'phone', factor_type: 'totp', status: 'verified' }] } } });
  auth.mfa.challengeAndVerify.mockResolvedValueOnce({ error: { message: 'private provider details' } });
  act(() => root.render(<AccountSecurity {...props} challenge sessions={null} factors={[{ id: 'phone', label: 'Phone' }]} />));
  expect(host.textContent).not.toContain('Sign out other devices');
  const input = host.querySelector('input')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '123456');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await press('Verify code');
  expect(auth.mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'phone', code: '123456' });
  expect(host.textContent).toContain('Verification failed');
  expect(host.textContent).not.toContain('private provider details');
  expect(input.value).toBe('');
});

it('cancels only the pending authenticator and clears its setup key', async () => {
  auth.mfa.enroll.mockResolvedValueOnce({ data: { id: 'new', totp: {
    qr_code: 'data:image/svg+xml,%3Csvg%2F%3E', secret: 'temporary-setup-key',
  } }, error: null });
  auth.mfa.unenroll.mockResolvedValueOnce({ error: null });
  act(() => root.render(<AccountSecurity {...props} />));
  await press('Set up authenticator');
  expect(host.textContent).toContain('temporary-setup-key');
  auth.getUser.mockResolvedValue({ data: { user: { factors: [{ id: 'new', factor_type: 'totp', status: 'unverified' }] } } });
  await press('Cancel');
  expect(auth.mfa.unenroll).toHaveBeenCalledWith({ factorId: 'new' });
  expect(host.textContent).not.toContain('temporary-setup-key');
});

it('rejects forged removal, cross-account IDs and attempts to cancel an active factor', async () => {
  auth.getUser.mockResolvedValue({ data: { user: { factors: [{ id: 'own', factor_type: 'totp', status: 'verified' }] } } });
  expect(await accountSecurityAction({ action: 'cancel', factorId: 'own' })).toEqual({ status: 'failed' });
  expect(await accountSecurityAction({ action: 'verify', factorId: 'other', code: '123456' })).toEqual({ status: 'failed' });
  expect(await accountSecurityAction({ action: 'start' })).toEqual({ status: 'failed' });
  expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  auth.mfa.challengeAndVerify.mockResolvedValueOnce({ error: { message: 'invalid' } });
  expect(await accountSecurityAction({ action: 'remove', factorId: 'own', code: '123456' })).toEqual({ status: 'invalid' });
  expect(auth.mfa.unenroll).not.toHaveBeenCalled();
});

it('never confirms remote logout when the session list is unavailable', async () => {
  auth.signOut.mockResolvedValueOnce({ error: null });
  rpc.mockResolvedValueOnce({ error: { code: '42501' } });
  expect(await accountSecurityAction({ action: 'others' })).toEqual({ status: 'unconfirmed' });
});

it('requires a live session check before both starting and completing enrollment', async () => {
  rpc.mockResolvedValue({ data: [] });
  auth.getUser.mockResolvedValue({ data: { user: { factors: [{ id: 'new', factor_type: 'totp', status: 'unverified' }] } } });
  expect(await accountSecurityAction({ action: 'start' })).toEqual({ status: 'failed' });
  expect(await accountSecurityAction({ action: 'verify', factorId: 'new', code: '123456' })).toEqual({ status: 'failed' });
  expect(auth.mfa.enroll).not.toHaveBeenCalled();
  expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
});
