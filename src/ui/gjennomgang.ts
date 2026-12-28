// What the review list says about each question of a run. Pure.
import type { Bank, Friksjon, TakLogg } from '../contracts';

export interface Rad {
  id: string;
  sporsmal: string;
  svar?: string;
  friksjon?: Friksjon;
  /** Up to two answers the player did not use: friksjon 5 if there are any, otherwise rarer ones than theirs. */
  andre: string[];
  /** `andre` are friksjon 5. */
  urfjell: boolean;
}

export function gjennomgang(logg: readonly TakLogg[], bank: Bank): Rad[] {
  const brukt = new Map<string, Set<string>>();
  for (const tak of logg) {
    if (tak.svar === undefined) continue;
    const sett = brukt.get(tak.sporsmalId) ?? new Set<string>();
    brukt.set(tak.sporsmalId, sett.add(tak.svar));
  }
  return logg.map((tak) => {
    const q = bank.hent(tak.sporsmalId);
    const ledige = (q?.svar ?? []).filter((s) => !brukt.get(tak.sporsmalId)?.has(s.s)).sort((a, b) => b.f - a.f);
    const femmere = ledige.filter((s) => s.f === 5);
    const ditt = q?.svar.find((s) => s.s === tak.svar)?.f ?? 0;
    const andre = (femmere.length ? femmere : ledige.filter((s) => s.f > ditt)).slice(0, 2).map((s) => s.s);
    return {
      id: tak.sporsmalId, sporsmal: q?.tekst ?? '', svar: tak.svar, friksjon: tak.friksjon, andre,
      urfjell: femmere.length > 0,
    };
  });
}
