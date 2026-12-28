// Turns the height lattices into triangle meshes. Decimation is a right-triangle bisection (longest-edge
// split) driven by the height error, run on 64-cell tiles that share one error map, so there are no cracks
// inside a mesh. The camera follows the route, so the triangles are spent there: every lattice point near it,
// every second and fourth further out, and only what the height error asks for beyond that.
// All work is in local metres; tilScene does the axis change.
import { tilScene, type Kvalitet, type TerrengNett } from '../contracts';
import { leggTilKulisse } from './kulisse';
import type { Gitter } from './pakke';

const FLIS = 64;
const SKJORT_M = 12;
/** Allowed vertical error in metres. */
const FEIL: Record<Kvalitet, { omland: number; topp: number }> = {
  lav: { omland: 2.8, topp: 1.6 },
  hoy: { omland: 1.1, topp: 0.6 },
};
/** Metres from the route within which every lattice point, every second and every fourth is a vertex. */
const NAER: Record<Kvalitet, readonly [number, number, number]> = {
  lav: [180, 320, 560],
  hoy: [260, 480, 800],
};
/** Vertices along the outer edge, in lattice cells: the spokes of the scenery ring. */
const EKE = 8;

export type Hoydefunksjon = (x: number, y: number) => number;

/** Lattice cells of `omland` that `topp` covers. */
function hull(omland: Gitter, topp: Gitter) {
  const j0 = Math.round((topp.west - omland.west) / omland.step);
  const i0 = Math.round((omland.north - topp.north) / omland.step);
  const celler = Math.round(((topp.n - 1) * topp.step) / omland.step);
  return { i0, i1: i0 + celler, j0, j1: j0 + celler };
}

/** The step of the measured surroundings, and so the spacing of the heights the two meshes share. */
const FELLES_M = 20;

/**
 * Makes the two meshes meet exactly: the surroundings take the patch's heights along the hole every 20 m, and
 * both edges run straight between those shared points, whatever the patch does in between.
 */
