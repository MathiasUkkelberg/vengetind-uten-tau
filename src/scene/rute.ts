// The route laid on the surface that is actually drawn. Free of three.
import type { Terreng, TerrengNett } from '../contracts';
import type { Vek } from './kamera';

/** Points per route segment, so the line bends with the terrain between the 301 points. */
export const DEL = 4;

/**
 * Highest triangle of the drawn mesh under each point. The mesh is decimated, so it differs from `hoyde` by
 * enough to bury a line.
 */
export function netthoyder(nett: readonly TerrengNett[], punkter: readonly (readonly [number, number])[]): number[] {
  const RUTE = 40;
  const bur = new Map<number, number[]>();
  const nokkel = (i: number, j: number) => (i + 1000) * 4096 + (j + 1000);
  punkter.forEach(([x, z], n) => {
    const k = nokkel(Math.floor(x / RUTE), Math.floor(z / RUTE));
    const liste = bur.get(k);
    if (liste) liste.push(n);
    else bur.set(k, [n]);
  });
  let xMin = Infinity, xMaks = -Infinity, zMin = Infinity, zMaks = -Infinity;
  for (const [x, z] of punkter) {
    xMin = Math.min(xMin, x);
    xMaks = Math.max(xMaks, x);
    zMin = Math.min(zMin, z);
    zMaks = Math.max(zMaks, z);
  }

  const ut = punkter.map(() => -Infinity);
  for (const { posisjoner: p, indekser } of nett) {
    for (let t = 0; t < indekser.length; t += 3) {
      const a = indekser[t]! * 3, b = indekser[t + 1]! * 3, c = indekser[t + 2]! * 3;
      const ax = p[a]!, az = p[a + 2]!, bx = p[b]!, bz = p[b + 2]!, cx = p[c]!, cz = p[c + 2]!;
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx);
      const z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
      if (x1 < xMin || x0 > xMaks || z1 < zMin || z0 > zMaks) continue;
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-6) continue;
      for (let i = Math.floor(x0 / RUTE); i <= Math.floor(x1 / RUTE); i++) {
        for (let j = Math.floor(z0 / RUTE); j <= Math.floor(z1 / RUTE); j++) {
          for (const n of bur.get(nokkel(i, j)) ?? []) {
            const [x, z] = punkter[n]!;
            const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
            const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
            if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
            const y = u * p[a + 1]! + v * p[b + 1]! + (1 - u - v) * p[c + 1]!;
            if (y > ut[n]!) ut[n] = y;
          }
        }
      }
    }
  }
  return ut;
}

/** The highest vertex within 40 m of where the route ends, or that point if the mesh has nothing higher. */
export function toppunkt(nett: readonly TerrengNett[], slutt: Vek): Vek {
  let topp = slutt;
  for (const { posisjoner: p } of nett) {
    for (let i = 0; i < p.length; i += 3) {
      if (p[i + 1]! > topp[1] && Math.hypot(p[i]! - slutt[0], p[i + 2]! - slutt[2]) <= 40) {
        topp = [p[i]!, p[i + 1]!, p[i + 2]!];
      }
    }
  }
  return topp;
}

export interface Rute {
  /** 300 × DEL + 1 points in scene metres, on the surface. */
  punkter: readonly Vek[];
  /** Surface point at fractional route index 0–300. */
  ved(i: number): Vek;
}

export function lagRute(terreng: Terreng, nett: readonly TerrengNett[]): Rute {
  const n = terreng.punkter.length - 1;
  const xz: [number, number][] = [];
  for (let i = 0; i <= n * DEL; i++) {
    const k = Math.min(n - 1, Math.floor(i / DEL));
    const f = i / DEL - k;
    const a = terreng.punkter[k]!;
    const b = terreng.punkter[k + 1]!;
    xz.push([a.x + (b.x - a.x) * f, -(a.y + (b.y - a.y) * f)]);
  }
  const mesh = netthoyder(nett, xz);
  const punkter: Vek[] = xz.map(([x, z], i) => [x, Math.max(terreng.hoyde(x, -z), mesh[i]!), z]);
  // The route ends on the highest point that is drawn, so whoever stands there is on the top and not beside it.
  punkter[punkter.length - 1] = toppunkt(nett, punkter[punkter.length - 1]!);
  const ved = (i: number): Vek => {
    const s = Math.min(n * DEL, Math.max(0, i * DEL));
    const k = Math.min(n * DEL - 1, Math.floor(s));
    const f = s - k;
    const a = punkter[k]!;
    const b = punkter[k + 1]!;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  };
  return { punkter, ved };
}
