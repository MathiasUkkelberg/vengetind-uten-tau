// Checks a saved run before it is resumed. localStorage is untrusted: every field is checked against the rules, and a
// state that doesn't hold together is thrown away, never repaired.
import {
  SEKSJONER,
  type Balanse, type Bank, type GyldigTilstand, type Handling, type Kategori, type Tilstand, type Utfall, type Utstyr,
} from '../contracts';
import balanseFil from '../data/balance.json';
import { erDato } from './dato';
import { lagMotor, lagResultat } from './motor';
import { GREP } from './plan';

const b: Balanse = balanseFil;
const KATEGORIER: readonly Kategori[] = ['fjell', 'ski', 'klatring', 'trening', 'marin', 'norge', 'natur'];
const UTSTYR: readonly Utstyr[] = ['kalk', 'proteinshake', 'formelsamling', 'skifeller', 'termos'];
/** Far beyond any real run. Bytt grep is free of falls in Anmarsjen, so the rules give no limit of their own. */
const MAKS_TAK = 2000;

type Objekt = Record<string, unknown>;
const erObjekt = (x: unknown): x is Objekt => typeof x === 'object' && x !== null && !Array.isArray(x);
const erHeltall = (x: unknown, fra: number, til: number): x is number =>
  Number.isInteger(x) && (x as number) >= fra && (x as number) <= til;
const erTall = (x: unknown, fra: number, til: number): x is number => typeof x === 'number' && x >= fra && x <= til;
const erEn = <T>(liste: readonly T[], x: unknown): x is T => (liste as readonly unknown[]).includes(x);
const erBool = (x: unknown): x is boolean => typeof x === 'boolean';
const erTekst = (x: unknown): x is string => typeof x === 'string';

/** Deep equality of two JSON values, where a field set to undefined is the same as a missing one. */
function lik(a: unknown, c: unknown): boolean {
  if (a === c) return true;
  if (typeof a !== 'object' || typeof c !== 'object' || a === null || c === null) return false;
  if (Array.isArray(a) !== Array.isArray(c)) return false;
  const x = a as Objekt;
  const y = c as Objekt;
  const nokler = new Set([...Object.keys(x), ...Object.keys(y)]);
  return [...nokler].every((n) => lik(x[n], y[n]));
}

const erTilbud = (x: unknown, bank: Bank): boolean =>
  erObjekt(x) && erHeltall(x.indeks, 0, 2) && x.grep === GREP[x.indeks] && erEn(KATEGORIER, x.kategori) &&
  erTekst(x.sporsmalId) && bank.hent(x.sporsmalId) !== undefined;

const erTak = (x: unknown, bank: Bank): boolean =>
  erObjekt(x) && erTekst(x.sporsmalId) && bank.hent(x.sporsmalId) !== undefined &&
  erHeltall(x.seksjon, 0, SEKSJONER.length - 1) && erEn(GREP, x.grep) && erEn(KATEGORIER, x.kategori) &&
  (x.svar === undefined ? x.friksjon === undefined : erTekst(x.svar) && erHeltall(x.friksjon, 1, 5)) &&
  erHeltall(x.glipp, 0, Number.MAX_SAFE_INTEGER) && Array.isArray(x.avvist) && x.avvist.every(erTekst) && erBool(x.byttet);

const erProtest = (x: unknown, bank: Bank): boolean =>
  erObjekt(x) && erTekst(x.sporsmalId) && bank.hent(x.sporsmalId) !== undefined && erTekst(x.svar);

