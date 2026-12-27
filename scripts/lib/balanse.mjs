// Gate from docs/TECH_SPEC.md check:balance. Pure; the simulation itself is tests/balance/sim.ts.

/**
 * How far the player model on the real engine is from the reference simulation (summit %, points).
 * Report only: a large difference means an engine bug, not a reason to tune.
 */
export function compareReference(rows, rules) {
  return Object.entries(rules.reference).map(([key, expected]) => {
    const row = rows.find((r) => `${r.profile}/${r.strategy}` === key);
    const got = row ? Math.round(row.summitRate * 1000) / 10 : null;
    const off = got === null ? null : Math.round((got - expected) * 10) / 10;
    return { row: key, reference: expected, got, off, ok: off !== null && Math.abs(off) <= rules.referenceTolerance };
  });
}

/**
 * @param {Array<{ profile: string, strategy: string, runs: number, summitRate: number }>} rows
 *   profiles include "middels"; strategies include "taktisk" (mixed play).
 */
export function judgeBalance(rows, rules) {
  const errors = [];
  if (!Array.isArray(rows) || rows.length === 0) return ['simulation returned no results'];
  for (const r of rows) {
    if (!(r.runs >= rules.runs)) errors.push(`${r.profile}/${r.strategy}: only ${r.runs} runs`);
    if (!(r.summitRate >= 0 && r.summitRate <= 1)) errors.push(`${r.profile}/${r.strategy}: bad summit rate`);
  }
  const average = rows.filter((r) => r.profile === 'middels');
  const mixed = average.find((r) => r.strategy === 'taktisk');
  const single = average.filter((r) => r.strategy !== 'taktisk');
  if (!mixed || single.length === 0) return [...errors, 'need "middels" with "taktisk" and single-grip strategies'];
  for (const r of single) {
    if (r.summitRate >= mixed.summitRate) {
      errors.push(`mixed play is not best for "middels": ${r.strategy} reaches the top as often or more`);
    }
  }
  if (mixed.summitRate < rules.summitMin || mixed.summitRate > rules.summitMax) {
    errors.push(
      `average summit rate ${(mixed.summitRate * 100).toFixed(1)} % is outside ` +
        `${rules.summitMin * 100}-${rules.summitMax * 100} %`,
    );
  }
  return errors;
}
