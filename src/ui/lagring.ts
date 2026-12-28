// localStorage under `vut:v1`, with an in-memory fallback (private mode, full or blocked storage).
// Every part is checked on its own, so one corrupt part doesn't delete the rest. Saved runs and progress are
// stored as they are; the engine validates them (gyldigTilstand, lesFremgang) when they are read.
import type { Figur, Utstyr } from '../contracts';

const NOKKEL = 'vut:v1';

export const FIGURER: readonly Figur[] = ['pal', 'bendik', 'sunniva', 'turid'];
export const UTSTYR: readonly Utstyr[] = ['kalk', 'proteinshake', 'formelsamling', 'skifeller', 'termos'];

/** Two saved runs: Dagens tur, and everything else (Fritur, Duell). */
export type Plass = 'dagens' | 'annen';
export interface Tur {
  tilstand: unknown;
  /** The duel code this run is played against. */
  duell?: string;
}

export interface Lagret {
  hintSett: boolean;
  lyd: boolean;
  effekter: number; // 0–10
  musikk: number; // 0–10
  rolig: boolean;
  figur: Figur;
  sekk: Utstyr[];
  fremgang?: unknown;
  dagens?: Tur;
  annen?: Tur;
  /** The slot played last. */
  sist?: Plass;
}

export type Lager = Pick<Storage, 'getItem' | 'setItem'>;

function nettleserlager(): Lager | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

const volum = (v: unknown, ellers: number): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10 ? v : ellers;

const tur = (v: unknown): Tur | undefined => {
  if (!v || typeof v !== 'object' || !('tilstand' in v)) return undefined;
  const { tilstand, duell } = v as Record<string, unknown>;
  return { tilstand, ...(typeof duell === 'string' ? { duell } : {}) };
};

/** `antall` = how many items fit in the pack (balance.json). */
export function lesLagret(raa: unknown, antall = 2): Lagret {
  const r = (raa && typeof raa === 'object' ? raa : {}) as Record<string, unknown>;
  const sekk = Array.isArray(r.sekk)
    ? [...new Set(r.sekk)].filter((u): u is Utstyr => UTSTYR.includes(u as Utstyr)).slice(0, antall)
    : (['kalk', 'proteinshake'] as Utstyr[]);
  const dagens = tur(r.dagens);
  const annen = tur(r.annen);
  return {
    hintSett: r.hintSett === true,
    lyd: r.lyd !== false,
    effekter: volum(r.effekter, 8),
    musikk: volum(r.musikk, 5),
    rolig: r.rolig === true,
    figur: FIGURER.includes(r.figur as Figur) ? (r.figur as Figur) : 'pal',
    sekk,
    ...(r.fremgang === undefined ? {} : { fremgang: r.fremgang }),
    ...(dagens ? { dagens } : {}),
    ...(annen ? { annen } : {}),
    ...(r.sist === 'dagens' || r.sist === 'annen' ? { sist: r.sist } : {}),
  };
}

export function lagLagring(lager: Lager | undefined = nettleserlager(), antall = 2) {
  let raa: unknown = null;
  try {
    raa = JSON.parse(lager?.getItem(NOKKEL) ?? 'null');
  } catch {
    // Unreadable or corrupt: start fresh.
  }
  let minne = lesLagret(raa, antall);
  return {
    les: (): Lagret => minne,
    /** A key set to undefined is removed. */
    skriv(nytt: { [K in keyof Lagret]?: Lagret[K] | undefined }): void {
      minne = { ...minne, ...nytt } as Lagret;
      try {
        lager?.setItem(NOKKEL, JSON.stringify(minne));
      } catch {
        // Keep it in memory.
      }
    },
  };
}
