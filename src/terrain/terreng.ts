import {
  SEKSJONER, ruteIndeks, type Kvalitet, type Plass, type RutePunkt, type Terreng, type TerrengNett,
} from '../contracts';
import { byggNett } from './nett';
import { les, samle } from './gitter';
import type { Gitter } from './pakke';
import plasser from './plasser.json';
import rute from './rute.json';

const PUNKTER: readonly RutePunkt[] = rute.punkter.map(([x, y, moh, distanse, helning]) => ({
  x: x!,
  y: y!,
  moh: moh!,
  distanse: distanse!,
  helning: helning!,
}));

/** `gitre` is what pakke.dekod returns: surroundings (20 m), summit patch (5 m), lower route window (10 m). */
export function lagTerreng(gitre: readonly Gitter[]): Terreng {
  const [grov, topp, vindu] = gitre as [Gitter, Gitter, Gitter];
  const omland = samle(grov, vindu);
  const bredde = (topp.n - 1) * topp.step;
  const hoyde = (x: number, y: number) =>
    x >= topp.west && x <= topp.west + bredde && y <= topp.north && y >= topp.north - bredde
      ? les(topp, x, y)
      : les(omland, x, y);
  const bygd: Partial<Record<Kvalitet, readonly TerrengNett[]>> = {};

  return {
    plasser: plasser as readonly Plass[],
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
    nett: (kvalitet) => (bygd[kvalitet] ??= byggNett(grov, omland, topp, PUNKTER, hoyde, kvalitet)),
  };
}
