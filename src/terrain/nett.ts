// Turns the two height lattices into triangle meshes. Decimation is a right-triangle bisection
// (longest-edge split) driven by the height error, run on 64-cell tiles that share one error map, so
// there are no cracks inside a mesh. All work is in local metres; tilScene does the axis change.
import { tilScene, type Kvalitet, type TerrengNett } from '../contracts';
import type { Gitter } from './pakke';

const FLIS = 64;
const SKJORT_M = 12;
/** Allowed vertical error in metres. */
const FEIL: Record<Kvalitet, { omland: number; topp: number }> = {
  lav: { omland: 2.6, topp: 1.5 },
  hoy: { omland: 1.1, topp: 0.6 },
};

export type Hoydefunksjon = (x: number, y: number) => number;

/** Lattice cells of `omland` that `topp` covers. */
function hull(omland: Gitter, topp: Gitter) {
  const j0 = Math.round((topp.west - omland.west) / omland.step);
  const i0 = Math.round((omland.north - topp.north) / omland.step);
  const celler = Math.round(((topp.n - 1) * topp.step) / omland.step);
  return { i0, i1: i0 + celler, j0, j1: j0 + celler };
}

/**
 * Makes the two meshes meet exactly: the surroundings take the patch's heights along the hole, and the patch's
 * outer edge runs straight between those shared points, whatever the patch does in between.
 */
function sy(omland: Gitter, topp: Gitter): [Gitter, Gitter] {
  const { n } = topp;
  const hver = Math.round(omland.step / topp.step);
  const { i0, j0 } = hull(omland, topp);
  const o = omland.h.slice();
  const h = topp.h.slice();
  // North, south, west and east edge: point k of the patch, and shared point s of the surroundings.
  const kanter = [
    [(k: number) => k, (s: number) => i0 * omland.n + j0 + s],
    [(k: number) => (n - 1) * n + k, (s: number) => (i0 + (n - 1) / hver) * omland.n + j0 + s],
    [(k: number) => k * n, (s: number) => (i0 + s) * omland.n + j0],
    [(k: number) => k * n + n - 1, (s: number) => (i0 + s) * omland.n + j0 + (n - 1) / hver],
  ] as const;
  for (const [pos, felles] of kanter) {
    for (let k = 0; k < n; k += hver) o[felles(k / hver)] = h[pos(k)]!;
    for (let k = 0; k < n - 1; k += hver) {
      const a = h[pos(k)]!;
      const b = h[pos(k + hver)]!;
      for (let s = 1; s < hver; s++) h[pos(k + s)] = Math.round(a + ((b - a) * s) / hver);
    }
  }
  return [
    { ...omland, h: o },
    { ...topp, h },
  ];
}

/** Lakes and fjord: large connected patches that are exactly flat in the elevation model. */
function finnVann(g: Gitter, minste: number): Uint8Array {
  const { n, h } = g;
  const naboer = [-n - 1, -n, -n + 1, -1, 1, n - 1, n, n + 1];
  const flat = new Uint8Array(n * n);
  for (let i = 1; i < n - 1; i++) {
    for (let j = 1; j < n - 1; j++) {
      const k = i * n + j;
      if (naboer.every((d) => Math.abs(h[k + d]! - h[k]!) <= 1)) flat[k] = 1;
    }
  }
  const vann = new Uint8Array(n * n);
  const sett = new Uint8Array(n * n);
  for (let start = 0; start < n * n; start++) {
    if (!flat[start] || sett[start]) continue;
    const omrade = [start];
    sett[start] = 1;
    for (let q = 0; q < omrade.length; q++) {
      for (const d of naboer) {
        const k = omrade[q]! + d;
        if (flat[k] && !sett[k] && Math.abs(h[k]! - h[omrade[q]!]!) <= 1) {
          sett[k] = 1;
          omrade.push(k);
        }
      }
    }
    if (omrade.length < minste) continue;
    for (const k of omrade) {
      vann[k] = 1;
      // Include the shore points at the same level.
      for (const d of naboer) if (Math.abs(h[k + d]! - h[k]!) <= 1) vann[k + d] = 1;
    }
  }
  return vann;
}

