import { readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SEKSJONER, TOPP_MOH, ruteIndeks, type Kvalitet, type Terreng, type TerrengNett } from '../contracts';
import { samle } from './gitter';
import { dekod, kod, pakkUt, type Gitter } from './pakke';
import rute from './rute.json';
import { SKYLINE } from './skyline';
import { lagTerreng } from './terreng';

const fil = new URL('../../public/terrain/hoyder.bin', import.meta.url);
let gitre: Gitter[];
let terreng: Terreng;

beforeAll(async () => {
  gitre = dekod(await pakkUt(new Uint8Array(readFileSync(fil))));
  terreng = lagTerreng(gitre);
});

describe('payload', () => {
  it('is at most 350 kB, and the skyline at most 15 kB', () => {
    expect(statSync(fil).size).toBeLessThanOrEqual(350_000);
    expect(statSync(new URL('./skyline.ts', import.meta.url)).size).toBeLessThanOrEqual(15_000);
  });

  it('survives a round trip, with or without the server unpacking it', async () => {
    const raa = new Uint8Array(gunzipSync(readFileSync(fil)));
    expect(dekod(await pakkUt(raa))).toEqual(gitre);
    expect(Buffer.from(kod(gitre)).equals(Buffer.from(raa))).toBe(true);
  });

  it('loads through lastTerreng', async () => {
    const hent = vi.fn(async (adresse: string) => {
      expect(adresse).toMatch(/terrain\/hoyder\.bin$/);
      return new Response(new Uint8Array(readFileSync(fil)));
    });
    vi.stubGlobal('fetch', hent);
    const { lastTerreng } = await import('./index');
    const t = await lastTerreng();
    expect(await lastTerreng()).toBe(t);
    expect(hent).toHaveBeenCalledTimes(1);
    expect(t.hoyde(0, 0)).toBe(terreng.hoyde(0, 0));
    vi.unstubAllGlobals();
  });
});

describe('summit', () => {
  it('is the highest point of the model, and the game shows 1852', () => {
    const [omland, topp] = gitre as [Gitter, Gitter];
    const hoyest = Math.max(...topp.h);
    const k = topp.h.indexOf(hoyest);
    expect(Math.hypot(topp.west + (k % topp.n) * topp.step, topp.north - Math.floor(k / topp.n) * topp.step)).toBeLessThan(15);
    expect(hoyest / 10).toBeGreaterThan(1845);
    expect(Math.max(...omland.h)).toBeLessThanOrEqual(hoyest);
    expect(TOPP_MOH).toBe(1852);
    expect(SEKSJONER.at(-1)!.tilMoh).toBe(1852);
    const slutt = terreng.posisjon(5, 1);
    expect([slutt.x, slutt.y]).toEqual([0, 0]);
    expect(slutt.moh).toBeGreaterThan(1848);
  });

  it('is never shaved off by decimation', () => {
    const hoyest = Math.max(...gitre[1]!.h) / 10;
    for (const kvalitet of ['lav', 'hoy'] as const) {
      const [, topp] = terreng.nett(kvalitet);
      let maks = 0;
      for (let v = 1; v < topp!.posisjoner.length; v += 3) maks = Math.max(maks, topp!.posisjoner[v]!);
      expect(maks).toBeCloseTo(hoyest, 1);
    }
  });
});

