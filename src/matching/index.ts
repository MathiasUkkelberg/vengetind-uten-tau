// Answer matching. Rules: docs/CONTENT_SPEC.md "Matching". Owner: sporsmal-marin.
//
// Order: exact answer or alias, exact known wrong answer, the same two with a plural or definite ending
// taken off, then typo tolerance. Aliases are only needed for what these rules cannot reach.
import type { Matcher, Normaliser, Sporsmal, Svar } from '../contracts';

/** Words a player may put in front of an answer. "a" and "aa" are "å" typed on an English keyboard. */
const LEAD_WORDS = new Set(['en', 'ei', 'et', 'ein', 'eit', 'den', 'det', 'å', 'a', 'aa', 'the']);

/** Letters that NFD does not split into a Latin letter and a mark. å, é, á, č, š, ž split on their own. */
const SPECIAL: Record<string, string> = {
  æ: 'a', ø: 'o', đ: 'd', ð: 'd', ŋ: 'n', ŧ: 't', ł: 'l', ß: 'ss', þ: 'th',
};

const lower = (text: string): string => String(text ?? '').normalize('NFC').toLowerCase();

/** Comparable form of already lowercased text: Latin letters and digits only, no spaces. */
const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[æøđðŋŧłßþ]/g, (c) => SPECIAL[c]!)
    .replace(/[^\p{L}\p{N}]+/gu, '')
    // Runs, so that "sjøen" and "sjoeen" end up the same.
    .replace(/aa+/g, 'a')
    .replace(/oe+/g, 'o')
    .replace(/ae+/g, 'a')
    // Two spellings of the same word: "aust" and "øst", "syd" and "sør", also inside compounds.
    .replace(/aust/g, 'ost')
    .replace(/syd/g, 'sor');

export const normaliser: Normaliser = (tekst) => fold(lower(tekst));

/** Words that only say what kind of name it is: "Ås kommune", "Sola lufthavn", "Trollfeltet". */
const FILLER = /(?:kommunen?|fylket?|flyplass(?:en)?|lufth[av][vm]n(?:a|en)?|nasjonalpark(?:en)?|felte?t?)$/;

const split = (text: string): string[] => text.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

/** The name itself, without filler written apart or glued on. Empty if the words are nothing but filler. */
const core = (words: readonly string[]): string => fold(words.map((w) => w.replace(FILLER, '')).join(' '));

/** "Finse stasjon" is Finse. Only as a word of its own, so "værstasjon" keeps its ending. */
const TRAILING = /^stasjon(?:en)?$/;

const withoutLead = (words: readonly string[]): string[] => {
  let skip = 0;
  while (skip < words.length - 1 && LEAD_WORDS.has(words[skip]!)) skip++;
  return words.slice(skip);
};

/** The text as typed, and without lead words and filler. Never stripped to nothing. */
function variants(tekst: string): string[] {
  const text = lower(tekst);
  const full = fold(text);
  if (!full) return [];
  const words = split(text);
  const rest = withoutLead(words);
  const station = rest.length > 1 && TRAILING.test(rest.at(-1)!) ? fold(rest.slice(0, -1).join(' ')) : '';
  return [...new Set([full, fold(rest.join(' ')), core(words), core(rest), station])].filter(Boolean);
}

/**
 * The words a plural or definite form could have been made from: "kjøttmeisen", "kaker", "lefsa", "ankre".
 * Works on the text before folding, so that "bøen" loses its "en" before "oe" is read as "ø".
 */
