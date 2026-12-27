// Runs the balance simulation through tests/balance/sim.ts (simulate(runs) -> BalanseRad[]).
// Before the gate phase the table is only reported; a crash still fails.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { ROOT, phase, thresholds } from './lib/felles.mjs';
import { compareReference, judgeBalance } from './lib/balanse.mjs';

const rules = thresholds.balance;
const sim = path.join(ROOT, 'tests/balance/sim.ts');

if (!existsSync(sim)) {
  if (phase >= rules.requiredFromPhase) {
    console.log(`error: phase ${phase} requires tests/balance/sim.ts (simulation on the real engine)`);
    process.exit(1);
  }
  console.log(`balance: SKIPPED (phase ${phase}; required from phase ${rules.requiredFromPhase})`);
  process.exit(0);
}

const server = await createServer({ root: ROOT, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
let errors;
try {
  const { simulate } = await server.ssrLoadModule('/tests/balance/sim.ts');
  const rows = await simulate(rules.runs);
  console.table(rows);
  errors = judgeBalance(rows, rules);
  if (rows.length) {
    const reference = compareReference(rows, rules);
    console.table(reference);
    const off = reference.filter((r) => !r.ok).length;
    console.log(`report: ${off} of ${reference.length} rows are more than ${rules.referenceTolerance} points from the reference`);
  }
} finally {
  await server.close();
}
const gate = phase >= rules.requiredFromPhase;
errors.forEach((e) => console.log(`${gate ? 'error' : 'report'}: ${e}`));
if (!gate) console.log(`balance: REPORT ONLY (phase ${phase}; gate from phase ${rules.requiredFromPhase})`);
process.exit(gate && errors.length ? 1 : 0);
