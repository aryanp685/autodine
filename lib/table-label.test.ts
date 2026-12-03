import { describe, expect, it } from 'vitest';

import { buildTableLabels, nextTableLabel } from './table-label';

describe('nextTableLabel', () => {
  it('chooses the first unused label and fills gaps before appending', () => {
    expect(nextTableLabel([])).toBe('T1');
    expect(nextTableLabel(['T1', 'T3'])).toBe('T2');
    expect(nextTableLabel(['T1', 'T2'])).toBe('T3');
  });

  it('continues with a stable numeric label beyond 999 tables', () => {
    const existing = Array.from({ length: 999 }, (_, index) => `T${index + 1}`);
    expect(nextTableLabel(existing)).toBe('T1000');
  });

  it('never collides even when existing labels are non-sequential', () => {
    const existing = ['T1', 'T2', 'T3', 'T1000', 'Patio'];
    expect(existing).not.toContain(nextTableLabel(existing));
  });
});

describe('buildTableLabels', () => {
  it('continues the T-series for an unnamed batch', () => {
    expect(buildTableLabels(['T1', 'T2'], 3)).toEqual(['T3', 'T4', 'T5']);
    expect(buildTableLabels([], 2)).toEqual(['T1', 'T2']);
  });

  it('numbers a named batch and names a single free table exactly', () => {
    expect(buildTableLabels(['T1'], 2, 'Patio')).toEqual(['Patio 1', 'Patio 2']);
    expect(buildTableLabels(['T1'], 1, 'Patio')).toEqual(['Patio']);
  });

  it('never collides with a label already on the floor', () => {
    expect(buildTableLabels(['Patio'], 1, 'Patio')).toEqual(['Patio 2']);
    // The next batch continues the series; nothing already on the floor is
    // renamed or numbered twice.
    expect(buildTableLabels(['Patio 1', 'Patio 2'], 2, 'Patio')).toEqual([
      'Patio 3',
      'Patio 4',
    ]);
    expect(buildTableLabels(['Patio', 'Patio 2'], 1, 'Patio')).toEqual(['Patio 3']);
  });

  it('trims the custom name and works from the first free number', () => {
    expect(buildTableLabels([], 2, '  terrace ')).toEqual(['terrace 1', 'terrace 2']);
  });
});
