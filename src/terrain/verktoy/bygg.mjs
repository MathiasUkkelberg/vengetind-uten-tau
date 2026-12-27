// Builds the committed terrain files from the Kartverket grids. Run by hand from game/:
//   node src/terrain/verktoy/bygg.mjs
// Writes public/terrain/hoyder.bin, src/terrain/rute.json and src/terrain/skyline.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { kod } from '../pakke.ts';

const spill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const inn = path.join(spill, '../inputs/terrain');
const meta = JSON.parse(readFileSync(path.join(inn, 'terreng.json'), 'utf8'));
const rute = JSON.parse(readFileSync(path.join(inn, 'rute.json'), 'utf8'));

/** A source grid: values at cell centres, row 0 = north. Bilinear, clamped. */
function kilde(g, byttYtterring = false) {
  const buf = readFileSync(path.join(inn, g.file));
  if (buf.length !== g.n * g.n * 2) throw new Error(`${g.file}: wrong size ${buf.length}`);
  const h = new Float64Array(g.n * g.n);
  for (let i = 0; i < h.length; i++) h[i] = buf.readUInt16LE(i * 2);
  if (byttYtterring) {
    // export_terrain.py filled the outermost cells of the summit grid from the coarser 10 m model, which leaves
    // a step of several metres. Continue the slope from inside instead.
    const { n } = g;
    for (let k = 0; k < n; k++) {
      h[k * n] = 2 * h[k * n + 1] - h[k * n + 2];
      h[k * n + n - 1] = 2 * h[k * n + n - 2] - h[k * n + n - 3];
    }
    for (let k = 0; k < n; k++) {
      h[k] = 2 * h[n + k] - h[2 * n + k];
      h[(n - 1) * n + k] = 2 * h[(n - 2) * n + k] - h[(n - 3) * n + k];
    }
  }
  const klem = (v) => Math.min(g.n - 1, Math.max(0, v));
  return (x, y) => {
    const j = klem((x - g.west_x) / g.step_m - 0.5);
    const i = klem((g.north_y - y) / g.step_m - 0.5);
    const j0 = Math.min(g.n - 2, Math.floor(j));
    const i0 = Math.min(g.n - 2, Math.floor(i));
    const fj = j - j0;
    const fi = i - i0;
    const v = (r, c) => h[r * g.n + c];
    return (
      (v(i0, j0) * (1 - fj) + v(i0, j0 + 1) * fj) * (1 - fi) + (v(i0 + 1, j0) * (1 - fj) + v(i0 + 1, j0 + 1) * fj) * fi
    );
  };
}

// Both are resampled to 321 x 321 points, sharing lines every 20 m, so the hole in the surroundings
// matches the summit patch exactly. The patch points are the source cell centres (no smoothing).
const [o, t] = meta.rutenett;
const toppVest = t.west_x + t.step_m / 2;
const toppNord = t.north_y - t.step_m / 2;
function gitter(kildeFn, step, west, north) {
  const n = 321;
  const h = new Uint16Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) h[i * n + j] = Math.round(kildeFn(west + j * step, north - i * step));
  }
  return { n, step, west, north, h };
}
const hullKol = Math.round((toppVest - o.west_x) / o.step_m);
const hullRad = Math.round((o.north_y - toppNord) / o.step_m);
const omland = gitter(kilde(o), o.step_m, toppVest - hullKol * o.step_m, toppNord + hullRad * o.step_m);
const topp = gitter(kilde(t, true), t.step_m, toppVest, toppNord);

// The two sources differ by up to 10 m where they meet. Ease the surroundings into the patch over 120 m.
const UTJEVN_M = 120;
const hullSide = ((topp.n - 1) * topp.step) / omland.step;
const hver = omland.step / topp.step;
const raa = omland.h.slice();
for (let i = 0; i < omland.n; i++) {
  for (let j = 0; j < omland.n; j++) {
    const ci = Math.min(hullRad + hullSide, Math.max(hullRad, i));
    const cj = Math.min(hullKol + hullSide, Math.max(hullKol, j));
    const del = 1 - (Math.hypot(i - ci, j - cj) * omland.step) / UTJEVN_M;
    if (del <= 0 || (i > hullRad && i < hullRad + hullSide && j > hullKol && j < hullKol + hullSide)) continue;
    const forskjell = topp.h[(ci - hullRad) * hver * topp.n + (cj - hullKol) * hver] - raa[ci * omland.n + cj];
    omland.h[i * omland.n + j] = Math.round(Math.max(0, raa[i * omland.n + j] + forskjell * del));
  }
}

