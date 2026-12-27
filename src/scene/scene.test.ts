import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { SEKSJONER, tilScene, type Terreng, type Tilstand } from '../contracts';
import { dekod, pakkUt } from '../terrain/pakke';
import { SKYLINE } from '../terrain/skyline';
import { lagTerreng } from '../terrain/terreng';
import { lesSyn, uvaerStyrke } from './felles';
import {
  fallKamera, folgKamera, friHoyde, lagBane, projiser, ser, startKamera, toppKamera, vidKamera,
  type Kamera, type Landskap, type Sete, type Vek,
} from './kamera';
import { lagRute, netthoyder } from './rute';
import { flanker } from './silhuett';

/** Phone, desktop/reference and the strip left above an open keyboard. */
const ASPEKTER = [390 / 700, 760 / 470, 375 / 90];

let terreng: Terreng;
let landskap: Landskap;
let bane: Sete[];

beforeAll(async () => {
  const fil = readFileSync(new URL('../../public/terrain/hoyder.bin', import.meta.url));
  terreng = lagTerreng(dekod(await pakkUt(new Uint8Array(fil))));
  const rute = lagRute(terreng, terreng.nett('lav'));
  landskap = { bakke: (x, z) => terreng.hoyde(x, -z), rute: rute.ved, topp: rute.ved(300) };
  bane = lagBane(landskap);
});

const kamPos = (k: Kamera): Vek => [k.x, k.y, k.z];
const iBildet = (k: Kamera, p: Vek, a: number, grense = 1) => {
  const q = projiser(k, p, a);
  return q !== null && Math.abs(q[0]) <= grense && Math.abs(q[1]) <= grense;
};
const klatrer = (i: number): Vek => {
  const p = landskap.rute(i);
  return [p[0], p[1] + 12, p[2]];
};

describe('start camera', () => {
  it('matches the reference image: summit right of centre, shoulder left of it (not mirrored)', () => {
    const k = startKamera(760 / 470);
    const bilde = (p: Vek) => {
      const q = projiser(k, p, 760 / 470)!;
      return [(q[0] + 1) / 2, (1 - q[1]) / 2] as const;
    };
    const [tx, ty] = bilde(tilScene(0, 0, 1849));
    expect(tx).toBeCloseTo(0.527, 2);
    expect(ty).toBeCloseTo(0.25, 1);
    // The route crosses the shoulder, left of the summit and below it.
    const [sx, sy] = bilde(landskap.rute(243));
    expect(sx).toBeLessThan(tx - 0.05);
    expect(sy).toBeGreaterThan(ty);
  });

  it('keeps shoulder and summit on a portrait phone', () => {
    const a = 390 / 844;
    const k = startKamera(a);
    expect(iBildet(k, landskap.rute(243), a, 0.95)).toBe(true);
    expect(iBildet(k, landskap.topp, a, 0.95)).toBe(true);
  });
});

describe('follow camera along the whole route', () => {
  it('is never inside rock and always sees the climber, in every shape of free area', () => {
    const feil: string[] = [];
    for (let i = 0; i <= 300; i++) {
      for (const a of ASPEKTER) {
        const k = folgKamera(landskap, bane, i, a);
        if (!friHoyde(landskap, kamPos(k), 40)) feil.push(`${i}: rock`);
        if (!ser(landskap, kamPos(k), klatrer(i))) feil.push(`${i}: climber hidden`);
        if (!iBildet(k, klatrer(i), a, 0.85)) feil.push(`${i} ${a.toFixed(2)}: climber out of frame`);
      }
    }
    expect(feil).toEqual([]);
  });

  it('keeps the way ahead in frame', () => {
    const feil: string[] = [];
    for (let i = 0; i <= 275; i++) {
      for (const a of ASPEKTER) {
        if (!iBildet(folgKamera(landskap, bane, i, a), klatrer(i + 25), a)) feil.push(`${i} ${a.toFixed(2)}`);
      }
    }
    expect(feil).toEqual([]);
  });

  it('has the summit in frame whenever possible', () => {
    for (const a of ASPEKTER) {
      let med = 0;
      for (let i = 0; i <= 300; i++) {
        const k = folgKamera(landskap, bane, i, a);
        if (iBildet(k, landskap.topp, a) && ser(landskap, kamPos(k), landskap.topp)) med++;
      }
      expect(med / 301, `aspect ${a.toFixed(2)}`).toBeGreaterThan(0.85);
    }
  });

  it('moves without jumps', () => {
    let forrige = kamPos(folgKamera(landskap, bane, 0, 1));
    for (let i = 1; i <= 300; i++) {
      const k = kamPos(folgKamera(landskap, bane, i, 1));
      expect(Math.hypot(k[0] - forrige[0], k[1] - forrige[1], k[2] - forrige[2]), `at ${i}`).toBeLessThan(90);
      forrige = k;
    }
  });
});

