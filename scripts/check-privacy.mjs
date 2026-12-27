// The repository is public: no local paths, personal e-mail or real name in it.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib/felles.mjs';

const SKIP = new Set(['node_modules', 'dist', 'test-results', 'playwright-report', '.git']);
const walk = (d) =>
  readdirSync(d)
    .filter((f) => !SKIP.has(f))
    .flatMap((f) => {
      const p = path.join(d, f);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });

// Built from the public GitHub handle so that the name itself is not written here.
const realName = new RegExp('MathiasUkkelberg'.split(/(?=U)/).join('\\s+'), 'i');
const rules = [
  ['local path', /\/Users\/[a-z]|claude(desktop)\//i],
  ['real name', realName],
  ['blocked domain', new RegExp(['krill', 'ion'].join(''), 'i')],
];
const email = /[\w.+-]+@[\w-]+\.[a-z]{2,}/gi;
const okEmail = /@(users\.noreply\.github\.com|anthropic\.com|example\.(com|org))$/i;

const errors = [];
for (const file of walk(ROOT)) {
  if (/\.(png|jpe?g|webp|ico|woff2?|mp3|ogg|wav|u16|glb)$/i.test(file)) continue;
  const rel = path.relative(ROOT, file);
  const text = readFileSync(file, 'utf8');
  for (const [label, re] of rules) if (re.test(text)) errors.push(`${rel}: ${label}`);
  if (rel === 'package-lock.json') continue;
  for (const found of text.match(email) ?? []) {
    if (!okEmail.test(found)) errors.push(`${rel}: e-mail address`);
  }
}
errors.forEach((e) => console.log(`error: ${e}`));
console.log(`privacy: ${errors.length} findings`);
process.exit(errors.length ? 1 : 0);
