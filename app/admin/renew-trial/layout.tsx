import type { Metadata } from 'next';

/**
 * The admin trial-renewal tool is a client component (it holds the admin
 * secret in component state), so it cannot export metadata itself. The
 * noindex directive lives on its segment instead, keeping the operator tool
 * out of every search index.
 */
export const metadata: Metadata = {
  title: 'Trial renewal · AutoDine',
  robots: { index: false, follow: false },
};

export default function AdminRenewTrialLayout({ children }: { children: React.ReactNode }) {
  return children;
}
