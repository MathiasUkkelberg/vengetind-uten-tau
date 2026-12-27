import { SEKSJONER, ruteIndeks, type Kvalitet, type RutePunkt, type Terreng, type TerrengNett } from '../contracts';
import { byggNett } from './nett';
import type { Gitter } from './pakke';
import rute from './rute.json';

const PUNKTER: readonly RutePunkt[] = rute.punkter.map(([x, y, moh, distanse, helning]) => ({
  x: x!,
  y: y!,
  moh: moh!,
  distanse: distanse!,
  helning: helning!,
}));

/** Bilinear height in metres, clamped to the lattice. */
function les(g: Gitter, x: number, y: number): number {
  const maks = g.n - 1;
  const j = Math.min(maks, Math.max(0, (x - g.west) / g.step));
  const i = Math.min(maks, Math.max(0, (g.north - y) / g.step));
  const j0 = Math.min(maks - 1, Math.floor(j));
  const i0 = Math.min(maks - 1, Math.floor(i));
  const fj = j - j0;
  const fi = i - i0;
  const k = i0 * g.n + j0;
  const nord = g.h[k]! * (1 - fj) + g.h[k + 1]! * fj;
  const sor = g.h[k + g.n]! * (1 - fj) + g.h[k + g.n + 1]! * fj;
  return (nord * (1 - fi) + sor * fi) / 10;
}

/** `gitre` is what pakke.dekod returns: surroundings first, then the summit patch. */
export function lagTerreng(gitre: readonly Gitter[]): Terreng {
  const [omland, topp] = gitre as [Gitter, Gitter];
  const bredde = (topp.n - 1) * topp.step;
  const hoyde = (x: number, y: number) =>
    x >= topp.west && x <= topp.west + bredde && y <= topp.north && y >= topp.north - bredde
      ? les(topp, x, y)
      : les(omland, x, y);
  const bygd: Partial<Record<Kvalitet, readonly TerrengNett[]>> = {};

  return {
    seksjoner: SEKSJONER,
    punkter: PUNKTER,
    posisjon(seksjon, andel) {
      const f = ruteIndeks(seksjon, andel);
      const i = Math.min(PUNKTER.length - 2, Math.floor(f));
      const a = PUNKTER[i]!;
      const b = PUNKTER[i + 1]!;
      const mellom = (felt: keyof RutePunkt) => a[felt] + (b[felt] - a[felt]) * (f - i);
      return {
        x: mellom('x'),
        y: mellom('y'),
        moh: mellom('moh'),
        distanse: mellom('distanse'),
        helning: mellom('helning'),
      };
    },
    hoyde,
    nett: (kvalitet) => (bygd[kvalitet] ??= byggNett(omland, topp, PUNKTER, hoyde, kvalitet)),
  };
}
