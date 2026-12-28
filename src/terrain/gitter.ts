// Height lattices: sampling, and merging the 10 m window along the lower route into the 20 m surroundings.
// Used at runtime and by verktoy/bygg.mjs, which Node runs with type stripping: erasable syntax only.
import type { Gitter } from './pakke';

/** Bilinear height in metres, clamped to the lattice. */
export function les(g: Gitter, x: number, y: number): number {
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

/**
 * The surroundings at half the step, with the window's measured heights laid over them. The window lies on the
 * fine lattice, and its border equals the interpolated surroundings, so nothing jumps.
 */
export function samle(grov: Gitter, vindu: Gitter): Gitter {
  const n = 2 * grov.n - 1;
  const step = grov.step / 2;
  const h = new Uint16Array(n * n);
  for (let i = 0; i < n; i++) {
    const i0 = i >> 1;
    const i1 = (i + 1) >> 1;
    for (let j = 0; j < n; j++) {
      const j0 = j >> 1;
      const j1 = (j + 1) >> 1;
      h[i * n + j] = Math.round(
        (grov.h[i0 * grov.n + j0]! + grov.h[i0 * grov.n + j1]! + grov.h[i1 * grov.n + j0]! + grov.h[i1 * grov.n + j1]!) / 4,
      );
    }
  }
  const j0 = Math.round((vindu.west - grov.west) / step);
  const i0 = Math.round((grov.north - vindu.north) / step);
  for (let i = 0; i < vindu.n; i++) {
    h.set(vindu.h.subarray(i * vindu.n, (i + 1) * vindu.n), (i0 + i) * n + j0);
  }
  return { n, step, west: grov.west, north: grov.north, h };
}