const pakket = gzipSync(kod([omland, topp]), { level: 9 });
writeFileSync(path.join(spill, 'public/terrain/hoyder.bin'), pakket);
writeFileSync(path.join(spill, 'src/terrain/rute.json'), readFileSync(path.join(inn, 'rute.json')));
console.log(`hoyder.bin ${(pakket.length / 1000).toFixed(1)} kB`);

// ---------- Skyline, same camera as inputs/terrain/preview_nord.png ----------
const W = 760;
const H = 470;
const SS = 2; // supersampling of the depth buffer
const BW = W * SS;
const BH = H * SS;
const kamera = [-485, 2820, 1000];
const mal = [65, 120, 1330];
const tanHalv = Math.tan((38 / 2) * (Math.PI / 180));
const minus = (a, b) => a.map((v, i) => v - b[i]);
const prikk = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const enhet = (a) => a.map((v) => v / Math.hypot(...a));
const kryss = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const frem = enhet(minus(mal, kamera));
const hoyreAkse = enhet(kryss(frem, [0, 0, 1]));
const oppAkse = kryss(hoyreAkse, frem);
/** [x, y, depth] in viewBox units, or null behind the camera. */
function projiser(x, y, z) {
  const d = minus([x, y, z], kamera);
  const dybde = prikk(d, frem);
  if (dybde < 20) return null;
  return [
    ((prikk(d, hoyreAkse) / dybde / (tanHalv * (W / H)) + 1) / 2) * W,
    ((1 - prikk(d, oppAkse) / dybde / tanHalv) / 2) * H,
    dybde,
  ];
}

// Depth buffer holds 1/depth (linear in screen space); 0 = sky.
const buffer = new Float32Array(BW * BH);
function tegn(a, b, c) {
  const [ax, ay, bx, by, cx, cy] = [a, b, c].flatMap((p) => [p[0] * SS, p[1] * SS]);
  const areal = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (!areal) return;
  const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
  const x1 = Math.min(BW - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
  const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
  const y1 = Math.min(BH - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / areal;
      const v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / areal;
      const w = 1 - u - v;
      if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
      const inv = u / a[2] + v / b[2] + w / c[2];
      const k = y * BW + x;
      if (inv > buffer[k]) buffer[k] = inv;
    }
  }
}
for (const [g, erOmland] of [[omland, true], [topp, false]]) {
  const punkt = [];
  for (let i = 0; i < g.n; i++) {
    for (let j = 0; j < g.n; j++) {
      punkt.push(projiser(g.west + j * g.step, g.north - i * g.step, g.h[i * g.n + j] / 10));
    }
  }
  const celler = ((topp.n - 1) * topp.step) / omland.step;
  for (let i = 0; i < g.n - 1; i++) {
    for (let j = 0; j < g.n - 1; j++) {
      if (erOmland && i >= hullRad && i < hullRad + celler && j >= hullKol && j < hullKol + celler) continue;
      const k = i * g.n + j;
      const [nv, no, sv, so] = [punkt[k], punkt[k + 1], punkt[k + g.n], punkt[k + g.n + 1]];
      if (nv && no && so) tegn(nv, no, so);
      if (nv && so && sv) tegn(nv, so, sv);
    }
  }
}

