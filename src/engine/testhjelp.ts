// Shared by the engine tests: a synthetic bank, an exact matcher and states that fail loudly if anything mutates them.
import type {
  Balanse, Bank, Friksjon, GrepType, Handling, Kategori, Matcher, Oppsett, Sporsmal, Steg, Tilstand,
} from '../contracts';
import balanseFil from '../data/balance.json';
import { lagBank } from '../data/bank';
import { lagMotor } from './motor';

export const balanse: Balanse = balanseFil;

const KATEGORIER: Kategori[] = ['fjell', 'ski', 'klatring', 'trening', 'marin', 'norge', 'natur'];

/** Answers `a1` … `a5` with friksjon 1–5 on every question. */
export function lagSporsmal(grep: GrepType, nr: number, endring: Partial<Sporsmal> = {}): Sporsmal {
  const kategori = KATEGORIER[nr % KATEGORIER.length]!;
  return {
    id: `${grep}-${String(nr).padStart(3, '0')}`,
    kategori,
    grep,
    tekst: 'Nevn noe',
    svar: ([1, 2, 3, 4, 5] as Friksjon[]).map((f) => ({ s: `a${f}`, f })),
    kilde: 'test',
    ...endring,
  };
}

export const testBank = (perStorrelse = 40): Bank =>
  lagBank(
    (['jugg', 'list', 'mikro'] as const).flatMap((g) => Array.from({ length: perStorrelse }, (_, i) => lagSporsmal(g, i))),
  );

export const normaliser = (tekst: string) => tekst.trim().toLowerCase();

export const matcher: Matcher = (tekst, q, brukt) => {
  const t = normaliser(tekst);
  const svar = q.svar.find((s) => normaliser(s.s) === t);
  if (!svar) return { type: 'feil' };
  return brukt.has(svar.s) ? { type: 'brukt' } : { type: 'riktig', svar };
};

export function dypfrys<T>(x: T): T {
  if (typeof x === 'object' && x !== null && !Object.isFrozen(x)) {
    Object.freeze(x);
    Object.values(x).forEach(dypfrys);
  }
  return x;
}

export const oppsett: Oppsett = {
  modus: 'fritur', seed: 7, dato: '2026-12-27', figur: 'pal', sekk: [], roligTempo: false,
};

export function lagSpill(bank: Bank = testBank()) {
  const motor = lagMotor({ bank, matcher, normaliser, balanse });
  const frys = (s: Steg): Steg => (dypfrys(s.tilstand), s);
  const start = (o: Partial<Oppsett> = {}) => frys(motor.start({ ...oppsett, ...o }));
  const gjor = (t: Tilstand, h: Handling) => frys(motor.reduser(dypfrys(t), h));
  const neste = (t: Tilstand, h: Handling) => gjor(t, h).tilstand;
  const velg = (t: Tilstand, indeks: 0 | 1 | 2 = 0) => neste(t, { type: 'VELG_GREP', indeks });
  const svar = (t: Tilstand, tekst: string) => neste(t, { type: 'SVAR', tekst });
  /** Opens a hold and answers it correctly. */
  const tak = (t: Tilstand, indeks: 0 | 1 | 2 = 0, f: Friksjon = 3) => svar(velg(t, indeks), `a${f}`);
  /** Correct answers until the next ledge or the end. */
  const tilHylle = (t: Tilstand, indeks: 0 | 1 | 2 = 0, f: Friksjon = 3) => {
    let neste_ = t;
    while (neste_.fase === 'velgGrep') neste_ = tak(neste_, indeks, f);
    return neste_;
  };
  /** A fresh run standing at the bottom of section `seksjon`. */
  const iSeksjon = (seksjon: number, o: Partial<Oppsett> = {}) => {
    let t = start(o).tilstand;
    while (t.seksjon < seksjon) t = neste(tilHylle(t), { type: 'KLATRE_VIDERE' });
    return t;
  };
  return { motor, bank, start, gjor, neste, velg, svar, tak, tilHylle, iSeksjon };
}
