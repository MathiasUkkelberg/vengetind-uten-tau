// Which questions the holds ask: a seeded plan over every spot on the mountain (ops/specs/phase-1.md, "Drawing questions").
// Everything here is a pure function of (seed, dato, bank), so everybody at the same spot sees the same holds.
import type { Balanse, GrepType, Sporsmal } from '../contracts';
import { hash32, mulberry32 } from './rng';

export const GREP: readonly GrepType[] = ['jugg', 'list', 'mikro'];

/** Marinpartiet is filled first and may offer the same category on several holds. */
const MARINPARTIET = 2;
/** Relative chance of a category that is already on another hold in the same offer. */
const SAMME_KATEGORI = 0.25;

/** The questions that can be drawn on a date, per size, sorted by id (never file order). */
export type Pool = Readonly<Record<GrepType, readonly Sporsmal[]>>;

export function lagPool(sporsmal: readonly Sporsmal[], dato: string): Pool {
  const sortert = [...sporsmal].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const perStorrelse = (grep: GrepType): Sporsmal[] => {
    const alle = sortert.filter((q) => q.grep === grep);
    const aktive = alle.filter((q) => (q.fra === undefined || q.fra <= dato) && (q.til === undefined || dato <= q.til));
    // A bank with nothing live on this date is broken content. Playing with retired questions beats a missing hold.
    return aktive.length ? aktive : alle;
  };
  return { jugg: perStorrelse('jugg'), list: perStorrelse('list'), mikro: perStorrelse('mikro') };
}

/** The planned question per size (jugg, list, mikro) for one spot. */
export type Plass = readonly (Sporsmal | undefined)[];

interface Tabell {
  bit: number[];          // one bit per question: its category
  grunnvekt: number[][];  // [section][question]: kategoriVekt, 1 when not listed
}

/** The weights depend on the pool and balance.json only, so all trips on one date share them. */
const husket = new WeakMap<Pool, WeakMap<Balanse, Record<GrepType, Tabell>>>();

function vektTabeller(pool: Pool, balanse: Balanse): Record<GrepType, Tabell> {
  let perBalanse = husket.get(pool);
  if (!perBalanse) husket.set(pool, (perBalanse = new WeakMap()));
  let tabeller = perBalanse.get(balanse);
  if (!tabeller) {
    const kategorier = [...new Set(GREP.flatMap((g) => pool[g].map((q) => q.kategori)))];
    const lag = (grep: GrepType): Tabell => ({
      bit: pool[grep].map((q) => 1 << kategorier.indexOf(q.kategori)),
      grunnvekt: balanse.seksjonSteg.map((_, s) => pool[grep].map((q) => balanse.kategoriVekt?.[s]?.[q.kategori] ?? 1)),
    });
    perBalanse.set(balanse, (tabeller = { jugg: lag('jugg'), list: lag('list'), mikro: lag('mikro') }));
  }
  return tabeller;
}

export interface Plan {
  pool: Pool;
  hent(seksjon: number, steg: number, omkast: number): Plass;
}

export function lagPlan(pool: Pool, seed: number, balanse: Balanse): Plan {
  const steg = balanse.seksjonSteg;
  const start: number[] = [];
  let antallPlasser = 0;
  for (const n of steg) {
    start.push(antallPlasser);
    antallPlasser += n;
  }
  const rekkefolge = [MARINPARTIET, ...steg.map((_, s) => s).filter((s) => s !== MARINPARTIET)];

  const rng = mulberry32(hash32(`${seed}:plan`));
  const tabeller = vektTabeller(pool, balanse);
  const brukt = {
    jugg: { tatt: new Uint8Array(pool.jugg.length), antall: 0 },
    list: { tatt: new Uint8Array(pool.list.length), antall: 0 },
    mikro: { tatt: new Uint8Array(pool.mikro.length), antall: 0 },
  };
  const vekter: number[] = [];

  /** `iTilbudet` is a bit set of the categories already on the offer. Returns an index into the pool, or -1. */
  const trekk = (grep: GrepType, seksjon: number, iTilbudet: number): number => {
    const n = pool[grep].length;
    if (!n) return -1;
    const bruk = brukt[grep];
    if (bruk.antall >= n) {
      bruk.tatt.fill(0);
      bruk.antall = 0;
    }
    const { bit, grunnvekt } = tabeller[grep];
    const grunn = grunnvekt[seksjon]!;
    const demp = seksjon === MARINPARTIET ? 0 : iTilbudet;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const vekt = bruk.tatt[i] ? 0 : bit[i]! & demp ? grunn[i]! * SAMME_KATEGORI : grunn[i]!;
      vekter[i] = vekt;
      sum += vekt;
    }
    let r = rng() * sum;
    let valgt = -1;
    for (let i = 0; i < n; i++) {
      if (bruk.tatt[i]) continue;
      valgt = i;
      r -= vekter[i]!;
      if (r < 0) break;
    }
    bruk.tatt[valgt] = 1;
    bruk.antall++;
    return valgt;
  };

  /** Pass r over all spots serves omkast r. Passes are built strictly in order, so call order never matters. */
  const runder: Plass[][] = [];
  const nyRunde = () => {
    const runde = new Array<Plass>(antallPlasser);
    for (const s of rekkefolge) {
      for (let i = 0; i < steg[s]!; i++) {
        let iTilbudet = 0;
        runde[start[s]! + i] = GREP.map((grep) => {
          const valgt = trekk(grep, s, iTilbudet);
          if (valgt < 0) return undefined;
          iTilbudet |= tabeller[grep].bit[valgt]!;
          return pool[grep][valgt];
        });
      }
    }
    runder.push(runde);
  };

  return {
    pool,
    hent(seksjon, steget, omkast) {
      while (runder.length <= omkast) nyRunde();
      return runder[omkast]![start[seksjon]! + steget] ?? [];
    },
  };
}

/**
 * The question actually shown. A planned question that was already opened in this run is replaced by the next unopened
 * one of the same size (same category first). When every one is opened, the one opened longest ago comes back.
 * `sistApnet` maps id → position of its latest opening in the run.
 */
export function erstattApnet(
  planlagt: Sporsmal,
  sammeStorrelse: readonly Sporsmal[],
  sistApnet: ReadonlyMap<string, number>,
): Sporsmal {
  if (!sistApnet.has(planlagt.id)) return planlagt;
  const fra = sammeStorrelse.findIndex((q) => q.id === planlagt.id) + 1;
  const etter = [...sammeStorrelse.slice(fra), ...sammeStorrelse.slice(0, fra)];
  const uapnet = etter.filter((q) => !sistApnet.has(q.id));
  const neste = uapnet.find((q) => q.kategori === planlagt.kategori) ?? uapnet[0];
  if (neste) return neste;
  return etter.reduce((eldst, q) => (sistApnet.get(q.id)! < sistApnet.get(eldst.id)! ? q : eldst), planlagt);
}
