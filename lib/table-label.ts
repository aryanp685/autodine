/** Pick the first free conventional table label: T1, T2, ... */
export function nextTableLabel(existing: string[]): string {
  const used = new Set(existing);

  // With N existing labels, one of T1 through T(N+1) must be free. This
  // avoids a ceiling-based timestamp fallback that was unstable and could
  // create labels staff could not predict once a restaurant passed 999 tables.
  for (let index = 1; index <= existing.length + 1; index += 1) {
    const candidate = `T${index}`;
    if (!used.has(candidate)) return candidate;
  }

  // The pigeonhole bound above makes this unreachable for an ordinary array.
  throw new Error('Could not allocate a table label.');
}

/**
 * Labels for a batch of new tables.
 *
 * One rule, no exceptions: a new table takes the next free number in its
 * series and nothing already on the floor is renamed.
 *
 * - no name            → continues the T-series: T6, T7, …
 * - "Patio", one table → "Patio" if that name is free, else the next patio
 *                        number ("Patio" exists → "Patio 2")
 * - "Patio", n tables  → "Patio 1", "Patio 2", … starting after the numbers
 *                        already in use, so a second patio batch never
 *                        renumbers the first
 */
export function buildTableLabels(
  existing: string[],
  count: number,
  custom?: string,
): string[] {
  const used = new Set(existing);
  const base = custom?.trim();
  const labels: string[] = [];

  if (!base) {
    for (let added = 0; added < count; added += 1) {
      const label = nextTableLabel([...used]);
      labels.push(label);
      used.add(label);
    }
    return labels;
  }

  // One table may simply be what the owner typed, as long as it is free.
  if (count === 1 && !used.has(base)) return [base];

  // Otherwise the series continues: a bare "Patio" counts as number 1, and
  // every "Patio N" on the floor raises the high-water mark.
  const numbered = (label: string) => {
    if (label === base) return 1;
    if (!label.startsWith(`${base} `)) return 0;
    const n = Number(label.slice(base.length + 1));
    return Number.isInteger(n) ? n : 0;
  };
  let next = Math.max(...[...used].map(numbered), 0) + 1;

  for (let added = 0; added < count; added += 1) {
    let label = `${base} ${next}`;
    while (used.has(label)) {
      next += 1;
      label = `${base} ${next}`;
    }
    labels.push(label);
    used.add(label);
    next += 1;
  }
  return labels;
}