function sy(omland: Gitter, topp: Gitter): [Gitter, Gitter] {
  const { n } = topp;
  const hver = Math.round(FELLES_M / topp.step);
  const tett = Math.round(omland.step / topp.step);
  const { i0, j0 } = hull(omland, topp);
  const o = omland.h.slice();
  const h = topp.h.slice();
  const side = (n - 1) / tett;
  // North, south, west and east edge: point k of the patch, and the matching point s of the surroundings.
  const kanter = [
    [(k: number) => k, (s: number) => i0 * omland.n + j0 + s],
    [(k: number) => (n - 1) * n + k, (s: number) => (i0 + side) * omland.n + j0 + s],
    [(k: number) => k * n, (s: number) => (i0 + s) * omland.n + j0],
    [(k: number) => k * n + n - 1, (s: number) => (i0 + s) * omland.n + j0 + side],
  ] as const;
  for (const [pos, felles] of kanter) {
    for (let k = 0; k < n - 1; k += hver) {
      const a = h[pos(k)]!;
      const b = h[pos(k + hver)]!;
      for (let s = 1; s < hver; s++) h[pos(k + s)] = Math.round(a + ((b - a) * s) / hver);
    }
    for (let k = 0; k < n; k += tett) o[felles(k / tett)] = h[pos(k)]!;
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
      let d = 0;
      while (d < 8 && Math.abs(h[k + naboer[d]!]! - h[k]!) <= 1) d++;
      if (d === 8) flat[k] = 1;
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

  // Errors bottom-up, one triangle size at a time over the whole lattice, so both sides of a shared edge agree.
  // A vertex is the middle of a long side: of a cell edge (`kant`) or of a cell diagonal (`diagonal`).
  const sett = (i: number, j: number, di: number, dj: number, barn: number) => {
    const m = i * n + j;
    const d = di * n + dj;
    let e = Math.max(feil[m]!, barn);
    const raa = Math.abs(h[m]! - (h[m - d]! + h[m + d]!) / 2);
    // The weight only ever lowers an error, and errors under the tolerance don't matter.
    if (raa > e && raa > toleranse) e = Math.max(e, raa / vekt(m));
    feil[m] = e;
  };
  const les = (i: number, j: number) => (i < 0 || j < 0 || i >= n || j >= n ? 0 : feil[i * n + j]!);
  for (let s = 2; s <= FLIS; s *= 2) {
    const halv = s / 2;
    const kvart = s / 4;
    // Cell edges: the children are the middles of the four half-size cells around the point.
    const kant = (i: number, j: number, di: number, dj: number) =>
      sett(i, j, di, dj, s < 4 ? 0 : Math.max(
        les(i - kvart, j - kvart), les(i - kvart, j + kvart), les(i + kvart, j - kvart), les(i + kvart, j + kvart),
      ));
    for (let i = 0; i < n; i += s) for (let j = halv; j < n; j += s) kant(i, j, 0, halv);
    for (let i = halv; i < n; i += s) for (let j = 0; j < n; j += s) kant(i, j, halv, 0);
    // Cell diagonals, which alternate like a chessboard (all the same way on the tiles themselves).
    for (let i = halv; i < n; i += s) {
      for (let j = halv; j < n; j += s) {
        const vei = s === FLIS || (Math.floor(i / s) + Math.floor(j / s)) % 2 === 0 ? halv : -halv;
        sett(i, j, halv, vei, Math.max(les(i - halv, j), les(i + halv, j), les(i, j - halv), les(i, j + halv)));
      }
    }
  }

  type Besok = (ai: number, aj: number, bi: number, bj: number, ci: number, cj: number, dybde: number) => void;
  const maksDybde = 2 * Math.log2(FLIS) - 1;
  const rotter = (besok: Besok) => {
    for (let i = 0; i < n - 1; i += FLIS) {
      for (let j = 0; j < n - 1; j += FLIS) {
        besok(i, j, i + FLIS, j + FLIS, i, j + FLIS, 0);
        besok(i + FLIS, j + FLIS, i, j, i + FLIS, j, 0);
      }
    }
  };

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

/** Water on the fine lattice, from the water found on the coarse one. */
function finereVann(grov: Gitter, vann: Uint8Array, fin: Gitter): Uint8Array {
  const { n, h } = fin;
  const ut = new Uint8Array(n * n);
  for (let i = 0; i < n; i++) {
    const i0 = i >> 1;
    const i1 = (i + 1) >> 1;
    for (let j = 0; j < n; j++) {
      const k0 = i0 * grov.n + (j >> 1);
      const k1 = i1 * grov.n + ((j + 1) >> 1);
      if (vann[k0] && vann[k1] && Math.abs(h[i * n + j]! - grov.h[k0]!) <= 2) ut[i * n + j] = 1;
    }
  }
  return ut;
}

const RUTE_M = 24;

/** Distance to the route in metres, from a coarse grid. Infinity beyond `maks`. Off by 25 m at the very most. */
function ruteavstand(rute: readonly { x: number; y: number }[], maks: number) {
  const xs = rute.map((p) => p.x);
  const ys = rute.map((p) => p.y);
  const west = Math.min(...xs) - maks;
  const sor = Math.min(...ys) - maks;
  const bredde = Math.ceil((Math.max(...xs) + maks - west) / RUTE_M) + 1;
  const hoyde = Math.ceil((Math.max(...ys) + maks - sor) / RUTE_M) + 1;
  const d2 = new Float32Array(bredde * hoyde).fill(Infinity);
  const r = Math.ceil(maks / RUTE_M);
  for (let p = 0; p < rute.length; p += 2) {
    const { x, y } = rute[p]!;
    const cj = Math.round((x - west) / RUTE_M);
    const ci = Math.round((y - sor) / RUTE_M);
    for (let i = Math.max(0, ci - r); i <= Math.min(hoyde - 1, ci + r); i++) {
      const dy = sor + i * RUTE_M - y;
      for (let j = Math.max(0, cj - r); j <= Math.min(bredde - 1, cj + r); j++) {
        const dx = west + j * RUTE_M - x;
        const d = dx * dx + dy * dy;
        if (d < d2[i * bredde + j]!) d2[i * bredde + j] = d;
      }
    }
  }
  return (x: number, y: number) => {
    const j = Math.round((x - west) / RUTE_M);
    const i = Math.round((y - sor) / RUTE_M);
    if (i < 0 || j < 0 || i >= hoyde || j >= bredde) return Infinity;
    return Math.sqrt(d2[i * bredde + j]!);
  };
}

type Avstand = ReturnType<typeof ruteavstand>;

/** Lattice points that must be vertices because they are near the route. */
function naerRuta(g: Gitter, avstand: Avstand, ringer: readonly [number, number, number]): number[] {
  const ut: number[] = [];
  for (let i = 0; i < g.n; i++) {
    for (let j = 0; j < g.n; j++) {
      const d = avstand(g.west + j * g.step, g.north - i * g.step);
      const hver = d <= ringer[0] ? 1 : d <= ringer[1] ? 2 : d <= ringer[2] ? 4 : 0;
      if (hver && i % hver === 0 && j % hver === 0) ut.push(i * g.n + j);
    }
  }
  return ut;
}

const RETNINGER = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
const AO_AVSTAND = [18, 45, 110, 270];
const AO_M = 56;

/** Sky view from the horizon angle in eight directions. 255 = fully open. */
function okklusjon(hoyde: Hoydefunksjon, x: number, y: number): number {
  const z = hoyde(x, y);
  let sum = 0;
  for (const [dx, dy] of RETNINGER) {
    let bratt = 0;
    for (const r of AO_AVSTAND) bratt = Math.max(bratt, (hoyde(x + dx! * r, y + dy! * r) - z - 1) / r);
    sum += bratt / Math.sqrt(1 + bratt * bratt);
  }
  return 255 * Math.max(0, Math.min(1, 1 - (sum / 8) * 1.25));
}

/** Occlusion worked out on a coarse grid as it is asked for, and interpolated: it is only a hint. */
function lagAo(hoyde: Hoydefunksjon, g: Gitter) {
  const n = Math.ceil(((g.n - 1) * g.step) / AO_M) + 2;
  const celler = new Float32Array(n * n).fill(-1);
  const ved = (i: number, j: number) => {
    const k = i * n + j;
    if (celler[k]! < 0) celler[k] = okklusjon(hoyde, g.west + j * AO_M, g.north - i * AO_M);
    return celler[k]!;
  };
  return (x: number, y: number) => {
    const u = (x - g.west) / AO_M;
    const v = (g.north - y) / AO_M;
    const j = Math.floor(u);
    const i = Math.floor(v);
    const fj = u - j;
    const fi = v - i;
    return Math.round(
      (ved(i, j) * (1 - fj) + ved(i, j + 1) * fj) * (1 - fi) + (ved(i + 1, j) * (1 - fj) + ved(i + 1, j + 1) * fj) * fi,
    );
  };
}

/** Packs lattice triangles into the arrays of the contract, with a vertical skirt along `kant`. */
function pakk(
  navn: TerrengNett['navn'],
  g: Gitter,
  trekanter: readonly number[],
  kant: (a: number, b: number) => boolean,
  vannKart: Uint8Array,
  ao: (x: number, y: number) => number,
): { nett: TerrengNett; plass: Int32Array } {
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
  const skygge = new Uint8Array(antall);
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
    skygge[v] = ao(x, y);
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
      skygge[v] = skygge[fra]!;
      vann[v] = vann[fra]!;
      v++;
    }
    indekser.push(forste, forste + 2, forste + 1, forste + 1, forste + 2, forste + 3);
  }

  return { nett: { navn, posisjoner, indekser: Uint32Array.from(indekser), helning, ao: skygge, vann }, plass };
}