describe('route', () => {
  it('rises steadily', () => {
    const p = terreng.punkter;
    expect(p).toHaveLength(301);
    for (let i = 1; i < p.length; i++) {
      expect(p[i]!.moh).toBeGreaterThanOrEqual(p[i - 1]!.moh);
      expect(p[i]!.distanse - p[i - 1]!.distanse).toBeGreaterThan(8);
      expect(p[i]!.distanse - p[i - 1]!.distanse).toBeLessThan(10);
    }
  });

  it('has the section boundaries of rute.json', () => {
    expect(terreng.seksjoner).toEqual(
      rute.seksjoner.map((s) => ({
        id: s.id,
        navn: s.navn,
        fraI: s.fra_i,
        tilI: s.til_i,
        fraMoh: s.fra_moh,
        tilMoh: s.til_moh,
      })),
    );
  });

  it('interpolates by distance within a section', () => {
    for (const s of SEKSJONER) {
      expect(terreng.posisjon(s.id, 0)).toEqual(terreng.punkter[s.fraI]);
      expect(terreng.posisjon(s.id, 1)).toEqual(terreng.punkter[s.tilI]);
      expect(Math.abs(terreng.posisjon(s.id, 0).moh - s.fraMoh)).toBeLessThan(1);
      const f = ruteIndeks(s.id, 0.33);
      const a = terreng.punkter[Math.floor(f)]!;
      const b = terreng.punkter[Math.floor(f) + 1]!;
      expect(terreng.posisjon(s.id, 0.33).x).toBeCloseTo(a.x + (b.x - a.x) * (f % 1), 6);
    }
    expect(terreng.posisjon(2, -1)).toEqual(terreng.posisjon(2, 0));
  });
});

