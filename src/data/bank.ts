// The question bank: validates unknown JSON and drops what it can't use (check:content is where bad content fails
// loudly). Pure, with type imports only, so it also loads in Node scripts. Owner: motor.
import type { LagBank, Sporsmal } from '../contracts';

const KATEGORIER = ['fjell', 'ski', 'klatring', 'trening', 'marin', 'norge', 'natur'];
const STORRELSER = ['jugg', 'list', 'mikro'];
const DATO = /^\d{4}-\d{2}-\d{2}$/;

const erObjekt = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const erTekst = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';
const erTekstliste = (x: unknown) => Array.isArray(x) && x.every((s) => typeof s === 'string');

const erSvar = (x: unknown) =>
  erObjekt(x) && erTekst(x.s) && [1, 2, 3, 4, 5].includes(x.f as number) && (x.a === undefined || erTekstliste(x.a));

const erSporsmal = (x: unknown): x is Sporsmal =>
  erObjekt(x) &&
  erTekst(x.id) &&
  KATEGORIER.includes(x.kategori as string) &&
  STORRELSER.includes(x.grep as string) &&
  erTekst(x.tekst) &&
  Array.isArray(x.svar) &&
  x.svar.length > 0 &&
  x.svar.every(erSvar) &&
  (x.feil === undefined || erTekstliste(x.feil)) &&
  typeof x.kilde === 'string' &&
  [x.fra, x.til].every((d) => d === undefined || (typeof d === 'string' && DATO.test(d)));

/** FNV-1a, as hex. */
function kortHash(tekst: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < tekst.length; i++) h = Math.imul(h ^ tekst.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export const lagBank: LagBank = (raa) => {
  const etterId = new Map<string, Sporsmal>();
  for (const q of Array.isArray(raa) ? raa : []) {
    if (erSporsmal(q) && !etterId.has(q.id)) etterId.set(q.id, q);
  }
  const sporsmal = [...etterId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const versjon = kortHash(sporsmal.map((q) => `${q.id}|${q.fra ?? ''}|${q.til ?? ''}`).join('\n'));
  return { versjon, sporsmal, hent: (id) => etterId.get(id) };
};
