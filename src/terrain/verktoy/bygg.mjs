// Builds the committed terrain files from the Kartverket grids. Run by hand from game/:
//   node src/terrain/verktoy/bygg.mjs
// Writes public/terrain/hoyder.bin and src/terrain/{rute.json,plasser.json,skyline.ts}.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { les, samle } from '../gitter.ts';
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

// ---------- 10 m window along the lower route ----------
// The summit patch doesn't reach the first three sections, and 20 m cells give facets that fill the screen
// there. The finest model for that ground is Kartverket's 10 m one.
/** Reads the 10 m GeoTIFF (uncompressed float32 tiles, EPSG:25833) as a function of local metres. */
function tif10(fil) {
  const d = readFileSync(path.join(inn, 'raw', fil));
  if (d.toString('latin1', 0, 2) !== 'II') throw new Error(`${fil}: not little-endian`);
  const ifd = d.readUInt32LE(4);
  const felt = new Map();
  for (let e = 0; e < d.readUInt16LE(ifd); e++) {
    const p = ifd + 2 + 12 * e;
    const [tag, type, antall] = [d.readUInt16LE(p), d.readUInt16LE(p + 2), d.readUInt32LE(p + 4)];
    const bytes = { 3: 2, 4: 4, 12: 8 }[type];
    if (!bytes) continue;
    const fra = bytes * antall <= 4 ? p + 8 : d.readUInt32LE(p + 8);
    const lesEn = (k) =>
      type === 3 ? d.readUInt16LE(fra + 2 * k) : type === 4 ? d.readUInt32LE(fra + 4 * k) : d.readDoubleLE(fra + 8 * k);
    felt.set(tag, Array.from({ length: antall }, (_, k) => lesEn(k)));
  }
  const [bredde, hoyde, flis] = [felt.get(256)[0], felt.get(257)[0], felt.get(322)[0]];
  if (felt.get(259)[0] !== 1 || felt.get(339)[0] !== 3) throw new Error(`${fil}: expected raw float32`);
  const h = new Float32Array(bredde * hoyde);
  const perRad = Math.ceil(bredde / flis);
  felt.get(324).forEach((start, t) => {
    for (let r = 0; r < flis; r++) {
      for (let c = 0; c < flis; c++) {
        const [x, y] = [(t % perRad) * flis + c, Math.floor(t / perRad) * flis + r];
        if (x < bredde && y < hoyde) h[y * bredde + x] = d.readFloatLE(start + 4 * (r * flis + c));
      }
    }
  });
  const [step] = felt.get(33550);
  const [, , , x0, y0] = felt.get(33922);
  const [sx, sy] = rute.origo_25833;
  // Local coordinates of the first pixel centre.
  const west = x0 - sx + step / 2;
  const north = y0 - sy - step / 2;
  return (x, y) => {
    const j = Math.min(bredde - 1.001, Math.max(0, (x - west) / step));
    const i = Math.min(hoyde - 1.001, Math.max(0, (north - y) / step));
    const [j0, i0] = [Math.floor(j), Math.floor(i)];
    const [fj, fi] = [j - j0, i - i0];
    const v = (a, b) => h[a * bredde + b];
    return (
      (v(i0, j0) * (1 - fj) + v(i0, j0 + 1) * fj) * (1 - fi) + (v(i0 + 1, j0) * (1 - fj) + v(i0 + 1, j0 + 1) * fj) * fi
    );
  };
}
const fin = tif10('dtm_10m_25833.tif');

const VINDU = { n: 225, step: 10, west: omland.west + 2560, north: omland.north - 500 };
/** Full 10 m detail this close to the route, none beyond the second distance. */
const DETALJ_M = [420, 540];
const tilRuta = (x, y) => Math.min(...rute.punkter.map(([px, py]) => Math.hypot(px - x, py - y)));
const toppSide = (topp.n - 1) * topp.step;
const tilFlis = (x, y) =>
  Math.hypot(
    Math.max(topp.west - x, 0, x - topp.west - toppSide),
    Math.max(y - topp.north, 0, topp.north - toppSide - y),
  );
const vindu = { ...VINDU, h: new Uint16Array(VINDU.n * VINDU.n) };
const grovt = samle(omland, { ...vindu, n: 0, h: new Uint16Array(0) });
for (let i = 0; i < vindu.n; i++) {
  for (let j = 0; j < vindu.n; j++) {
    const x = vindu.west + j * vindu.step;
    const y = vindu.north - i * vindu.step;
    const kant = Math.min(i, j, vindu.n - 1 - i, vindu.n - 1 - j) * vindu.step;
    const vekt = Math.max(0, Math.min(
      1,
      kant / 80, // no step at the window border
      tilFlis(x, y) / UTJEVN_M, // nor against the summit patch
      (DETALJ_M[1] - tilRuta(x, y)) / (DETALJ_M[1] - DETALJ_M[0]),
    ));
    const k = Math.round((omland.north - y) / 10) * grovt.n + Math.round((x - omland.west) / 10);
    const under = grovt.h[k];
    vindu.h[i * vindu.n + j] = vekt ? Math.round(Math.max(0, under + (fin(x, y) * 10 - under) * vekt)) : under;
  }
}

const pakket = gzipSync(kod([omland, topp, vindu]), { level: 9 });
writeFileSync(path.join(spill, 'public/terrain/hoyder.bin'), pakket);
writeFileSync(path.join(spill, 'src/terrain/rute.json'), readFileSync(path.join(inn, 'rute.json')));
console.log(`hoyder.bin ${(pakket.length / 1000).toFixed(1)} kB`);

