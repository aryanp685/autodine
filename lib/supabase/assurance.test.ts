import { expect, it } from 'vitest';
import { needsAuthenticator } from './assurance';

const user = { id: 'owner', factors: [{
  id: 'phone', status: 'verified', factor_type: 'totp', created_at: '', updated_at: '',
}] } as const;
const enrolled = { ...user, factors: [...user.factors] };
const token = (sub: string, aal: string) => 'header.' + Buffer.from(JSON.stringify({ sub, aal })).toString('base64url') + '.sig';

it('requires a verified second factor from the same account', () => {
  expect(needsAuthenticator(enrolled, token('owner', 'aal2'))).toBe(false);
  expect(needsAuthenticator(enrolled, token('other', 'aal2'))).toBe(true);
  expect(needsAuthenticator(enrolled, token('owner', 'aal1'))).toBe(true);
  expect(needsAuthenticator(enrolled, 'malformed')).toBe(true);
  expect(needsAuthenticator(enrolled)).toBe(true);
  expect(needsAuthenticator({ id: 'owner' })).toBe(false);
  expect(needsAuthenticator({ id: 'owner', factors: [{ ...user.factors[0], status: 'unverified' }] })).toBe(false);
});
