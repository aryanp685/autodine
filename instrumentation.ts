import type { Instrumentation } from 'next';

import { reportRequestError } from './lib/request-error-incident';

/** Logs route templates and error identifiers only. Never log a request URL,
 * cookies, authorization headers, order tokens, or user-submitted text. Route
 * handlers with handled failures remain responsible for their own safe logs.
 *
 * The same signal also opens a deduplicated incident, so an uncaught 500 is
 * visible on the ops console and through AUTODINE_ALERT_WEBHOOK instead of
 * existing only as a log line. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const failure = error instanceof Error ? error as Error & { digest?: string } : null;
  console.error(JSON.stringify({
    event: 'autodine.request_error',
    at: new Date().toISOString(),
    method: request.method,
    route: context.routePath,
    router: context.routerKind,
    digest: failure?.digest || null,
    errorType: failure?.name || 'Error',
  }));
  const line = reportRequestError(context.routePath, failure?.name);
  if (line) console.warn(line);
};
