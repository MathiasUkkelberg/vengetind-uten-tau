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
const max = thresholds.bundle.jsGzipKB;
console.log(`bundle: ${js.length} JS files, ${kB.toFixed(1)} kB gzipped (limit ${max} kB)`);
process.exit(kB > max ? 1 : 0);
