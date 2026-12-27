// A cone with a shoulder. Same axes and orientation as the real terrain, so a mirrored scene shows up early.
import { SEKSJONER, ruteIndeks, tilScene, type RutePunkt, type Terreng, type TerrengNett } from '../contracts';

const START = { x: -1020, y: 2045 }; // the real route also starts north-west of the summit
const LENGDE = Math.hypot(START.x, START.y);

function rutehoyde(i: number): number {
  const s = SEKSJONER.find((sek) => i <= sek.tilI) ?? SEKSJONER[SEKSJONER.length - 1]!;
  return s.fraMoh + ((s.tilMoh - s.fraMoh) * (i - s.fraI)) / (s.tilI - s.fraI);
}

/** Height as a function of distance from the summit, so the straight route lies on the surface. */
function kjegle(r: number): number {
  if (r >= LENGDE) return Math.max(100, rutehoyde(0) - (r - LENGDE) * 0.4);
  return rutehoyde((1 - r / LENGDE) * 300);
}

/** The shoulder is east of the summit: on the LEFT seen from the north. */
const skulder = (x: number, y: number) => 220 * Math.exp(-((x - 450) ** 2 + (y - 350) ** 2) / (2 * 170 ** 2));
const hoyde = (x: number, y: number) => kjegle(Math.hypot(x, y)) + skulder(x, y);

export function lagMockTerreng(): Terreng {
  const punkter: RutePunkt[] = Array.from({ length: 301 }, (_, i) => {
    const t = i / 300;
    const stigning = (rutehoyde(Math.min(300, i + 1)) - rutehoyde(Math.max(0, i - 1))) / ((2 * LENGDE) / 300);
    return {
      x: START.x * (1 - t),
      y: START.y * (1 - t),
      moh: rutehoyde(i),
      distanse: LENGDE * t,
      helning: (Math.atan(stigning) * 180) / Math.PI,
    };
  });

  let nett: TerrengNett[] | undefined;
  function bygg(): TerrengNett[] {
    const n = 64;
    const steg = 5000 / (n - 1);
    const posisjoner = new Float32Array(n * n * 3);
    const helning = new Uint8Array(n * n);
    const ao = new Uint8Array(n * n);
    const indekser = new Uint32Array((n - 1) * (n - 1) * 6);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = -2500 + i * steg;
        const y = -2500 + j * steg;
        const v = j * n + i;
        posisjoner.set(tilScene(x, y, hoyde(x, y)), v * 3);
        const dx = (hoyde(x + 10, y) - hoyde(x - 10, y)) / 20;
        const dy = (hoyde(x, y + 10) - hoyde(x, y - 10)) / 20;
        helning[v] = Math.round((Math.atan(Math.hypot(dx, dy)) * 180) / Math.PI);
        ao[v] = 255 - helning[v]!;
      }
    }
    let k = 0;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i;
        indekser.set([a, a + 1, a + n + 1, a, a + n + 1, a + n], k);
        k += 6;
      }
    }
    return [{ navn: 'omland', posisjoner, indekser, helning, ao }];
  }

  return {
    seksjoner: SEKSJONER,
    punkter,
    posisjon(seksjon, andel) {
      const f = ruteIndeks(seksjon, andel);
      const i = Math.min(299, Math.floor(f));
      const a = punkter[i]!;
      const b = punkter[i + 1]!;
      const mix = (k: keyof RutePunkt) => a[k] + (b[k] - a[k]) * (f - i);
      return { x: mix('x'), y: mix('y'), moh: mix('moh'), distanse: mix('distanse'), helning: mix('helning') };
    },
    hoyde,
    nett: () => (nett ??= bygg()),
  };
}