function baseForms(tekst: string): string[] {
  const word = withoutLead(split(lower(tekst))).join(' ');
  const found: string[] = [];
  const cut = (ending: string): string => (word.endsWith(ending) ? word.slice(0, -ending.length) : '');

  // "bilen", "spettene", "kammen". Nouns that end in "e" take the shorter endings below.
  for (const ending of ['en', 'et', 'er', 'ene', 'ane', 'ar', 'a']) {
    const base = cut(ending);
    if (base.length < 2 || base.endsWith('e')) continue;
    found.push(base);
    if (base.endsWith('mm')) found.push(base.slice(0, -1));
  }
  // "kaken", "eplet", "bøyer", "skøytene".
  for (const ending of ['n', 't', 'r', 'ne']) {
    const base = cut(ending);
    if (base.length >= 3 && base.endsWith('e')) found.push(base);
  }
  // "tankere", "tankerne".
  for (const ending of ['e', 'ne']) {
    const base = cut(ending);
    if (base.length >= 4 && base.endsWith('er')) found.push(base);
  }
  // "ankre", "fendrene". Short words only: in a long one, "re" for "er" is a typo.
  for (const ending of ['re', 'rene']) {
    const base = cut(ending);
    if (base.length >= 2 && base.length <= 5) found.push(`${base}er`);
  }
  // "lefsa" from "lefse".
  const feminine = cut('a');
  if (feminine.length >= 3) found.push(`${feminine}e`);
  // The player writes one, the list has many: "medisterkake".
  if (word.endsWith('e')) found.push(`${word}r`);
  return [...new Set(found.map(fold))].filter(Boolean);
}

/** Typos allowed for a form of this folded length. */
const allowed = (length: number): number => (length <= 4 ? 0 : length <= 8 ? 1 : 2);

/** "S355" and "S235" are different answers, not a typo. */
const digits = (s: string): string => (s.match(/\p{N}+/gu) ?? []).join(',');

/**
 * Damerau–Levenshtein distance (optimal string alignment: a swap of neighbours is one edit).
 * Returns max + 1 as soon as the distance is known to be above max.
 */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      row[j] = d;
      if (d < best) best = d;
    }
    if (best > max) return max + 1;
    before = previous;
    previous = row;
  }
  return Math.min(previous[b.length]!, max + 1);
}

interface Index {
  exact: Map<string, Svar>;
  wrong: Set<string>;
  forms: { form: string; max: number; digits: string; svar: Svar }[];
}

const cache = new WeakMap<Sporsmal, Index>();

function indexOf(q: Sporsmal): Index {
  let index = cache.get(q);
  if (index) return index;
  index = { exact: new Map(), wrong: new Set(), forms: [] };
  for (const svar of q.svar) {
    for (const text of [svar.s, ...(svar.a ?? [])]) {
      const full = normaliser(text);
      const name = core(split(lower(text))) || full;
      // The typo limit follows the name alone: "Ål kommune" allows no more typos than "Ål".
      for (const form of [full, name]) {
        if (!form || index.exact.has(form)) continue;
        index.exact.set(form, svar);
        index.forms.push({ form, max: allowed(name.length), digits: digits(form), svar });
      }
    }
  }
  for (const text of q.feil ?? []) index.wrong.add(normaliser(text));
  cache.set(q, index);
  return index;
}

export const matcher: Matcher = (tekst, q, brukt) => {
  const typed = variants(tekst);
  if (!typed.length) return { type: 'feil' };
  const { exact, wrong, forms } = indexOf(q);
  const result = (type: 'riktig' | 'nesten', svar: Svar) =>
    brukt.has(svar.s) ? ({ type: 'brukt' } as const) : { type, svar };

  for (const text of typed) {
    const svar = exact.get(text);
    if (svar) return result('riktig', svar);
  }
  if (typed.some((text) => wrong.has(text))) return { type: 'feil' };

  // A plural or definite ending on an answer. Endings that point at two answers are left to the typo rules.
  const bases = baseForms(tekst);
  const inflected = new Set(bases.flatMap((base) => exact.get(base) ?? []));
  if (inflected.size === 1) return result('riktig', [...inflected][0]!);
  if (bases.some((base) => wrong.has(base))) return { type: 'feil' };

  // Closest answer. Two aliases of one answer are not a tie, two different answers are.
  let best = 3;
  let found: Svar | undefined;
  let tie = false;
  for (const text of typed) {
    const numbers = digits(text);
    for (const f of forms) {
      if (!f.max || f.digits !== numbers) continue;
      const d = distance(text, f.form, f.max);
      if (d > f.max || d > best) continue;
      if (d < best) {
        best = d;
        found = f.svar;
        tie = false;
      } else if (f.svar !== found) tie = true;
    }
  }
  if (!found || tie) return { type: 'feil' };
  // A known wrong answer that is just as close wins.
  for (const text of typed) {
    for (const form of wrong) if (distance(text, form, best) <= best) return { type: 'feil' };
  }
  return result('nesten', found);
};