describe('other shots', () => {
  it('wide shots from the ledges and after a fall stay out of the rock and show the climber', () => {
    for (const [a, naer] of ASPEKTER.flatMap((x) => [[x, 1], [x, 0.52]] as const)) {
      for (const s of SEKSJONER.slice(0, 5)) {
        const k = vidKamera(landskap, bane, s.tilI, a, naer);
        expect(friHoyde(landskap, kamPos(k), 40)).toBe(true);
        expect(iBildet(k, klatrer(s.tilI), a, 0.85), `ledge ${s.id}`).toBe(true);
      }
      for (const s of SEKSJONER.slice(1)) {
        const til = SEKSJONER[s.id - 1]!.fraI;
        const k = fallKamera(landskap, bane, s.tilI - 5, til, a, naer);
        expect(friHoyde(landskap, kamPos(k), 40)).toBe(true);
        expect(iBildet(k, klatrer(til), a, 0.85), `fall from ${s.id}`).toBe(true);
      }
    }
  });

  it('circles the summit above the terrain', () => {
    for (let v = 0; v < 2 * Math.PI; v += 0.1) {
      const k = toppKamera(landskap, bane, v);
      expect(friHoyde(landskap, kamPos(k), 40)).toBe(true);
      expect(iBildet(k, landskap.topp, 390 / 700)).toBe(true);
    }
  });
});

describe('route line', () => {
  it('lies on top of the drawn mesh', () => {
    const rute = lagRute(terreng, terreng.nett('lav'));
    const mesh = netthoyder(terreng.nett('lav'), rute.punkter.map((p) => [p[0], p[2]]));
    rute.punkter.forEach((p, i) => expect(p[1]).toBeGreaterThanOrEqual(mesh[i]!));
  });
});

describe('2D flanks', () => {
  it('continue both sides of the skyline without a break and without the summit', () => {
    const { fjell, bredde, hoyde } = SKYLINE;
    const sider = flanker(fjell, bredde, hoyde);
    expect(sider).toHaveLength(2);
    for (const side of sider) {
      const y = [...side.matchAll(/[ML]-?[\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1]));
      expect(Math.min(...y)).toBeGreaterThan(hoyde * 0.45);
      expect(y.every(Number.isFinite)).toBe(true);
    }
  });
});

describe('what the views read from the state', () => {
  const t = (mer: Partial<Tilstand>) =>
    ({ seksjon: 3, moh: 1223, uvaerMin: 240, minutter: 0, fase: 'velgGrep', ...mer }) as Tilstand;

  it('places the climber by altitude within the section', () => {
    expect(lesSyn(null).indeks).toBe(0);
    expect(lesSyn(t({})).indeks).toBe(181);
    expect(lesSyn(t({ moh: 1488, fase: 'hylle' }))).toMatchObject({ indeks: 243, paHylle: true });
  });

  it('puts a fall on the ledge below the last one and the summit at the end', () => {
    const resultat = (utfall: string) => ({ utfall }) as Tilstand['resultat'];
    expect(lesSyn(t({ fase: 'ferdig', resultat: resultat('falt') })).indeks).toBe(SEKSJONER[2]!.fraI);
    expect(lesSyn(t({ fase: 'ferdig', resultat: resultat('topp') })).indeks).toBe(300);
  });

  it('shows the storm well before it arrives', () => {
    expect(uvaerStyrke(230)).toBe(0);
    expect(uvaerStyrke(90)).toBeGreaterThan(0.4);
    expect(uvaerStyrke(30)).toBeGreaterThan(uvaerStyrke(60));
    expect(uvaerStyrke(0)).toBe(1);
    expect(uvaerStyrke(-20)).toBe(1);
  });
});
