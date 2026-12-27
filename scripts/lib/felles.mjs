import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const thresholds = JSON.parse(readFileSync(path.join(ROOT, 'scripts/thresholds.json'), 'utf8'));
/** VUT_PHASE overrides the committed phase, e.g. to see what the next gate will demand. */
export const phase = Number(process.env.VUT_PHASE ?? thresholds.phase);

/** Value of the highest "phase: value" entry that applies to the given phase. */
export function atPhase(table, p) {
  const keys = Object.keys(table).map(Number).filter((k) => k <= p);
  return keys.length ? table[Math.max(...keys)] : undefined;
}
