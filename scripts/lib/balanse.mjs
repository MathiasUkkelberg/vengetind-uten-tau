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

/**
 * Phase 2, criterion 1: the ledge has to be a real choice. `snuBest` is the share of visits where turning back is right.
 * The two upper ledges are judged together, weighted by visits, because a single group at the limit flips between runs.
 * @param {Array<{ profile: string, seksjon: number, snuBest: number, besok: number }>} rows seksjon 3 is the ledge at 1488 moh
 */
export function judgeLedges(rows, rules) {
  const own = (rows ?? []).filter((r) => r.profile === rules.profile);
  const find = (seksjon) => own.find((r) => r.seksjon === seksjon);
  const errors = [];
  for (const seksjon of [...rules.upper, ...rules.lower]) {
    const row = find(seksjon);
    if (!row) errors.push(`ledge after section ${seksjon}: no result for "${rules.profile}"`);
    else if (!(row.besok > 0)) errors.push(`ledge after section ${seksjon}: no visits ("besok") to weigh by`);
  }
  if (errors.length) return errors;

  const upper = rules.upper.map(find);
  const share = upper.reduce((s, r) => s + r.snuBest * r.besok, 0) / upper.reduce((s, r) => s + r.besok, 0);
  if (!(share >= rules.upperMin && share <= rules.upperMax)) {
    errors.push(
      `turning back is right on ${(share * 100).toFixed(1)} % of visits to the two upper ledges, ` +
        `must be ${rules.upperMin * 100}-${rules.upperMax * 100} %`,
    );
  }
  for (const seksjon of rules.lower) {
    const { snuBest } = find(seksjon);
    if (!(snuBest <= rules.lowerMax)) {
      errors.push(
        `turning back is right on ${(snuBest * 100).toFixed(1)} % of visits to the ledge after section ${seksjon}, ` +
          `at most ${rules.lowerMax * 100} %`,
      );
    }
  }
  return errors;
}
