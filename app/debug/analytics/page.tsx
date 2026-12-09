import type { Metadata } from 'next';
import { AnalyticsDiagnostics } from './AnalyticsDiagnostics';

/**
 * A page that answers "why is GA4 empty?" by itself.
 *
 * Asking an operator to open DevTools, switch to Console, paste a snippet and
 * read JSON is three chances to mistype something and one more to mistrust the
 * output. The same checks fit on a page, and a screenshot of it is a complete
 * bug report.
 *
 * No secrets: the measurement ID is already printed on every page a visitor
 * loads, and the consent record is that browser's own.
 */
export const metadata: Metadata = {
  title: 'Analytics diagnostics · AutoDine',
  robots: { index: false, follow: false },
};

export default function AnalyticsDebugPage() {
  return <AnalyticsDiagnostics />;
}
