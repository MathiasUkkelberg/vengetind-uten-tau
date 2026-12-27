import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, phase, thresholds } from './lib/felles.mjs';
import { checkContent } from './lib/innhold.mjs';

const rules = thresholds.content;
const dir = process.env.VUT_CONTENT_DIR ?? path.join(ROOT, 'src/data/sporsmal');
const files = {};
const errors = [];
for (const file of existsSync(dir) ? readdirSync(dir) : []) {
  if (!file.endsWith('.json')) continue;
  try {
    files[file.slice(0, -5)] = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
  } catch (e) {
    errors.push(`${file}: invalid JSON (${e.message})`);
  }
}

const result = checkContent(files, rules, phase);
errors.push(...result.errors);

// The cross-check log lives outside the repository, so it can only be read on the build machine.
const ops = path.join(ROOT, '../ops');
if (phase >= rules.crossCheckFromPhase) {
  if (!existsSync(ops)) console.log('cross-check: SKIPPED (no ops folder here)');
  else {
    const log = path.join(ops, 'checks/kryssjekk.md');
    const match = existsSync(log) && readFileSync(log, 'utf8').match(/^TOTAL:\s*([\d.,]+)\s*%/m);
    if (!match) errors.push('cross-check: ops/checks/kryssjekk.md needs a line "TOTAL: 98.2 %"');
    else if (Number(match[1].replace(',', '.')) < rules.crossCheckMin) {
      errors.push(`cross-check: ${match[1]} % accepted, needs ${rules.crossCheckMin} %`);
    }
  }
}

result.warnings.forEach((w) => console.log(`warning: ${w}`));
errors.forEach((e) => console.log(`error: ${e}`));
console.log(`content: ${result.total} questions, ${errors.length} errors (phase ${phase})`);
if (!errors.length && result.total === 0) console.log(`content: SKIPPED, no question files yet (phase ${phase})`);
process.exit(errors.length ? 1 : 0);