describe('north is north', () => {
  it('has the neighbouring peak south-west of the summit', () => {
    // Romsdalshornet, from inputs/terrain/topper.json. A flipped or mirrored grid puts it somewhere else.
    expect(terreng.hoyde(-2970, -1505)).toBeGreaterThan(1520);
    for (const [x, y] of [[2970, -1505], [-2970, 1505], [2970, 1505]]) expect(terreng.hoyde(x!, y!)).toBeLessThan(1400);
  });

  it('draws the skyline of preview_nord.png: shoulder left, broken ridge right', () => {
    const punkter = [...SKYLINE.fjell.matchAll(/L(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const kam = (x: number) => {
      const i = punkter.findIndex((p) => p[0]! >= x);
      const [ax, ay] = punkter[i - 1]!;
      const [bx, by] = punkter[i]!;
      return (ay! + ((by! - ay!) * (x - ax!)) / (bx! - ax! || 1)) / SKYLINE.hoyde;
    };
    const topp = punkter.reduce((a, b) => (b[1]! < a[1]! ? b : a));
    // Fractions measured on the reference image.
    expect(topp[0]! / SKYLINE.bredde).toBeCloseTo(0.527, 1);
    expect(topp[1]! / SKYLINE.hoyde).toBeCloseTo(0.25, 1);
    expect(Math.abs(kam(0.415 * SKYLINE.bredde) - 0.39)).toBeLessThan(0.03); // shoulder
    expect(Math.abs(kam(0.62 * SKYLINE.bredde) - 0.3)).toBeLessThan(0.03); // right ridge
    expect(kam(0.433 * SKYLINE.bredde)).toBeGreaterThan(kam(0.62 * SKYLINE.bredde));
  });

  it('projects the route: up to the summit via the shoulder, all of it inside the frame', () => {
    expect(SKYLINE.rute).toHaveLength(301);
    for (const [x, y] of SKYLINE.rute) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(SKYLINE.bredde);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(SKYLINE.hoyde);
    }
    const [toppX, toppY] = SKYLINE.rute[300]!;
    expect(toppX / SKYLINE.bredde).toBeCloseTo(0.527, 1);
    expect(SKYLINE.rute[SEKSJONER[3]!.tilI]![0]).toBeLessThan(toppX);
    expect(toppY).toBe(Math.min(...SKYLINE.rute.map((p) => p[1])));
  });
});

/** Surface triangles (the skirt is vertical) and how often each edge is used. */
function flate(m: TerrengNett) {
  const p = m.posisjoner;
  const trekanter: number[][] = [];
  const kanter = new Map<string, { a: number; b: number; antall: number }>();
  let nedover = 0;
  for (let t = 0; t < m.indekser.length; t += 3) {
    const [a, b, c] = [m.indekser[t]!, m.indekser[t + 1]!, m.indekser[t + 2]!];
    const ny =
      (p[b * 3 + 2]! - p[a * 3 + 2]!) * (p[c * 3]! - p[a * 3]!) -
      (p[b * 3]! - p[a * 3]!) * (p[c * 3 + 2]! - p[a * 3 + 2]!);
    if (Math.abs(ny) < 1e-2) continue;
    if (ny < 0) nedover++;
    trekanter.push([a, b, c]);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const nokkel = u! < v! ? `${u} ${v}` : `${v} ${u}`;
      const kant = kanter.get(nokkel) ?? { a: u!, b: v!, antall: 0 };
      kant.antall++;
      kanter.set(nokkel, kant);
    }
  }
  return { trekanter, nedover, kanter: [...kanter.values()] };
}

/** How many times wider than the data the scenery ring is (the last row in kulisse.ts). */
const RING = 2.45;

/** Horizontal distance to the nearest of the 301 route points. */
const tilRuta = (x: number, y: number) => Math.min(...terreng.punkter.map((p) => Math.hypot(p.x - x, p.y - y)));

/** Surface height per vertex position in local metres, both meshes. */
function hjorner(kvalitet: Kvalitet) {
  const ut = new Map<string, number[]>();
  for (const m of terreng.nett(kvalitet)) {
    const p = m.posisjoner;
    for (let v = 0; v < p.length; v += 3) {
      const nokkel = `${p[v]!.toFixed(1)} ${(-p[v + 2]!).toFixed(1)}`;
      const liste = ut.get(nokkel);
      if (liste) liste.push(p[v + 1]!);
      else ut.set(nokkel, [p[v + 1]!]);
    }
  }
  return ut;
}
const harHjorne = (h: Map<string, number[]>, x: number, y: number, moh: number) =>
  h.get(`${x.toFixed(1)} ${y.toFixed(1)}`)?.some((z) => Math.abs(z - moh) < 0.11) ?? false;

describe('detail where the camera is', () => {
  it('uses every height there is within 150 m of the route, on the phone too', () => {
    const [grov, topp] = gitre as [Gitter, Gitter, Gitter];
    const nett = hjorner('lav');
    const side = (topp.n - 1) * topp.step;
    const [ost, sor] = [topp.west + side, topp.north - side];
    let antall = 0;
    let mangler = 0;
    const sjekk = (x: number, y: number) => {
      // Squared distances: this runs for some hundred thousand points.
      if (!terreng.punkter.some((p) => (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y) <= 150 * 150)) return;
      antall++;
      if (!harHjorne(nett, x, y, terreng.hoyde(x, y))) mangler++;
    };
    // The summit patch, 5 m. Its outer edge is straight between the shared points, so it is left out.
    for (let i = 1; i < topp.n - 1; i++) {
      for (let j = 1; j < topp.n - 1; j++) sjekk(topp.west + j * 5, topp.north - i * 5);
    }
    // Outside it, 10 m: the finest model there is for that ground.
    for (let i = 0; i < 2 * grov.n - 1; i++) {
      const y = grov.north - i * 10;
      if (y < -200 || y > 2300) continue;
      for (let j = 0; j < 2 * grov.n - 1; j++) {
        const x = grov.west + j * 10;
        if (x < -1300 || x > 500 || (x >= topp.west && x <= ost && y <= topp.north && y >= sor)) continue;
        sjekk(x, y);
      }
    }
    expect(mangler).toBe(0);
    expect(antall).toBeGreaterThan(10_000);
  });
});

describe('scenery ring', () => {
  const halv = 3200;
  const midte = () => {
    const g = gitre[0]!;
    return [g.west + halv, g.north - halv] as const;
  };

  it('has the same outer bounds in both qualities, out beyond the data', () => {
    const grenser = (k: Kvalitet) => {
      const p = terreng.nett(k)[0]!.posisjoner;
      const xs = [];
      const zs = [];
      for (let v = 0; v < p.length; v += 3) {
        xs.push(p[v]!);
        zs.push(p[v + 2]!);
      }
      return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)].map(Math.round);
    };
    expect(grenser('hoy')).toEqual(grenser('lav'));
    expect(grenser('lav')[1]! - grenser('lav')[0]!).toBeCloseTo(2 * halv * RING, 0);
  });

  it('never rises above the data edge close to it, and stays low seen from the start camera', () => {
    const [mx, my] = midte();
    const p = terreng.nett('lav')[0]!.posisjoner;
    // Elevation from the camera of preview_nord.png to the summit.
    const kamera = [-485, 2820, 1000] as const;
    const toppen = Math.atan2(1849 - kamera[2], Math.hypot(kamera[0], kamera[1]));
    let ute = 0;
    for (let v = 0; v < p.length; v += 3) {
      const [x, moh, y] = [p[v]!, p[v + 1]!, -p[v + 2]!];
      const skala = Math.max(Math.abs(x - mx), Math.abs(y - my)) / halv;
      if (skala <= 1.001) continue;
      ute++;
      // Points on the same spoke at the edge: scale back towards the centre.
      if (skala <= 1.35) expect(moh).toBeLessThanOrEqual(terreng.hoyde(mx + (x - mx) / skala, my + (y - my) / skala) + 1);
      if (y < 0) expect(Math.atan2(moh - kamera[2], Math.hypot(x - kamera[0], y - kamera[1]))).toBeLessThan(toppen / 2);
    }
    expect(ute).toBeGreaterThan(1000);
  });
});

