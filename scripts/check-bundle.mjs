import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT, thresholds } from './lib/felles.mjs';

const dist = path.join(ROOT, 'dist');
if (!existsSync(path.join(dist, 'index.html'))) {
  console.log('error: dist/index.html is missing, run the build first');
  process.exit(1);
}
const walk = (d) =>
  readdirSync(d).flatMap((f) => {
    const p = path.join(d, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const js = walk(dist).filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));
const kB = js.reduce((sum, f) => sum + gzipSync(readFileSync(f)).length, 0) / 1000;
const { jsGzipKB, entryGzipKB } = thresholds.bundle;
console.log(`bundle: ${js.length} JS files, ${kB.toFixed(1)} kB gzipped (limit ${jsGzipKB} kB)`);

// The entry chunk is whatever index.html loads right away, preloaded imports included.
const html = readFileSync(path.join(dist, 'index.html'), 'utf8');
const entry = [...html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"]+\.js)"/g)].map((m) =>
  path.join(dist, m[1].replace('/vengetind-uten-tau/', '')),
);
const entryKB = entry.reduce((sum, f) => sum + gzipSync(readFileSync(f)).length, 0) / 1000;
console.log(`bundle: entry ${entryKB.toFixed(1)} kB gzipped (limit ${entryGzipKB} kB)`);
if (!entry.length) console.log('error: found no entry script in dist/index.html');
process.exit(!entry.length || kB > jsGzipKB || entryKB > entryGzipKB ? 1 : 0);