/** Surface triangles as lattice indices, counter-clockwise seen from above. */
function forenkle(g: Gitter, maksFeil: number, vekt: (k: number) => number, tving: readonly number[]): number[] {
  const { n, h } = g;
  const feil = new Float32Array(n * n);
  for (const k of tving) feil[k] = Infinity;
  const toleranse = maksFeil * 10; // decimetres

  type Besok = (ai: number, aj: number, bi: number, bj: number, ci: number, cj: number, dybde: number) => void;
  const rotter = (besok: Besok) => {
    for (let i = 0; i < n - 1; i += FLIS) {
      for (let j = 0; j < n - 1; j += FLIS) {
        besok(i, j, i + FLIS, j + FLIS, i, j + FLIS, 0);
        besok(i + FLIS, j + FLIS, i, j, i + FLIS, j, 0);
      }
    }
  };

  // Errors bottom-up, one depth at a time across all tiles, so both sides of a shared edge agree.
  const maksDybde = 2 * Math.log2(FLIS) - 1;
  for (let mal = maksDybde; mal >= 0; mal--) {
    const malFeil: Besok = (ai, aj, bi, bj, ci, cj, dybde) => {
      const mi = (ai + bi) >> 1;
      const mj = (aj + bj) >> 1;
      if (dybde < mal) {
        malFeil(ci, cj, ai, aj, mi, mj, dybde + 1);
        malFeil(bi, bj, ci, cj, mi, mj, dybde + 1);
        return;
      }
      const m = mi * n + mj;
      let e = Math.max(feil[m]!, Math.abs(h[m]! - (h[ai * n + aj]! + h[bi * n + bj]!) / 2) / vekt(m));
      if (dybde < maksDybde) {
        e = Math.max(e, feil[((ai + ci) >> 1) * n + ((aj + cj) >> 1)]!, feil[((bi + ci) >> 1) * n + ((bj + cj) >> 1)]!);
      }
      feil[m] = e;
    };
    rotter(malFeil);
  }

  const ut: number[] = [];
  const bygg: Besok = (ai, aj, bi, bj, ci, cj, dybde) => {
    const mi = (ai + bi) >> 1;
    const mj = (aj + bj) >> 1;
    if (dybde <= maksDybde && feil[mi * n + mj]! > toleranse) {
      bygg(ci, cj, ai, aj, mi, mj, dybde + 1);
      bygg(bi, bj, ci, cj, mi, mj, dybde + 1);
    } else {
      ut.push(ai * n + aj, bi * n + bj, ci * n + cj);
    }
  };
  rotter(bygg);
  return ut;
}

/** Lattice points around the route, so the mesh there is at full resolution and the line lies on the surface. */
function langsRuta(g: Gitter, rute: readonly { x: number; y: number }[]): number[] {
  const ut: number[] = [];
  for (let p = 0; p < rute.length - 1; p++) {
    const a = rute[p]!;
    const b = rute[p + 1]!;
    const deler = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / g.step));
    for (let d = 0; d <= deler; d++) {
      const j = Math.floor((a.x + ((b.x - a.x) * d) / deler - g.west) / g.step);
      const i = Math.floor((g.north - a.y - ((b.y - a.y) * d) / deler) / g.step);
      if (i < 0 || j < 0 || i >= g.n - 1 || j >= g.n - 1) continue;
      ut.push(i * g.n + j, i * g.n + j + 1, (i + 1) * g.n + j, (i + 1) * g.n + j + 1);
    }
  }
  return ut;
}

const RETNINGER = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
const AO_AVSTAND = [18, 45, 110, 270];

/** Sky view from the horizon angle in eight directions. 255 = fully open. */
function okklusjon(hoyde: Hoydefunksjon, x: number, y: number, z: number): number {
  let sum = 0;
  for (const [dx, dy] of RETNINGER) {
    let bratt = 0;
    for (const r of AO_AVSTAND) bratt = Math.max(bratt, (hoyde(x + dx! * r, y + dy! * r) - z - 1) / r);
    sum += bratt / Math.sqrt(1 + bratt * bratt);
  }
  return Math.round(255 * Math.max(0, Math.min(1, 1 - (sum / 8) * 1.25)));
}

