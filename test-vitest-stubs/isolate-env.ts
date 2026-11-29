/**
 * Every Vitest run is local, so it must not inherit a hosted Supabase project
 * from the shell that started it. `lib/supabase/env.ts` refuses to load when
 * NEXT_PUBLIC_SUPABASE_URL names the production project and the environment is
 * not production, which is correct: a shell exporting production credentials
 * is not a reason to let the suite read production data.
 *
 * The guard stays as it is. This file removes the hosted values before any
 * module reads them, so the suite runs against no hosted project at all. Tests
 * that want a URL or key stub their own with vi.stubEnv.
 */
const HOSTED_ENV = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_DB_URL',
  'STAGING_DB_URL',
  'AUTODINE_STAGING_DB_URL',
  'VERCEL_ENV',
  'NEXT_PUBLIC_VERCEL_ENV',
  'NEXT_PUBLIC_AUTODINE_DEPLOY_ENV',
  'AUTODINE_DEPLOY_ENV',
];

for (const name of HOSTED_ENV) {
  delete process.env[name];
}
