// npm run check [-- --iter K]
// With --iter, the log and screenshots go to ../ops/ as phase-N-iter-K (when that folder exists).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { ROOT, atPhase, phase, thresholds } from './lib/felles.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const iter = arg('iter');
const ops = path.join(ROOT, '../ops');
const tag = `phase-${phase}-iter-${iter}`;
const publishable = Boolean(iter) && existsSync(ops);
const results = path.join(ROOT, 'test-results');
mkdirSync(results, { recursive: true });
const logFile = publishable ? path.join(ops, 'checks', `${tag}.txt`) : path.join(results, 'check.txt');
const screens = publishable ? path.join(ops, 'screens', tag) : path.join(results, 'screens');

let log = '';
const out = (text) => {
  process.stdout.write(text);
  log += text;
};
const summary = [];

function run(name, command, args, env = {}) {
  out(`\n=== ${name} ===\n`);
  const started = Date.now();
  const r = spawnSync(command, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  // Keep local home paths out of the logs.
  const text = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? r.error.message : ''}`;
  out(stripVTControlCharacters(text).replaceAll(ROOT, 'game'));
  const ok = r.status === 0;
  summary.push({ name, ok, s: (Date.now() - started) / 1000 });
  return ok;
}

/** Unit tests, plus the minimum number of engine and matching tests the phase demands. */
function unit() {
  const report = path.join(results, 'vitest.json');
  writeFileSync(report, '{}');
  run('unit tests', 'npx', ['vitest', 'run', '--reporter=default', '--reporter=json', `--outputFile.json=${report}`]);
  const need = atPhase(thresholds.unit.requiredByPhase, phase);
  if (!need) return;
  const files = JSON.parse(readFileSync(report, 'utf8')).testResults ?? [];
  const count = (re) =>
    files
      .filter((f) => re.test(path.relative(ROOT, f.name)))
      .reduce((n, f) => n + f.assertionResults.filter((a) => a.status === 'passed').length, 0);
  const found = {
    engine: count(/^(src\/engine\/|tests\/unit\/(engine|motor))/),
    matching: count(/^(src\/matching\/|tests\/unit\/match)/),
    terrain: count(/^(src\/terrain\/|tests\/unit\/terr)/),
  };
  out(`\n=== required tests (phase ${phase}) ===\n`);
  let ok = true;
  for (const [key, min] of Object.entries(need)) {
    out(`${key}: ${found[key]} passing, needs ${min}\n`);
    if (found[key] < min) ok = false;
  }
  summary.push({ name: 'required tests', ok, s: 0 });
}

/** Every scenario the phase demands must exist as a tagged Playwright test. */
function e2eTags() {
  out(`\n=== required scenarios (phase ${phase}) ===\n`);
  const r = spawnSync('npx', ['playwright', 'test', '--list'], { cwd: ROOT, encoding: 'utf8' });
  const listed = r.stdout ?? '';
  const wanted = Object.entries(thresholds.e2eTagsByPhase)
    .filter(([p]) => Number(p) <= phase)
    .flatMap(([, tags]) => tags);
  const missing = wanted.filter((t) => !listed.includes(t));
  out(missing.length ? `missing: ${missing.join(' ')}\n` : `present: ${wanted.join(' ')}\n`);
  summary.push({ name: 'required scenarios', ok: r.status === 0 && missing.length === 0, s: 0 });
}

out(`VENGETIND UTEN TAU check, phase ${phase}${iter ? `, iteration ${iter}` : ''}, ${new Date().toISOString()}\n`);
run('tsc --noEmit', 'npx', ['tsc', '--noEmit']);
run('eslint', 'npx', ['eslint', '.']);
unit();
run('content', 'node', ['scripts/check-content.mjs']);
run('balance', 'node', ['scripts/check-balance.mjs']);
run('privacy', 'node', ['scripts/check-privacy.mjs']);
e2eTags();
if (run('build', 'npx', ['vite', 'build'])) {
  run('bundle budget', 'node', ['scripts/check-bundle.mjs']);
  run('playwright (chromium + webkit, includes axe)', 'npx', ['playwright', 'test'], { VUT_SCREENS: screens });
} else {
  summary.push({ name: 'bundle budget', ok: false, s: 0 }, { name: 'playwright', ok: false, s: 0 });
}

const failed = summary.filter((s) => !s.ok);
out('\n=== summary ===\n');
for (const s of summary) out(`${s.ok ? 'ok  ' : 'FAIL'}  ${s.name}${s.s ? ` (${s.s.toFixed(1)} s)` : ''}\n`);
out(failed.length ? `RESULT: FAIL (${failed.length})\n` : 'RESULT: PASS\n');
out('Not proven here: frame rate (>= 50 fps desktop, >= 30 phone) needs real devices.\n');
mkdirSync(path.dirname(logFile), { recursive: true });
writeFileSync(logFile, log);
process.exit(failed.length ? 1 : 0);