describe('plasser', () => {
  const plasser = () => terreng.plasser!;
  /** Line of sight from `over` metres above the spot to the camera of preview_nord.png. */
  const sesNordfra = (x: number, y: number, moh: number, over: number) => {
    const fra = [x, y, moh + over];
    const til = [-485, 2820, 1000];
    const lengde = Math.hypot(til[0]! - x, til[1]! - y, til[2]! - fra[2]!);
    for (let s = 10; s < lengde; s += 5) {
      const [px, py, pz] = fra.map((v, i) => v + ((til[i]! - v) * s) / lengde);
      if (terreng.hoyde(px!, py!) > pz!) return false;
    }
    return true;
  };
  const bratthet = (x: number, y: number) =>
    (Math.atan(
      Math.hypot(terreng.hoyde(x + 10, y) - terreng.hoyde(x - 10, y), terreng.hoyde(x, y + 10) - terreng.hoyde(x, y - 10)) / 20,
    ) * 180) / Math.PI;

  it('has one ledge for sections 0–4 and one goat spot for sections 1–5', () => {
    expect(plasser().map((p) => `${p.hva} ${p.seksjon}`)).toEqual([
      'hylle 0', 'hylle 1', 'hylle 2', 'hylle 3', 'hylle 4',
      'geit 1', 'geit 2', 'geit 3', 'geit 4', 'geit 5',
    ]);
  });

  it('puts every spot on the drawn surface, not inside rock', () => {
    const nett = hjorner('lav');
    for (const p of plasser()) {
      expect(Math.abs(p.moh - terreng.hoyde(p.x, p.y)), `${p.hva} ${p.seksjon}`).toBeLessThan(0.1);
      expect(harHjorne(nett, p.x, p.y, p.moh), `${p.hva} ${p.seksjon}`).toBe(true);
    }
  });

  it('puts the ledges beside the end of their section, near its height and in sight from the north', () => {
    for (const p of plasser().filter((q) => q.hva === 'hylle')) {
      const slutt = terreng.posisjon(p.seksjon, 1);
      const d = Math.hypot(p.x - slutt.x, p.y - slutt.y);
      expect(d, `ledge ${p.seksjon}`).toBeGreaterThanOrEqual(15);
      expect(d).toBeLessThanOrEqual(46);
      expect(tilRuta(p.x, p.y)).toBeGreaterThan(9);
      expect(Math.abs(p.moh - slutt.moh)).toBeLessThan(17);
      // The ridge is narrow up there: these are the flattest spots, not flat ones.
      expect(bratthet(p.x, p.y)).toBeLessThan(40);
      expect(sesNordfra(p.x, p.y, p.moh, 12), `ledge ${p.seksjon} hidden`).toBe(true);
    }
  });

  it('puts the goat on steep rock 30–120 m from the route, in sight from the north', () => {
    for (const p of plasser().filter((q) => q.hva === 'geit')) {
      expect(tilRuta(p.x, p.y), `goat ${p.seksjon}`).toBeGreaterThan(30);
      expect(tilRuta(p.x, p.y)).toBeLessThan(120);
      const s = SEKSJONER[p.seksjon]!;
      const avstander = terreng.punkter.map((q) => Math.hypot(q.x - p.x, q.y - p.y));
      const naermest = avstander.indexOf(Math.min(...avstander));
      expect(naermest).toBeGreaterThanOrEqual(s.fraI);
      expect(naermest).toBeLessThanOrEqual(s.tilI);
      expect(bratthet(p.x, p.y)).toBeGreaterThan(44);
      expect(sesNordfra(p.x, p.y, p.moh, 4), `goat ${p.seksjon} hidden`).toBe(true);
    }
  });
});

