// node scripts/kryssjekk.mjs --eksport   writes ops/checks/kryssjekk/<file>.sporsmal.json (id and text only)
// node scripts/kryssjekk.mjs --kjor      scores <file>.svar.json, .svar2.json, ... and writes ops/checks/kryssjekk.md
// The author lists open questions in <file>.apne.json. Verdicts are kept in <file>.resultat<N>.json: do not edit them.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { ROOT } from './lib/felles.mjs';
import { eksporter, oppsummer, rapport, vurder } from './lib/kryssjekk.mjs';

// The overrides are for scoring a frozen copy of the bank and the matcher.
const content = path.resolve(process.env.VUT_CONTENT_DIR ?? path.join(ROOT, 'src/data/sporsmal'));
const matching = path.resolve(process.env.VUT_MATCHING ?? path.join(ROOT, 'src/matching/index.ts'));
const dir = path.resolve(process.env.VUT_KRYSS_DIR ?? path.join(ROOT, '../ops/checks/kryssjekk'));
const log = path.join(dir, '../kryssjekk.md');

const les = (file, ellers) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : ellers);
const skriv = (file, data) => writeFileSync(file, `${JSON.stringify(data, null, 1)}\n`);
const filer = readdirSync(content).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
const [eksport, kjor] = ['--eksport', '--kjor'].map((a) => process.argv.includes(a));
if (eksport === kjor) {
  console.log('usage: node scripts/kryssjekk.mjs --eksport | --kjor');
  process.exit(2);
}
mkdirSync(dir, { recursive: true });

const apne = (fil) => {
  const liste = les(path.join(dir, `${fil}.apne.json`), null);
  if (liste === null) console.log(`warning: ${fil}.apne.json is missing, so nothing in ${fil} counts as open`);
  return liste ?? [];
};

if (eksport) {
  let feil = 0;
  for (const fil of filer) {
    const { rader, ukjent } = eksporter(les(path.join(content, `${fil}.json`), []), apne(fil));
    for (const id of ukjent) console.log(`error: ${fil}.apne.json lists unknown id ${id}`);
    feil += ukjent.length;
    skriv(path.join(dir, `${fil}.sporsmal.json`), rader);
    console.log(`${fil}.sporsmal.json: ${rader.length} questions, ${rader.filter((x) => x.apen).length} open`);
  }
  process.exit(feil ? 1 : 0);
}

const server = await createServer({
  root: ROOT,
  server: { middlewareMode: true, hmr: false, fs: { strict: false } },
  appType: 'custom',
});
let resultat;
try {
  const { matcher } = await server.ssrLoadModule(matching);
  resultat = oppsummer(
    filer.map((fil) => {
      const bank = new Map(les(path.join(content, `${fil}.json`), []).map((q) => [q.id, q]));
      const godtar = (id, tekst) => {
        const q = bank.get(id);
        if (!q) return false;
        const type = matcher(tekst, q, new Set()).type;
        return type === 'riktig' || type === 'nesten';
      };
      const runder = [];
      for (let nr = 1; ; nr++) {
        const svar = les(path.join(dir, `${fil}.svar${nr > 1 ? nr : ''}.json`), null);
        if (!svar) break;
        const fasit = path.join(dir, `${fil}.resultat${nr}.json`);
        const { vedtak, ignorert } = vurder(svar, les(fasit, {}), godtar);
        skriv(fasit, vedtak);
        for (const { id, tekst } of ignorert) {
          console.log(`warning: ${id} "${tekst}" was added to round ${nr} after it was scored; put new answers in the next round`);
        }
        runder.push({ nr, svar, vedtak });
      }
      return { fil, ids: [...bank.keys()], apne: apne(fil), runder };
    }),
  );
} finally {
  await server.close();
}

writeFileSync(log, rapport(resultat));
console.table(resultat.rader);
for (const x of resultat.bom) {
  console.log(`${x.id}: rejected ${JSON.stringify(x.avvist)}${x.godtattFeil.length ? ` wrong-but-accepted ${JSON.stringify(x.godtattFeil)}` : ''}`);
}
resultat.warnings.forEach((w) => console.log(`warning: ${w}`));
resultat.errors.forEach((e) => console.log(`error: ${e}`));
console.log(
  resultat.total === null
    ? `no total: the cross-check is incomplete (see ${log})`
    : `TOTAL: ${resultat.total} % (${resultat.godtatt}/${resultat.gyldige}), written to ${log}`,
);
process.exit(resultat.total === null ? 1 : 0);