/** Each field on its own. */
function harGyldigeFelt(t: Objekt, bank: Bank): boolean {
  const sg = t.sisteGlipp;
  return (
    erEn(['dagens', 'fritur', 'duell'], t.modus) && erHeltall(t.seed, 0, 0xffffffff) && erDato(t.dato) &&
    (t.turNr === undefined || erHeltall(t.turNr, 1, Number.MAX_SAFE_INTEGER)) &&
    erEn(['pal', 'bendik', 'sunniva', 'turid'], t.figur) && erBool(t.roligTempo) &&
    erEn(['velgGrep', 'svarer', 'hylle', 'ferdig'], t.fase) &&
    erHeltall(t.seksjon, 0, SEKSJONER.length - 1) && erHeltall(t.steg, 0, b.seksjonSteg[t.seksjon]!) &&
    erHeltall(t.omkast, 0, MAKS_TAK) && erHeltall(t.moh, SEKSJONER[0]!.fraMoh, SEKSJONER.at(-1)!.tilMoh) &&
    erTall(t.pumpe, 0, t.seksjon === 0 ? b.anmarsjMaksPump : b.maksPump) &&
    erHeltall(t.minutter, 0, Number.MAX_SAFE_INTEGER) && erHeltall(t.uvaerMin, b.uvaer.tidligstMin, b.uvaer.senestMin) &&
    t.vatt === t.minutter > t.uvaerMin &&
    Array.isArray(t.tilbud) && t.tilbud.length <= 3 && t.tilbud.every((x) => erTilbud(x, bank)) &&
    (t.aktivt === undefined || erTilbud(t.aktivt, bank)) &&
    Array.isArray(t.sekk) && t.sekk.length <= b.sekk.antall && t.sekk.every((u) => erEn(UTSTYR, u)) &&
    new Set(t.sekk).size === t.sekk.length &&
    erBool(t.proteinshakeAktiv) && (t.hint === undefined || erTekst(t.hint)) && erBool(t.harHvilt) &&
    erBool(t.harProtestert) &&
    (sg === undefined ||
      (erObjekt(sg) && erTekst(sg.tekst) && erTall(sg.pumpe, 0, b.glippPump) && erBool(sg.brukteProteinshake))) &&
    erHeltall(t.stil, 0, Number.MAX_SAFE_INTEGER) &&
    Array.isArray(t.logg) && t.logg.length <= MAKS_TAK && t.logg.every((l) => erTak(l, bank)) &&
    Array.isArray(t.protester) && t.protester.every((p) => erProtest(p, bank)) &&
    t.protester.length === (t.harProtestert ? 1 : 0)
  );
}

/** The fields against each other: could the engine have made this state? */
function hengerSammen(t: Tilstand): boolean {
  const seksjon = SEKSJONER[t.seksjon]!;
  const antall = b.seksjonSteg[t.seksjon]!;
  if (t.moh !== Math.round(seksjon.fraMoh + ((seksjon.tilMoh - seksjon.fraMoh) * t.steg) / antall)) return false;
  // The plan is built up to `omkast` rounds, so it must never be more than the swaps actually made.
  if (t.omkast > t.logg.filter((l) => l.byttet).length) return false;
  if (t.fase !== 'ferdig' && (t.resultat !== undefined || t.pumpe >= b.maksPump)) return false;

  const sist = t.logg.at(-1);
  const aktivtStemmer =
    t.aktivt !== undefined && sist !== undefined && sist.sporsmalId === t.aktivt.sporsmalId &&
    sist.seksjon === t.seksjon && sist.grep === t.aktivt.grep;
  const lukket = t.aktivt === undefined && t.sisteGlipp === undefined && t.hint === undefined;

  switch (t.fase) {
    case 'velgGrep':
      return t.steg < antall && t.tilbud.length > 0 && lukket;
    case 'svarer':
      return t.steg < antall && aktivtStemmer && lik(t.aktivt, t.tilbud.find((x) => x.indeks === t.aktivt!.indeks));
    case 'hylle':
      return t.steg === antall && t.seksjon < SEKSJONER.length - 1 && t.tilbud.length === 0 && lukket;
    case 'ferdig': {
      const r: unknown = t.resultat;
      if (!erObjekt(r) || !erEn<Utfall>(['topp', 'snudde', 'falt'], r.utfall)) return false;
      const mulig =
        r.utfall === 'falt'
          ? t.seksjon > 0 && t.steg < antall && t.pumpe >= b.maksPump && aktivtStemmer
          : t.steg === antall && lukket && (r.utfall === 'topp') === (t.seksjon === SEKSJONER.length - 1);
      return mulig && lik(r, lagResultat(t, r.utfall, b));
    }
  }
}

export const gyldigTilstand: GyldigTilstand = (raa, bank) => {
  try {
    if (!erObjekt(raa) || !harGyldigeFelt(raa, bank)) return null;
    const t = raa as unknown as Tilstand;
    if (!hengerSammen(t)) return null;
    // Last: the engine itself has to accept a move from here. A finished run takes none (bar Protest).
    if (t.fase !== 'ferdig') {
      const motor = lagMotor({ bank, matcher: () => ({ type: 'feil' }), normaliser: (s) => s, balanse: b });
      const trekk: Handling =
        t.fase === 'velgGrep' ? { type: 'VELG_GREP', indeks: t.tilbud[0]!.indeks }
        : t.fase === 'svarer' ? { type: 'BYTT_GREP' }
        : { type: 'SNU' };
      if (motor.reduser(t, trekk).tilstand === t) return null;
    }
    return t;
  } catch {
    return null;
  }
};
