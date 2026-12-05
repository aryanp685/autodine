/**
 * Turns an uncaught request error into one operational incident.
 *
 * `instrumentation.ts` fires for every request that reached the app and then
 * threw, but until now it only wrote a log line nobody watches: a production
 * 500 was visible only to whoever tailed logs. Routing the same signal into
 * `operationalIncidents` puts it on the surface operators already use — the
 * `[autodine:alert]` log line, the `/api/ops/incidents` console, and the
 * configured `AUTODINE_ALERT_WEBHOOK` escalation — with dedup so a loop of
 * failures is one incident with a count, not a storm.
 *
 * Only the route TEMPLATE (`/dashboard/tables/[id]`) and the error class name
 * are used: no URL, query string, cookie, token or message text ever reaches
 * the record or the log line.
 */
import { formatIncidentLogLine } from './monitoring-incidents';
import { operationalIncidents } from './incident-registry';

const MAX_ROUTE = 160;

export function reportRequestError(routePath: unknown, errorName: unknown): string | null {
  try {
    const rawRoute = String(routePath ?? '')
      .replace(/[\x00-\x1f\x7f]+/g, ' ')
      .trim()
      .slice(0, MAX_ROUTE);
    // Route templates are fixed vocabulary; a path with a query string or an
    // absolute URL never comes from the framework, so drop anything that is
    // not one.
    const template = rawRoute.startsWith('/') && !rawRoute.includes('?') ? rawRoute : 'unknown';
    // A class name is a plain JS identifier. Anything else (an object, a
    // thrown string, a message) contributes nothing: only fixed vocabulary
    // may reach the record.
    const name = typeof errorName === 'string' && /^[A-Za-z_$][A-Za-z0-9_$]{0,59}$/.test(errorName)
      ? errorName
      : 'Error';

    const { record } = operationalIncidents.report({
      key: `request_error:${template}`,
      kind: 'unhandled_request_error',
      severity: 'critical',
      summary: `Unhandled server error on ${template} (${name})`,
    });
    return formatIncidentLogLine('opened', record);
  } catch {
    // Instrumentation must never throw: the original error is the one worth
    // reporting, and it has already been logged by the caller.
    return null;
  }
}
