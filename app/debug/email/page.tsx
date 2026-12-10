import type { Metadata } from 'next';

import { EmailDiagnostics } from './EmailDiagnostics';

/**
 * A page that answers "can this deployment send mail?" by itself.
 *
 * The same reasoning as /debug/analytics: reading five Vercel variables and
 * guessing which one is malformed is the kind of check that is easier to get
 * wrong than to do. Everything an operator needs to see fits on one page, and
 * a screenshot of it is a complete bug report.
 *
 * What this page deliberately does NOT do:
 *
 * - It never prints the API key, or any part of it. Presence and shape are
 *   enough to diagnose a misconfiguration; the value would turn a debug page
 *   into a credential leak.
 * - It is not linked from the site and is noindex, like every other /debug
 *   route. Sending a test mail requires an explicit click and a typed
 *   recipient, so a crawler that stumbles in cannot make it send.
 */
export const metadata: Metadata = {
  title: 'Email diagnostics · AutoDine',
  robots: { index: false, follow: false },
};

export default function EmailDebugPage() {
  return <EmailDiagnostics />;
}