/** Ramer-Douglas-Peucker. */
function forenkle(p, tol) {
  if (p.length < 3) return p;
  const [ax, ay] = p[0];
  const [bx, by] = p[p.length - 1];
  const len = Math.hypot(bx - ax, by - ay) || 1;
  let verst = 0;
  let ved = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = Math.abs((bx - ax) * (p[i][1] - ay) - (by - ay) * (p[i][0] - ax)) / len;
    if (d > verst) [verst, ved] = [d, i];
  }
  if (verst <= tol) return [p[0], p[p.length - 1]];
  return [...forenkle(p.slice(0, ved + 1), tol).slice(0, -1), ...forenkle(p.slice(ved), tol)];
}
const tall = (v) => String(Math.round(v * 10) / 10);
const bane = (p) => p.map(([x, y]) => `${tall(x)} ${tall(y)}`).join('L');

// Silhouette: the first covered pixel in every column.
const kam = [];
for (let x = 0; x < BW; x++) {
  let y = 0;
  while (y < BH && !buffer[y * BW + x]) y++;
  kam.push([(x + 0.5) / SS, y / SS]);
}
kam[0][0] = 0;
kam[BW - 1][0] = W;
const fjell = `M0 ${H}L${bane(forenkle(kam, 0.45))}L${W} ${H}Z`;

// Inner ridges: where the depth jumps nearer going down a column, a crest hides what is behind it.
const kjeder = [];
for (let x = 0; x < BW; x++) {
  for (let y = 1; y < BH; y++) {
    const over = buffer[(y - 1) * BW + x];
    const her = buffer[y * BW + x];
    if (!over || !her) continue;
    const naer = 1 / her;
    if (1 / over - naer < Math.max(45, naer * 0.025)) continue;
    let beste;
    let avstand = 9;
    for (const k of kjeder) {
      if (k.x >= x || k.x < x - 4) continue;
      const d = Math.abs(k.y - y);
      if (d < avstand && Math.abs(k.dybde - naer) < naer * 0.12) [beste, avstand] = [k, d];
    }
    if (!beste) kjeder.push((beste = { punkter: [] }));
    Object.assign(beste, { x, y, dybde: naer });
    beste.punkter.push([(x + 0.5) / SS, y / SS]);
  }
}
let rygger = kjeder
  .filter((k) => k.punkter.length >= 18 * SS)
  .sort((a, b) => b.punkter.length - a.punkter.length)
  .slice(0, 28)
  .map((k) => `M${bane(forenkle(k.punkter, 0.9))}`);

// Route. The approach lies below the frame (and far out to the side), so it is squeezed into the bottom
// strip: the climber stays visible in the 2D view, also in a narrow portrait crop.
const GRENSE = H - 45;
const sett = rute.punkter.map(([x, y, moh]) => projiser(x, y, moh + 3));
let inn0 = sett.length - 1;
while (inn0 > 0 && sett[inn0 - 1][1] <= GRENSE) inn0--;
const x0 = sett[inn0][0];
const demp = (d, maks) => Math.sign(d) * maks * (1 - Math.exp(-Math.abs(d) / (maks * 2.5)));
const ruteXY = sett.map(([px, py], i) => {
  const under = i < inn0 && py > GRENSE;
  const x = under ? x0 + demp(px - x0, 90) : px;
  const y = under ? GRENSE + demp(py - GRENSE, 39) : py;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
});

const lag = () => `// GENERATED by src/terrain/verktoy/bygg.mjs. Do not edit. Terrengdata © Kartverket (CC BY 4.0).
// View from the north, same camera as preview_nord.png: east is left, so the shoulder is on the left.
import type { Skyline } from '../contracts';

export const SKYLINE: Skyline = {
  bredde: ${W},
  hoyde: ${H},
  fjell: '${fjell}',
  rygger: [
${rygger.map((r) => `    '${r}',`).join('\n')}
  ],
  rute: ${JSON.stringify(ruteXY)},
};
`;
let kode = lag();
while (Buffer.byteLength(kode) > 15000 && rygger.length) {
  rygger = rygger.slice(0, -1);
  kode = lag();
}
writeFileSync(path.join(spill, 'src/terrain/skyline.ts'), kode);
console.log(`skyline.ts ${(Buffer.byteLength(kode) / 1000).toFixed(1)} kB, ${rygger.length} ridges`);