export function byggNett(
  grov: Gitter,
  fin: Gitter,
  toppRaa: Gitter,
  rute: readonly { x: number; y: number }[],
  hoyde: Hoydefunksjon,
  kvalitet: Kvalitet,
): TerrengNett[] {
  const [omland, topp] = sy(fin, toppRaa);
  const hver = Math.round(FELLES_M / topp.step);
  const felles = Math.round(FELLES_M / omland.step);
  const { i0, i1, j0, j1 } = hull(omland, topp);
  const ringer = NAER[kvalitet];
  const avstand = ruteavstand(rute, ringer[2]);
  const ao = lagAo(hoyde, omland);

  // The surroundings: near the route outside the hole, the hole edge, and the spokes of the scenery ring.
  const omlandTving = naerRuta(omland, avstand, ringer).filter((k) => {
    const i = Math.floor(k / omland.n);
    const j = k - i * omland.n;
    return !(i > i0 && i < i1 && j > j0 && j < j1);
  });
  for (let s = 0; s <= j1 - j0; s += felles) {
    omlandTving.push(i0 * omland.n + j0 + s, i1 * omland.n + j0 + s, (i0 + s) * omland.n + j0, (i0 + s) * omland.n + j1);
  }
  const sist = omland.n - 1;
  for (let s = 0; s <= sist; s += EKE) {
    omlandTving.push(s, sist * omland.n + s, s * omland.n, s * omland.n + sist);
  }

  const toppTving = naerRuta(topp, avstand, ringer);
  for (let k = 0; k < topp.n; k += hver) {
    toppTving.push(k, (topp.n - 1) * topp.n + k, k * topp.n, k * topp.n + topp.n - 1);
  }
  // Decimation must never shave off the summit.
  let hoyest = 0;
  for (let k = 1; k < topp.h.length; k++) if (topp.h[k]! > topp.h[hoyest]!) hoyest = k;
  toppTving.push(hoyest);

  // Less detail far from the summit, and on the parts of the patch the route doesn't come near.
  const omlandVekt = (k: number) => {
    const i = Math.floor(k / omland.n);
    const x = omland.west + (k - i * omland.n) * omland.step;
    const y = omland.north - i * omland.step;
    return 1 + Math.max(0, Math.hypot(x, y) - 1200) / 1600;
  };
  const toppVekt = (k: number) => {
    const i = Math.floor(k / topp.n);
    const d = avstand(topp.west + (k - i * topp.n) * topp.step, topp.north - i * topp.step);
    return 1 + Math.min(1.2, Math.max(0, d - ringer[1]) / 300);
  };

  const alle = forenkle(omland, FEIL[kvalitet].omland, omlandVekt, omlandTving);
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

  const vann = finereVann(grov, finnVann(grov, 30), omland);
  const ute = pakk('omland', omland, utenfor, hullkant, vann, ao);
  const ytterst: number[] = [];
  ute.plass.forEach((v, k) => {
    const i = Math.floor(k / omland.n);
    const j = k - i * omland.n;
    if (v >= 0 && (i === 0 || j === 0 || i === sist || j === sist)) ytterst.push(v);
  });
  const halv = (sist * omland.step) / 2;
  const [mx, , mz] = tilScene(omland.west + halv, omland.north - halv, 0);

  return [
    leggTilKulisse(ute.nett, ytterst, [mx, mz]),
    pakk('topp', topp, forenkle(topp, FEIL[kvalitet].topp, toppVekt, toppTving), toppkant, finnVann(topp, 200), ao).nett,
  ];
}