describe('meshes', () => {
  it.each<[Kvalitet, number]>([['lav', 150_000], ['hoy', 300_000]])('%s stays within its triangle budget', (k, maks) => {
    const nett = terreng.nett(k);
    expect(nett.map((m) => m.navn)).toEqual(['omland', 'topp']);
    expect(nett.reduce((sum, m) => sum + m.indekser.length / 3, 0)).toBeLessThanOrEqual(maks);
    expect(terreng.nett(k)).toBe(nett);
    for (const m of nett) {
      const antall = m.posisjoner.length / 3;
      expect([m.helning.length, m.ao.length, m.vann!.length]).toEqual([antall, antall, antall]);
      expect(m.indekser.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(antall);
      expect(m.helning.every((v) => v <= 90)).toBe(true);
    }
  });

  it('builds the phone version quickly', () => {
    const ny = lagTerreng(gitre);
    const start = performance.now();
    ny.nett('lav');
    // About 110–150 ms warm on a laptop; the limit leaves room for slow CI runners.
    expect(performance.now() - start).toBeLessThan(1500);
  });

  it('has no holes, faces up, and meets exactly along the seam', () => {
    const [omland, topp] = terreng.nett('lav').map((m) => ({ m, ...flate(m) }));
    expect(omland!.nedover + topp!.nedover).toBe(0);

    const rand = (f: typeof omland) =>
      f!.kanter.filter((k) => k.antall === 1).map((k) => [k.a, k.b].map((v) => [...f!.m.posisjoner.subarray(v * 3, v * 3 + 3)]));
    for (const f of [omland, topp]) expect(f!.kanter.every((k) => k.antall <= 2)).toBe(true);

    const lengde = (kanter: number[][][]) => kanter.reduce((s, [a, b]) => s + Math.hypot(a![0]! - b![0]!, a![2]! - b![2]!), 0);
    const toppRand = rand(topp);
    const xs = toppRand.flat().map((p) => p[0]!);
    const zs = toppRand.flat().map((p) => p[2]!);
    const boks = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    expect(lengde(toppRand)).toBeCloseTo(4 * 1600, 0);

    // The open edges of the surroundings are the outer square and the hole, nothing else.
    const omlandRand = rand(omland);
    const hull = omlandRand.filter((k) =>
      k.every((p) => p[0]! >= boks[0]! && p[0]! <= boks[1]! && p[2]! >= boks[2]! && p[2]! <= boks[3]!),
    );
    expect(lengde(hull)).toBeCloseTo(4 * 1600, 0);
    // The outer edge is that of the scenery ring, so the data edge is closed all the way round.
    expect(lengde(omlandRand) - lengde(hull)).toBeCloseTo(4 * 6400 * RING, 0);

    // Every point on the patch's edge lies on an edge of the hole, at the same height.
    for (const p of toppRand.flat()) {
      const avvik = hull.map(([a, b]) => {
        const dx = b![0]! - a![0]!;
        const dz = b![2]! - a![2]!;
        const t = Math.max(0, Math.min(1, ((p[0]! - a![0]!) * dx + (p[2]! - a![2]!) * dz) / (dx * dx + dz * dz)));
        return Math.hypot(a![0]! + dx * t - p[0]!, a![2]! + dz * t - p[2]!, a![1]! + (b![1]! - a![1]!) * t - p[1]!);
      });
      expect(Math.min(...avvik)).toBeLessThan(0.11);
    }
  });

  it('keeps the route on the surface', () => {
    const nett = terreng.nett('lav');
    const flater = nett.map((m) => ({ p: m.posisjoner, t: flate(m).trekanter }));
    let verst = 0;
    for (let i = 0; i < terreng.punkter.length; i += 3) {
      const { x, y } = terreng.punkter[i]!;
      let funnet: number | undefined;
      for (const { p, t } of flater) {
        for (const [a, b, c] of t) {
          const [ax, az, bx, bz, cx, cz] = [a!, b!, c!].flatMap((v) => [p[v * 3]!, p[v * 3 + 2]!]);
          const areal = (bx! - ax!) * (cz! - az!) - (bz! - az!) * (cx! - ax!);
          const u = ((bx! - x) * (cz! + y) - (bz! + y) * (cx! - x)) / areal;
          const v = ((cx! - x) * (az! + y) - (cz! + y) * (ax! - x)) / areal;
          if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) {
            funnet = u * p[a! * 3 + 1]! + v * p[b! * 3 + 1]! + (1 - u - v) * p[c! * 3 + 1]!;
            break;
          }
        }
        if (funnet !== undefined) break;
      }
      verst = Math.max(verst, Math.abs(funnet! - terreng.hoyde(x, y)));
    }
    // Full detail along the route; a missing triangle would give NaN.
    expect(verst).toBeLessThan(2);
  });
});