/** Packs lattice triangles into the arrays of the contract, with a vertical skirt along `kant`. */
function pakk(
  navn: TerrengNett['navn'],
  g: Gitter,
  trekanter: readonly number[],
  kant: (a: number, b: number) => boolean,
  vannKart: Uint8Array,
  hoyde: Hoydefunksjon,
): TerrengNett {
  const { n, h, step, west, north } = g;
  const plass = new Int32Array(n * n).fill(-1);
  const punkter: number[] = [];
  const indeks = (k: number) => {
    if (plass[k]! < 0) plass[k] = punkter.push(k) - 1;
    return plass[k]!;
  };
  const indekser: number[] = trekanter.map(indeks);
  const skjortKanter: [number, number][] = [];
  for (let t = 0; t < trekanter.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = trekanter[t + e]!;
      const b = trekanter[t + ((e + 1) % 3)]!;
      if (kant(a, b)) skjortKanter.push([a, b]);
    }
  }

  const antall = punkter.length + skjortKanter.length * 4;
  const posisjoner = new Float32Array(antall * 3);
  const helning = new Uint8Array(antall);
  const ao = new Uint8Array(antall);
  const vann = new Uint8Array(antall);

  punkter.forEach((k, v) => {
    const i = Math.floor(k / n);
    const j = k - i * n;
    const x = west + j * step;
    const y = north - i * step;
    const z = h[k]! / 10;
    posisjoner.set(tilScene(x, y, z), v * 3);
    const v0 = j > 0 ? k - 1 : k;
    const v1 = j < n - 1 ? k + 1 : k;
    const n0 = i > 0 ? k - n : k;
    const n1 = i < n - 1 ? k + n : k;
    const dx = (h[v1]! - h[v0]!) / 10 / ((v1 - v0) * step);
    const dy = (h[n0]! - h[n1]!) / 10 / (((n1 - n0) / n) * step);
    helning[v] = Math.round((Math.atan(Math.hypot(dx, dy)) * 180) / Math.PI);
    ao[v] = okklusjon(hoyde, x, y, z);
    vann[v] = vannKart[k]!;
  });

  // Own vertices for the skirt, so it doesn't bend the surface normals. It faces away from its triangle.
  let v = punkter.length;
  for (const [a, b] of skjortKanter) {
    const forste = v;
    for (const [k, ned] of [[a, 0], [b, 0], [a, SKJORT_M], [b, SKJORT_M]] as const) {
      const fra = plass[k]!;
      posisjoner.set(
        [posisjoner[fra * 3]!, posisjoner[fra * 3 + 1]! - ned, posisjoner[fra * 3 + 2]!],
        v * 3,
      );
      helning[v] = helning[fra]!;
      ao[v] = ao[fra]!;
      vann[v] = vann[fra]!;
      v++;
    }
    indekser.push(forste, forste + 2, forste + 1, forste + 1, forste + 2, forste + 3);
  }

  return { navn, posisjoner, indekser: Uint32Array.from(indekser), helning, ao, vann };
}

export function byggNett(
  omlandRaa: Gitter,
  toppRaa: Gitter,
  rute: readonly { x: number; y: number }[],
  hoyde: Hoydefunksjon,
  kvalitet: Kvalitet,
): TerrengNett[] {
  const [omland, topp] = sy(omlandRaa, toppRaa);
  const hver = Math.round(omland.step / topp.step);
  const { i0, i1, j0, j1 } = hull(omland, topp);

  // The hole edge needs every surroundings point, and the patch needs the same points.
  const omlandTving = langsRuta(omland, rute);
  for (let s = 0; s <= j1 - j0; s++) {
    omlandTving.push(i0 * omland.n + j0 + s, i1 * omland.n + j0 + s, (i0 + s) * omland.n + j0, (i0 + s) * omland.n + j1);
  }
  const toppTving = langsRuta(topp, rute);
  for (let k = 0; k < topp.n; k += hver) {
    toppTving.push(k, (topp.n - 1) * topp.n + k, k * topp.n, k * topp.n + topp.n - 1);
  }
  // Decimation must never shave off the summit.
  let hoyest = 0;
  for (let k = 1; k < topp.h.length; k++) if (topp.h[k]! > topp.h[hoyest]!) hoyest = k;
  toppTving.push(hoyest);

  // Less detail far from the summit.
  const vekt = (k: number) => {
    const i = Math.floor(k / omland.n);
    const x = omland.west + (k - i * omland.n) * omland.step;
    const y = omland.north - i * omland.step;
    return 1 + Math.max(0, Math.hypot(x, y) - 1200) / 1600;
  };

  const alle = forenkle(omland, FEIL[kvalitet].omland, vekt, omlandTving);
  const utenfor: number[] = [];
  for (let t = 0; t < alle.length; t += 3) {
    let i = 0;
    let j = 0;
    for (let e = 0; e < 3; e++) {
      const k = alle[t + e]!;
      i += Math.floor(k / omland.n) / 3;
      j += (k % omland.n) / 3;
    }
    if (i > i0 && i < i1 && j > j0 && j < j1) continue;
    utenfor.push(alle[t]!, alle[t + 1]!, alle[t + 2]!);
  }

  const paLinje = (g: Gitter, a: number, b: number, rad: readonly number[], kol: readonly number[]) => {
    const ai = Math.floor(a / g.n);
    const bi = Math.floor(b / g.n);
    const aj = a % g.n;
    const bj = b % g.n;
    return (ai === bi && rad.includes(ai)) || (aj === bj && kol.includes(aj));
  };
  const hullkant = (a: number, b: number) => {
    if (!paLinje(omland, a, b, [i0, i1], [j0, j1])) return false;
    const i = (Math.floor(a / omland.n) + Math.floor(b / omland.n)) / 2;
    const j = ((a % omland.n) + (b % omland.n)) / 2;
    return i >= i0 && i <= i1 && j >= j0 && j <= j1;
  };
  const toppkant = (a: number, b: number) => paLinje(topp, a, b, [0, topp.n - 1], [0, topp.n - 1]);

  return [
    pakk('omland', omland, utenfor, hullkant, finnVann(omland, 30), hoyde),
    pakk('topp', topp, forenkle(topp, FEIL[kvalitet].topp, () => 1, toppTving), toppkant, finnVann(topp, 200), hoyde),
  ];
}
