// npm run check:live [-- --sha <commit>]
// Waits until the published page carries the expected commit, then runs the main path against it.
import { execFileSync, spawnSync } from 'node:child_process';
import { ROOT } from './lib/felles.mjs';

const url = process.env.VUT_URL ?? 'https://mathiasukkelberg.github.io/vengetind-uten-tau/';
const i = process.argv.indexOf('--sha');
const sha =
  i > 0 ? process.argv[i + 1] : execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT }).toString().trim();
const waitMs = Number(process.env.VUT_WAIT_MS ?? 300_000);
const started = Date.now();

for (;;) {
  let status;
  try {
    const r = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
    const body = await r.text();
    const build = body.match(/<meta name="vut-build" content="([^"]*)"/)?.[1] ?? 'none';
    status = `HTTP ${r.status}, build ${build.slice(0, 7)}`;
    if (r.status === 200 && build === sha) {
      console.log(`${url} -> ${status}`);
      break;
    }
  } catch (e) {
    status = e.message;
  }
  if (Date.now() - started > waitMs) {
    console.log(`error: ${url} never showed build ${sha.slice(0, 7)} (last: ${status})`);
    process.exit(1);
  }
  await new Promise((done) => setTimeout(done, 10_000));
}

const r = spawnSync('npx', ['playwright', 'test'], {
  cwd: ROOT,
  stdio: 'inherit',
  env: { ...process.env, VUT_URL: url },
});
process.exit(r.status ?? 1);
