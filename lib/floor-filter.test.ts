import { describe, expect, it } from 'vitest';
import { floorCounts, floorMatchesQuery, floorMatchesState } from './floor-filter';

describe('the floor board filter', () => {
  it('shows every table under All', () => {
    for (const state of ['active', 'no-code', 'disabled'] as const) {
      expect(floorMatchesState(state, 'all')).toBe(true);
    }
  });

  it('puts every table that is not live under Needs attention', () => {
    expect(floorMatchesState('active', 'attention')).toBe(false);
    expect(floorMatchesState('no-code', 'attention')).toBe(true);
    expect(floorMatchesState('disabled', 'attention')).toBe(true);
  });

  it('keeps Live and Switched off apart', () => {
    expect(floorMatchesState('active', 'live')).toBe(true);
    expect(floorMatchesState('no-code', 'live')).toBe(false);
    expect(floorMatchesState('disabled', 'off')).toBe(true);
    expect(floorMatchesState('no-code', 'off')).toBe(false);
  });

  it('counts what each chip promises', () => {
    expect(floorCounts(['active', 'active', 'no-code', 'disabled'])).toEqual({
      all: 4,
      live: 2,
      attention: 2,
      off: 1,
    });
  });

  it('finds a table by code or seat label, in any case', () => {
    expect(floorMatchesQuery('T8', '4 seater', 't8')).toBe(true);
    expect(floorMatchesQuery('T8', '4 seater', ' 4 SEAT ')).toBe(true);
    expect(floorMatchesQuery('T8', '4 seater', 't9')).toBe(false);
  });

  it('treats an empty search as no search', () => {
    expect(floorMatchesQuery('T8', '4 seater', '')).toBe(true);
    expect(floorMatchesQuery('T8', '4 seater', '   ')).toBe(true);
  });
});
