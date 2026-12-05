import { describe, expect, it } from 'vitest';
import { reportRequestError } from './request-error-incident';
import { operationalIncidents } from './incident-registry';

/**
 * An uncaught 500 must reach the ops surface, not only the log. These pin the
 * properties the alerting path depends on: one deduplicated incident per route,
 * a fixed-vocabulary log line, no request material, and "never throws" because
 * instrumentation runs inside Next's error path.
 */

describe('reportRequestError', () => {
  it('opens one critical incident for an unhandled request error', () => {
    const line = reportRequestError('/dashboard/tables/[id]', 'TypeError');
    expect(line).not.toBeNull();
    expect(line).toContain('[autodine:alert]');
    const event = JSON.parse(String(line).replace('[autodine:alert] ', ''));
    expect(event.event).toBe('incident_opened');
    expect(event.kind).toBe('unhandled_request_error');
    expect(event.severity).toBe('critical');
    expect(event.summary).toBe('Unhandled server error on /dashboard/tables/[id] (TypeError)');

    const live = operationalIncidents.getByKey('request_error:/dashboard/tables/[id]');
    expect(live?.state).toBe('open');
  });

  it('counts repeats of the same route into one incident', () => {
    reportRequestError('/api/ops/repeat-probe', 'Error');
    const second = reportRequestError('/api/ops/repeat-probe', 'Error');
    const event = JSON.parse(String(second).replace('[autodine:alert] ', ''));
    expect(event.count).toBe(2);
    expect(operationalIncidents.list('open').filter((i) => i.kind === 'unhandled_request_error' && i.summary.includes('/api/ops/repeat-probe'))).toHaveLength(1);
  });

  it('never carries a query string, token or free text into the record', () => {
    const line = reportRequestError('/menu?token=SECRET-TOKEN&phone=9999999999', 'Error');
    const event = JSON.parse(String(line).replace('[autodine:alert] ', ''));
    expect(event.summary).toBe('Unhandled server error on unknown (Error)');
    expect(JSON.stringify(event)).not.toContain('SECRET-TOKEN');
    expect(JSON.stringify(event)).not.toContain('9999999999');
  });

  it('falls back to fixed vocabulary when the framework sends nothing usable', () => {
    const line = reportRequestError(undefined, { toString: () => 'boom; DROP TABLE' } as unknown);
    const event = JSON.parse(String(line).replace('[autodine:alert] ', ''));
    expect(event.summary).toBe('Unhandled server error on unknown (Error)');
  });

  it('never throws, whatever it is handed', () => {
    const hostile = {
      get routePath(): string {
        throw new Error('getter exploded');
      },
    } as unknown as string;
    expect(() => reportRequestError(hostile, 'Error')).not.toThrow();
    expect(reportRequestError(Symbol('x') as unknown, Symbol('y') as unknown)).toBeTypeOf('string');
  });
});