// ---------- Ledges and goat spots (Terreng.plasser) ----------
const samlet = samle(omland, vindu);
const iFlisa = (x, y) => tilFlis(x, y) === 0;
const bakke = (x, y) => les(iFlisa(x, y) ? topp : samlet, x, y);
/** The preview camera in local metres: what "visible from the north" means. */
const NORDFRA = [-485, 2820, 1000];
function synlig(x, y, moh, over) {
  const fra = [x, y, moh + over];
  const lengde = Math.hypot(NORDFRA[0] - x, NORDFRA[1] - y, NORDFRA[2] - fra[2]);
  for (let s = 10; s < lengde; s += 5) {
    const t = s / lengde;
    const [px, py, pz] = fra.map((v, i) => v + (NORDFRA[i] - v) * t);
    if (bakke(px, py) > pz) return false;
  }
  return true;
}
const bratthet = (x, y) =>
  (Math.atan(Math.hypot(bakke(x + 10, y) - bakke(x - 10, y), bakke(x, y + 10) - bakke(x, y - 10)) / 20) * 180) / Math.PI;

/** Lattice points (vertices of the drawn mesh near the route) within `r` of (x, y). */
function* rundt(x, y, r) {
  const g = iFlisa(x, y) ? topp : samlet;
  const [cj, ci] = [Math.round((x - g.west) / g.step), Math.round((g.north - y) / g.step)];
  const n = Math.ceil(r / g.step);
  for (let i = ci - n; i <= ci + n; i++) {
    for (let j = cj - n; j <= cj + n; j++) {
      const px = g.west + j * g.step;
      const py = g.north - i * g.step;
      // Not across the patch border, where the two lattices meet.
      if (iFlisa(px, py) === (g === topp)) yield [px, py];
    }
  }
}

const seksjoner = rute.seksjoner;
const plasser = [];
const desimeter = (v) => Math.round(v * 10) / 10;
const legg = (hva, seksjon, [x, y]) =>
  plasser.push({ hva, seksjon, x: desimeter(x), y: desimeter(y), moh: desimeter(bakke(x, y)) });

// A ledge: the flattest ground beside the end of the section, near the climber's height, with room for two.
for (const s of seksjoner.slice(0, 5)) {
  const [rx, ry, moh] = rute.punkter[s.til_i];
  let beste;
  for (const [x, y] of rundt(rx, ry, 45)) {
    const d = Math.hypot(x - rx, y - ry);
    const hoydeforskjell = Math.abs(bakke(x, y) - moh);
    if (d < 16 || d > 45 || tilRuta(x, y) < 10 || hoydeforskjell > 16) continue;
    // Room for two: flat here, and not much steeper 5 m to any side.
    const rom = Math.max(...[[5, 0], [-5, 0], [0, 5], [0, -5]].map(([dx, dy]) => bratthet(x + dx, y + dy)));
    const flatt = (bratthet(x, y) + rom) / 2;
    // Figures are drawn some 20 m tall: the upper half has to clear the ground towards the north.
    const poeng = flatt + hoydeforskjell / 2 + d / 10 + (synlig(x, y, bakke(x, y), 12) ? 0 : 100);
    if (!beste || poeng < beste.poeng) beste = { poeng, x, y };
  }
  legg('hylle', s.id, [beste.x, beste.y]);
}

// A goat spot: the steepest ground beside the section that can be seen from the north.
for (const s of seksjoner.slice(1)) {
  const [fraI, tilI] = [s.fra_i, s.til_i];
  let beste;
  const sett = new Set();
  for (let p = fraI; p <= tilI; p++) {
    const [rx, ry] = rute.punkter[p];
    for (const [x, y] of rundt(rx, ry, 120)) {
      const n = `${x} ${y}`;
      if (sett.has(n)) continue;
      sett.add(n);
      let naermest = 0;
      let d = Infinity;
      rute.punkter.forEach(([px, py], i) => {
        const a = Math.hypot(px - x, py - y);
        if (a < d) [d, naermest] = [a, i];
      });
      if (d < 32 || d > 115 || naermest < fraI || naermest > tilI) continue;
      const moh = bakke(x, y);
      // Not high above the line or far below it, or the goat is out of the picture.
      const over = moh - rute.punkter[naermest][2];
      if (over < -30 || over > 70) continue;
      const del = (naermest - fraI) / (tilI - fraI);
      // Steepness first (no more is gained past 52 degrees), then close to the line and two thirds up.
      const poeng = Math.min(52, bratthet(x, y)) - Math.abs(d - 55) / 12 - Math.abs(del - 0.6) * 6;
      if (beste && poeng <= beste.poeng) continue;
      if (synlig(x, y, moh, 4)) beste = { poeng, x, y };
    }
  }
  legg('geit', s.id, [beste.x, beste.y]);
}
writeFileSync(path.join(spill, 'src/terrain/plasser.json'), `[\n${plasser.map((p) => `  ${JSON.stringify(p)}`).join(',\n')}\n]\n`);
for (const p of plasser) {
  const d = Math.min(...rute.punkter.map(([px, py]) => Math.hypot(px - p.x, py - p.y)));
  console.log(`${p.hva} ${p.seksjon}: ${p.moh} moh, ${d.toFixed(0)} m from the route, slope ${bratthet(p.x, p.y).toFixed(0)}`);
}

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
