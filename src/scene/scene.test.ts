import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { SEKSJONER, fallSeksjon, landingMoh, tilScene, type Terreng, type Tilstand } from '../contracts';
import { dekod, pakkUt } from '../terrain/pakke';
import { SKYLINE } from '../terrain/skyline';
import { lagTerreng } from '../terrain/terreng';
import { hopper, lesSyn, uvaerStyrke } from './felles';
import {
  HYLLE_MARG, fallKamera, folgKamera, friHoyde, klatrerSted, lagBane, medPanel, projiser, ser, startKamera, toppKamera,
  vidKamera,
  type Kamera, type Landskap, type Sete, type Vek,
} from './kamera';
import { lagRute, netthoyder } from './rute';
import { flanker } from './silhuett';
import { skyflate } from './skyhav';
import { skyFront, skyHoyde } from './vaer';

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
        const til = SEKSJONER[fallSeksjon(s.id, 2)]!.fraI;
        const k = fallKamera(landskap, bane, s.tilI - 5, til, a, naer);
        expect(friHoyde(landskap, kamPos(k), 40)).toBe(true);
        expect(iBildet(k, klatrer(til), a, 0.85), `fall from ${s.id}`).toBe(true);
      }
    }
  });

  it('leaves room beside the climber on the ledges', () => {
    for (const a of ASPEKTER) {
      for (const s of SEKSJONER.slice(0, 5)) {
        const x = projiser(vidKamera(landskap, bane, s.tilI, a), klatrer(s.tilI), a)![0];
        expect(Math.abs(x), `ledge ${s.id}`).toBeLessThanOrEqual(HYLLE_MARG + 0.01);
      }
    }
  });

  it('keeps the climber on the top of the mountain all the way round', () => {
    // The strip above the result panel, a phone and a desktop.
    for (const [bredde, hoyde] of [[390, 166], [390, 640], [920, 810]] as const) {
      const a = bredde / hoyde;
      for (let v = 0; v < 2 * Math.PI; v += 0.1) {
        const k = toppKamera(landskap, bane, v);
        expect(friHoyde(landskap, kamPos(k), 40)).toBe(true);
        const sted = klatrerSted(landskap, 300, k, hoyde);
        expect(Math.hypot(sted.x - landskap.topp[0], sted.z - landskap.topp[2])).toBeLessThan(0.01);
        expect(sted.y).toBeCloseTo(landskap.topp[1], 2);
        const fot: Vek = [sted.x, sted.y, sted.z];
        const hode: Vek = [sted.x, sted.y + sted.skala, sted.z];
        expect(ser(landskap, kamPos(k), hode)).toBe(true);
        expect(iBildet(k, fot, a, 0.9) && iBildet(k, hode, a, 0.9), `${bredde}x${hoyde} at ${v.toFixed(1)}`).toBe(true);
      }
    }
  });

  it('moves the climber towards a docked panel, and clear of the corner buttons above one', () => {
    for (let i = 0; i <= 275; i += 5) {
      for (const [a, side] of [[920 / 810, true], [390 / 480, false], [375 / 90, false]] as const) {
        const k = folgKamera(landskap, bane, i, a);
        const ny = medPanel(k, landskap, i, a, side);
        const x = projiser(ny, klatrer(i), a)![0];
        if (side) expect(x, `${i}`).toBeGreaterThan(projiser(k, klatrer(i), a)![0] - 0.001);
        else expect(x, `${i}`).toBeLessThanOrEqual(0.45);
        expect(iBildet(ny, klatrer(i), a, 0.85)).toBe(true);
        if (iBildet(k, klatrer(i + 25), a, 0.94)) expect(iBildet(ny, klatrer(i + 25), a, 0.95)).toBe(true);
      }
    }
  });
});

