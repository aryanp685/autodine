import { describe, expect, it } from 'vitest';

import {
  classifyOrderFailure,
  duplicateAttemptIncident,
  isReplayedAttempt,
  orderPlacementIncident,
  unconfirmedPlacementIncident,
} from './order-failure-signal';
import { validateIncidentSignal } from './monitoring-incidents';

const SLUG = 'tandoor-house';

describe('classifyOrderFailure', () => {
  it('leaves the guest’s own refusals out of the incident list', () => {
    expect(classifyOrderFailure('P0001')).toBeNull();
    expect(classifyOrderFailure('P0002')).toBeNull();
  });

  it('treats a missing function, column or grant as a deploy failure', () => {
    for (const code of ['PGRST202', 'PGRST203', '42501', '42883', '42P01', '42703', '23502']) {
      expect(classifyOrderFailure(code), code).toBe('deploy');
    }
  });

  it('treats an unreachable or restarting database as busy', () => {
    for (const code of ['PGRST003', '57P01', '57014', '40001']) {
      expect(classifyOrderFailure(code), code).toBe('busy');
    }
  });

  it('treats constraint refusals as refused writes', () => {
    for (const code of ['23505', '23514', '23503', '22P02', 'PGRST116']) {
      expect(classifyOrderFailure(code), code).toBe('refused');
    }
  });

  it('counts an unrecognised code or an empty one as unknown', () => {
    expect(classifyOrderFailure('ORDER_RESULT_INVALID')).toBe('unknown');
    expect(classifyOrderFailure('')).toBe('unknown');
    expect(classifyOrderFailure(null)).toBe('unknown');
  });
});

describe('orderPlacementIncident', () => {
  it('reports a deploy failure as critical', () => {
    const signal = orderPlacementIncident('PGRST202', SLUG);
    expect(signal).not.toBeNull();
    expect(signal).toMatchObject({
      key: `order-placement:${SLUG}:deploy`,
      kind: 'order_placement_failed',
      severity: 'critical',
    });
    expect(validateIncidentSignal(signal)).toEqual(signal);
  });

  it('reports a constraint refusal as a warning and a busy database as a warning', () => {
    expect(orderPlacementIncident('23514', SLUG)?.severity).toBe('warning');
    expect(orderPlacementIncident('PGRST003', SLUG)?.severity).toBe('warning');
  });

  it('reports an unknown failure as critical', () => {
    expect(orderPlacementIncident('SOMETHING_NEW', SLUG)?.severity).toBe('critical');
  });

  it('returns nothing for a guest-caused refusal', () => {
    expect(orderPlacementIncident('P0001', SLUG)).toBeNull();
  });

  it('folds repeats of one class into one key and keeps restaurants apart', () => {
    expect(orderPlacementIncident('PGRST202', SLUG)?.key).toBe(orderPlacementIncident('42501', SLUG)?.key);
    expect(orderPlacementIncident('PGRST202', SLUG)?.key).not.toBe(orderPlacementIncident('PGRST202', 'other-outlet')?.key);
  });

  it('never carries a guest token, session or the database’s own wording', () => {
    const signal = orderPlacementIncident('23505', SLUG)!;
    expect(signal.summary).not.toMatch(/tandoor-house|guest|session|duplicate key|violates/i);
    expect(signal.summary.length).toBeLessThanOrEqual(200);
  });

  it('passes the tracker’s own validator for every class', () => {
    for (const code of ['PGRST202', '23505', 'PGRST003', 'ORDER_RESULT_INVALID']) {
      expect(validateIncidentSignal(orderPlacementIncident(code, SLUG)), code).not.toBeNull();
    }
  });
});

describe('isReplayedAttempt', () => {
  const token = '3f2b8c1e-0d4a-4c9f-9a7e-6b1d2c3a4e5f';

  it('sees a re-post of the attempt this browser already placed', () => {
    expect(isReplayedAttempt(token, token)).toBe(true);
  });

  it('does not mistake a fresh attempt for a replay', () => {
    expect(isReplayedAttempt('11111111-1111-4111-8111-111111111111', token)).toBe(false);
  });

  it('needs both sides: a missing cookie or a missing attempt is not a replay', () => {
    expect(isReplayedAttempt(token, undefined)).toBe(false);
    expect(isReplayedAttempt(token, null)).toBe(false);
    expect(isReplayedAttempt('', token)).toBe(false);
    expect(isReplayedAttempt(undefined, undefined)).toBe(false);
  });
});

describe('duplicateAttemptIncident', () => {
  it('is informational, counted per restaurant, and valid for the tracker', () => {
    const signal = duplicateAttemptIncident(SLUG);
    expect(signal).toMatchObject({
      key: `order-replay:${SLUG}`,
      kind: 'order_duplicate_attempt',
      severity: 'info',
    });
    expect(validateIncidentSignal(signal)).toEqual(signal);
  });
});

describe('unconfirmedPlacementIncident', () => {
  it('is critical because the write may have committed', () => {
    const signal = unconfirmedPlacementIncident(SLUG);
    expect(signal).toMatchObject({
      key: `order-placement:${SLUG}:unconfirmed`,
      kind: 'order_placement_failed',
      severity: 'critical',
    });
    expect(validateIncidentSignal(signal)).toEqual(signal);
  });
});
