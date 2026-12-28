// What both views (3D and 2D) read out of the run state. Small and free of three: it ships in the main chunk.
import { SEKSJONER, ruteIndeks, type Tilstand } from '../contracts';

export interface Syn {
  /** Fractional index into the 301 route points: where the climber should end up. */
  indeks: number;
  seksjon: number;
  /** Where the sun and sky colours come from. */
  moh: number;
  /** 0 = clear, 1 = the storm is here. */
  uvaer: number;
  utfall?: 'topp' | 'snudde' | 'falt';
  paHylle: boolean;
}

/** Game minutes before `uvaerMin` when the clouds first show, and how dark it is at each step. */
const UVAER_KURVE: readonly (readonly [igjen: number, styrke: number])[] = [
  [200, 0],
  [150, 0.18],
  [90, 0.48],
  [60, 0.64],
  [30, 0.8],
  [0, 1],
];

export function uvaerStyrke(minutterIgjen: number): number {
  if (minutterIgjen >= UVAER_KURVE[0]![0]) return 0;
  for (let i = 1; i < UVAER_KURVE.length; i++) {
    const [b, sb] = UVAER_KURVE[i]!;
    const [a, sa] = UVAER_KURVE[i - 1]!;
    if (minutterIgjen >= b) return sa + ((sb - sa) * (a - minutterIgjen)) / (a - b);
  }
  return 1;
}

export function lesSyn(t: Tilstand | null): Syn {
  if (!t) return { indeks: 0, seksjon: 0, moh: SEKSJONER[0]!.fraMoh, uvaer: 0, paHylle: false };
  const s = SEKSJONER[t.seksjon] ?? SEKSJONER[0]!;
  const andel = (t.moh - s.fraMoh) / (s.tilMoh - s.fraMoh);
  const utfall = t.fase === 'ferdig' ? t.resultat?.utfall : undefined;
  // How far a fall goes is the engine's rule. It says where it ended, and the landing altitudes are unique.
  const landet = utfall === 'falt' ? SEKSJONER.find((x) => x.fraMoh === t.resultat?.moh) ?? s : undefined;
  const indeks = utfall === 'topp' ? 300 : landet ? landet.fraI : ruteIndeks(s.id, andel);
  return {
    indeks,
    seksjon: s.id,
    moh: landet ? landet.fraMoh : t.moh,
    uvaer: uvaerStyrke(t.uvaerMin - t.minutter),
    utfall,
    paHylle: t.fase === 'hylle',
  };
}

/**
 * From one state of the run to the next, should the climber be put straight there instead of moving? A new or
 * resumed run is, and so is coming back from a fall after a Protest: nobody climbs back up through the mountain.
 */
export function hopper(forrige: Syn, neste: Syn, spill: boolean): boolean {
  if (!spill || (forrige.utfall !== undefined && neste.utfall === undefined)) return true;
  return neste.indeks < forrige.indeks - 0.01 && neste.utfall !== 'falt';
}

export const myk = (x: number): number => {
  const e = Math.min(1, Math.max(0, x));
  return e * e * (3 - 2 * e);
};