describe('sea of clouds', () => {
  it('covers its whole disc once, with no holes or needles near the summit', () => {
    const p = skyflate();
    let areal = 0;
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i]!, az = p[i + 2]!, bx = p[i + 3]!, bz = p[i + 5]!, cx = p[i + 6]!, cz = p[i + 8]!;
      const a = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
      areal += a;
      const lengst = Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - bx, cz - bz), Math.hypot(ax - cx, az - cz));
      if (lengst < 800) expect((2 * a) / lengst / lengst).toBeGreaterThan(0.08);
    }
    // A disc of radius ~16 km: overlaps or gaps would show in the area.
    expect(areal / (Math.PI * 16000 ** 2)).toBeGreaterThan(0.85);
    expect(areal / (Math.PI * 16000 ** 2)).toBeLessThan(1.15);
  });
});

describe('storm clouds', () => {
  it('close in steadily from the west', () => {
    for (let u = 0.05; u <= 1; u += 0.05) expect(skyFront(u)).toBeGreaterThan(skyFront(u - 0.05));
    expect(skyHoyde(0, uvaerStyrke(150))).toBeGreaterThan(0.2);
    expect(skyHoyde(Math.PI, uvaerStyrke(60))).toBeLessThan(0);
    expect(skyHoyde(Math.PI, 1)).toBeGreaterThan(1);
  });

  it('are in the picture an hour before they arrive, all along the route', () => {
    const u = uvaerStyrke(60);
    for (const a of ASPEKTER) {
      for (let i = 0; i <= 300; i++) {
        const k = folgKamera(landskap, bane, i, a);
        // The last metres look down on the top, with no sky in the picture: there the grey light has to do.
        if (k.stigning + Math.atan(k.tanV) < 0.15) {
          expect(i).toBeGreaterThan(280);
          continue;
        }
        let synlig = false;
        for (let az = -Math.PI; az < Math.PI && !synlig; az += 0.05) {
          const fraVest = Math.acos(-Math.sin(az));
          for (let y = 0.08; y < skyHoyde(fraVest, u) && !synlig; y += 0.02) {
            const flat = Math.sqrt(1 - y * y);
            synlig = iBildet(k, [k.x + Math.sin(az) * flat * 1e5, k.y + y * 1e5, k.z + Math.cos(az) * flat * 1e5], a);
          }
        }
        expect(synlig, `at ${i}, aspect ${a.toFixed(2)}`).toBe(true);
      }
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

  const ferdig = (seksjon: number, utfall: string, moh: number) =>
    lesSyn(t({ seksjon, fase: 'ferdig', resultat: { utfall, moh } as Tilstand['resultat'] }));

  it('lands a fall where the result says, whatever the rule, and ends at the summit', () => {
    for (const hyller of [1, 2]) {
      for (const s of SEKSJONER.slice(1)) {
        const moh = landingMoh(s.id, hyller);
        const syn = ferdig(s.id, 'falt', moh);
        expect(syn.indeks, `fall from ${s.id}`).toBe(SEKSJONER[fallSeksjon(s.id, hyller)]!.fraI);
        expect(syn.moh).toBe(moh);
      }
    }
    expect(ferdig(5, 'topp', 1852).indeks).toBe(300);
  });

  it('jumps when a run is new, resumed or saved by a Protest, and moves otherwise', () => {
    const klatrer = lesSyn(t({ moh: 1300 }));
    const falt = ferdig(3, 'falt', 622);
    expect(hopper(lesSyn(null), klatrer, false)).toBe(true);
    expect(hopper(falt, klatrer, true)).toBe(true);
    expect(hopper(klatrer, falt, true)).toBe(false);
    expect(hopper(klatrer, lesSyn(t({ moh: 1400 })), true)).toBe(false);
  });

  it('shows the storm well before it arrives', () => {
    expect(uvaerStyrke(230)).toBe(0);
    expect(uvaerStyrke(90)).toBeGreaterThan(0.4);
    expect(uvaerStyrke(30)).toBeGreaterThan(uvaerStyrke(60));
    expect(uvaerStyrke(0)).toBe(1);
    expect(uvaerStyrke(-20)).toBe(1);
  });
});
