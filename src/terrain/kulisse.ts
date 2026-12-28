// SCENERY, NOT TERRAIN DATA. A ring of far ridges outside the Kartverket height data, so that the horizon is
// never a cut edge (the summit view looks in every direction). It starts in the vertices of the outer edge of
// 'omland', scales outwards from the centre of the data, and is made up from the edge heights and a few sines.
// Nothing here is a real mountain: never measure, place or name anything on it.
import type { TerrengNett } from '../contracts';

/** Scale factors from the centre. 1 = the data edge (about 3.2 km out), the last row is about 7.8 km out. */
const RADER = [1, 1.1, 1.22, 1.35, 1.5, 1.66, 1.84, 2.03, 2.23, 2.45];
/** How far each row has left the edge height for the made-up one. Nothing rises before row 4 (about 1.6 km out). */
const INN = [0, 0, 0, 0, 0.35, 0.75, 1, 1, 1, 1];
/** Made-up height in metres per row: a valley, two ridges and a last drop. */
const BUNN = [0, 0, 0, 0, 620, 820, 1010, 560, 900, 180];
const UTSLAG = [0, 0, 0, 0, 260, 380, 430, 260, 470, 60];

/** Periodic in the angle, 0–1ish, different for every row. */
const rygg = (v: number, r: number) =>
  0.5 + 0.27 * Math.sin(5 * v + 1.3 * r) + 0.17 * Math.sin(13 * v + 4.1 * r) + 0.1 * Math.sin(31 * v + 2.3 * r)
  + 0.06 * Math.sin(67 * v + 5.7 * r);

/**
 * `kant` holds the vertex indices on the outer edge of `nett`, `midte` the centre of the data in scene X and Z.
 * Returns a new mesh with the ring appended.
 */
export function leggTilKulisse(
  nett: TerrengNett,
  kant: readonly number[],
  midte: readonly [number, number],
): TerrengNett {
  const p = nett.posisjoner;
  const [mx, mz] = midte;
  // Counter-clockwise seen from above (north = −Z), starting anywhere.
  const vinkler = new Map(kant.map((v) => [v, Math.atan2(mz - p[v * 3 + 2]!, p[v * 3]! - mx)]));
  const ring = [...kant].sort((a, b) => vinkler.get(a)! - vinkler.get(b)!);
  const m = ring.length;
  const forste = p.length / 3;
  const antall = forste + m * (RADER.length - 1);

  const posisjoner = new Float32Array(antall * 3);
  posisjoner.set(p);
  const helning = new Uint8Array(antall);
  helning.set(nett.helning);
  const ao = new Uint8Array(antall).fill(255);
  ao.set(nett.ao);
  const vann = new Uint8Array(antall);
  vann.set(nett.vann!);

  const indeks = (r: number, s: number) => (r === 0 ? ring[s]! : forste + (r - 1) * m + s);
  for (let r = 1; r < RADER.length; r++) {
    for (let s = 0; s < m; s++) {
      const k = ring[s]!;
      const kanthoyde = p[k * 3 + 1]!;
      const v = vinkler.get(k)!;
      // Falls a little away from the edge at first, so no camera near the edge finds rock it didn't expect.
      const naer = kanthoyde * (1 - 0.07 * Math.min(r, 3));
      const fjern = BUNN[r]! + UTSLAG[r]! * (2 * rygg(v, r) - 1);
      const moh = Math.max(1, naer + (fjern - naer) * INN[r]!);
      const i = indeks(r, s);
      posisjoner.set([mx + (p[k * 3]! - mx) * RADER[r]!, moh, mz + (p[k * 3 + 2]! - mz) * RADER[r]!], i * 3);
      // A lake or the fjord at the edge runs on until the land rises again.
      vann[i] = nett.vann![k]! && INN[r] === 0 ? 1 : 0;
    }
  }

  const indekser = new Uint32Array(nett.indekser.length + (RADER.length - 1) * m * 6);
  indekser.set(nett.indekser);
  let t = nett.indekser.length;
  for (let r = 0; r < RADER.length - 1; r++) {
    for (let s = 0; s < m; s++) {
      const neste = (s + 1) % m;
      const [a, b, c, d] = [indeks(r, s), indeks(r, neste), indeks(r + 1, s), indeks(r + 1, neste)];
      indekser.set([a, c, d, a, d, b], t);
      t += 6;
    }
  }

  // Slope for the scene's colours: the steepest of the two neighbouring rows.
  const grader = (a: number, b: number) => {
    const dh = Math.abs(posisjoner[a * 3 + 1]! - posisjoner[b * 3 + 1]!);
    const lang = Math.hypot(posisjoner[a * 3]! - posisjoner[b * 3]!, posisjoner[a * 3 + 2]! - posisjoner[b * 3 + 2]!);
    return (Math.atan2(dh, lang) * 180) / Math.PI;
  };
  for (let r = 1; r < RADER.length; r++) {
    for (let s = 0; s < m; s++) {
      const i = indeks(r, s);
      const ut = r + 1 < RADER.length ? grader(i, indeks(r + 1, s)) : 0;
      helning[i] = Math.round(Math.max(grader(i, indeks(r - 1, s)), ut));
    }
  }

  return { navn: nett.navn, posisjoner, indekser, helning, ao, vann };
}
