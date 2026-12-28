// What the main button on the start screen will start (phase-2.md, "What the main button starts"). Pure.
import type { DuellData, Modus, Tilstand } from '../contracts';
import type { Plass } from './lagring';

export interface Duell {
  kode: string;
  data: DuellData;
}

export type StartValg =
  | { hva: 'seed'; seed: number }
  | { hva: 'duell'; duell: Duell }
  | { hva: 'fortsett'; plass: Plass; tilstand: Tilstand }
  | { hva: 'dagens' }
  | { hva: 'fritur' };

export interface StartGrunnlag {
  /** From ?seed=. */
  seed?: number | undefined;
  duell?: Duell | undefined;
  /** Unfinished runs that are still valid: a `dagens` from another date is not passed in. */
  dagens?: Tilstand | undefined;
  annen?: Tilstand | undefined;
  sist?: Plass | undefined;
  /** Today's Dagens tur has been counted. */
  dagensFerdig: boolean;
}

export function velgStart(g: StartGrunnlag): StartValg {
  if (g.seed !== undefined) return { hva: 'seed', seed: g.seed };
  if (g.duell) return { hva: 'duell', duell: g.duell };
  const sist = g.sist && g[g.sist];
  if (g.sist && sist) return { hva: 'fortsett', plass: g.sist, tilstand: sist };
  if (!g.dagensFerdig) {
    return g.dagens ? { hva: 'fortsett', plass: 'dagens', tilstand: g.dagens } : { hva: 'dagens' };
  }
  if (g.annen) return { hva: 'fortsett', plass: 'annen', tilstand: g.annen };
  return { hva: 'fritur' };
}

export const modusFor = (v: StartValg): Modus =>
  v.hva === 'fortsett' ? v.tilstand.modus : v.hva === 'duell' ? 'duell' : v.hva === 'dagens' ? 'dagens' : 'fritur';

/** ?seed=<uint32>, or undefined. */
export function lesSeed(tekst: string | null): number | undefined {
  if (tekst === null || !/^\d{1,10}$/.test(tekst)) return undefined;
  const tall = Number(tekst);
  return tall <= 0xffffffff ? tall : undefined;
}