describe('hoyde', () => {
  it('uses the 5 m grid where it exists, interpolates and clamps', () => {
    const [omland, topp] = gitre as [Gitter, Gitter, Gitter];
    const v = (g: Gitter, i: number, j: number) => g.h[i * g.n + j]! / 10;
    const x = topp.west + 100.5 * topp.step;
    const y = topp.north - 200 * topp.step;
    expect(terreng.hoyde(x, y)).toBeCloseTo((v(topp, 200, 100) + v(topp, 200, 101)) / 2, 6);
    expect(terreng.hoyde(-1e6, 1e6)).toBeCloseTo(v(omland, 0, 0), 6);
    expect(terreng.hoyde(1e6, -1e6)).toBeCloseTo(v(omland, omland.n - 1, omland.n - 1), 6);
  });

  it('uses the 10 m window along the lower route, without a step at its border', () => {
    const [omland, , vindu] = gitre as [Gitter, Gitter, Gitter];
    expect(vindu.step).toBe(10);
    const i = 100;
    const j = 60;
    expect(terreng.hoyde(vindu.west + j * 10, vindu.north - i * 10)).toBeCloseTo(vindu.h[i * vindu.n + j]! / 10, 6);
    const grovt = samle(omland, { ...vindu, n: 0, h: new Uint16Array(0) });
    const j0 = Math.round((vindu.west - omland.west) / 10);
    const i0 = Math.round((omland.north - vindu.north) / 10);
    for (let k = 0; k < vindu.n; k++) {
      for (const [r, c] of [[0, k], [vindu.n - 1, k], [k, 0], [k, vindu.n - 1]]) {
        expect(vindu.h[r! * vindu.n + c!]).toBe(grovt.h[(i0 + r!) * grovt.n + j0 + c!]);
      }
    }
  });
});
