// The share image, 1080x1350: the real skyline, the line climbed, the altitude and how it ended. Owner: design.
// Each ending is its own picture: summit = dawn and a lichen slab, turned back = clear blue and gneiss,
// fall = storm grey, the drop drawn in, and a snowdrift to land in.
import { SEKSJONER, ruteIndeks, type LagDelebilde, type Resultat, type Skyline, type Utfall } from '../contracts';
import balanse from '../data/balance.json';
import { etikett, t } from '../ui/tekst';
import latin from './fonter/archivo-latin.woff2?url';
import samisk from './fonter/archivo-samisk.woff2?url';

const B = 1080;
const H = 1350;
const ADRESSE = 'mathiasukkelberg.github.io/vengetind-uten-tau';

const GNEIS = '#23262b';
const SVA = '#5b616b';
const SNO = '#eef2f3';
const KARTLAV = '#c9d63f';
const MORGENRODE = '#f2a7a0';
const FJORD = '#1f5f6b';

interface Drakt {
  himmel: readonly [string, string];
  fjell: readonly [string, string, string];
  plate: string;
  tekst: string;
  dempet: string;
  logo: string;
}

const DRAKT: Record<Utfall, Drakt> = {
  topp: {
    himmel: ['#a9b7d0', MORGENRODE], fjell: ['#fff5f2', '#b7a9b6', '#4f5662'],
    plate: KARTLAV, tekst: GNEIS, dempet: '#3a3f47', logo: GNEIS,
  },
  snudde: {
    himmel: ['#8fb0c8', '#e4ecf0'], fjell: ['#f7fafb', '#9dabbb', '#48505c'],
    plate: GNEIS, tekst: SNO, dempet: '#c3c9cf', logo: GNEIS,
  },
  falt: {
    himmel: ['#353c47', '#8d97a3'], fjell: ['#d8dee3', '#77818d', '#333942'],
    plate: SNO, tekst: GNEIS, dempet: SVA, logo: SNO,
  },
};

/** The furthest point of the run. `resultat.moh` after a fall is where the climber landed, not this. */
export function hoyestePunkt(r: Resultat): { indeks: number; moh: number } {
  const s = SEKSJONER[r.seksjon] ?? SEKSJONER[0]!;
  if (r.utfall === 'topp') return { indeks: 300, moh: SEKSJONER[5]!.tilMoh };
  if (r.utfall === 'snudde') return { indeks: s.tilI, moh: s.tilMoh };
  const steg = r.logg
    .filter((tak) => tak.seksjon === s.id && tak.svar !== undefined)
    .reduce((sum, tak) => sum + balanse.grep[tak.grep].steg, 0);
  const andel = Math.min(1, steg / (balanse.seksjonSteg[s.id] ?? 1));
  return { indeks: ruteIndeks(s.id, andel), moh: Math.round(s.fraMoh + (s.tilMoh - s.fraMoh) * andel) };
}

/** Where a fall ends: the start of the section with the altitude in the result. */
export const landingsIndeks = (r: Resultat): number => SEKSJONER.find((s) => s.fraMoh === r.moh)?.fraI ?? 0;

// ---------- Type ----------
const LATIN = 'U+0020-007E, U+00A0-00FF, U+0131, U+0152-0153, U+2009-2015, U+2018-201E, U+2022, U+2026, U+2212';
const SAMISK = 'U+010C-010D, U+0110-0111, U+0143-0144, U+014A-014B, U+0160-0161, U+0166-0167, U+017D-017E';

// Canvas has no dependable way to ask for a width of a variable font, so each voice is its own face, pinned.
const STEMMER = [
  { navn: 'VUT Bred', weight: '900', stretch: '125%' },
  { navn: 'VUT Fet', weight: '750', stretch: '100%' },
] as const;
type Stemme = (typeof STEMMER)[number]['navn'];

let skrift: Promise<unknown> | undefined;
/** Fetches the share image's fonts. Call it while online, so the image can still be saved without a network. */
export function lastSkrift(): Promise<unknown> {
  skrift ??= Promise.all(
    STEMMER.flatMap(({ navn, weight, stretch }) =>
      [[latin, LATIN], [samisk, SAMISK]].map(([url, unicodeRange]) => {
        const flate = new FontFace(navn, `url(${url})`, { weight, stretch, unicodeRange });
        document.fonts.add(flate);
        return flate.load();
      }),
    ),
  ).catch((feil: unknown) => {
    skrift = undefined;
    throw feil;
  });
  return skrift;
}

/** Draws text no wider than `maks`, shrinking it if needed. Returns the width drawn. */
function skriv(
  c: CanvasRenderingContext2D, tekst: string, x: number, y: number,
  stemme: Stemme, px: number, maks: number, farge: string,
): number {
  const s = STEMMER.find((v) => v.navn === stemme)!;
  const sett = (str: number) => (c.font = `${s.weight} ${str}px "${stemme}", "Archivo Variable", sans-serif`);
  sett(px);
  const bredde = c.measureText(tekst).width;
  if (bredde > maks) sett(Math.floor((px * maks) / bredde));
  c.fillStyle = farge;
  c.fillText(tekst, x, y);
  return Math.min(bredde, maks);
}

const stor = (tekst: string): string => tekst.charAt(0).toUpperCase() + tekst.slice(1);

// ---------- Drawing ----------
type Punkt = readonly [number, number];

function linje(c: CanvasRenderingContext2D, punkter: readonly Punkt[], farge: string, bredde: number, strek: number[] = []) {
  if (punkter.length < 2) return;
  c.beginPath();
  c.moveTo(...(punkter[0] as [number, number]));
  for (const [x, y] of punkter.slice(1)) c.lineTo(x, y);
  c.strokeStyle = farge;
  c.lineWidth = bredde;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.setLineDash(strek);
  c.stroke();
  c.setLineDash([]);
}

function form(c: CanvasRenderingContext2D, punkter: readonly Punkt[], farge: string) {
  c.beginPath();
  c.moveTo(...(punkter[0] as [number, number]));
  for (const [x, y] of punkter.slice(1)) c.lineTo(x, y);
  c.closePath();
  c.fillStyle = farge;
  c.fill();
}

/** The same numbers every time, so a run always gives the same picture. */
function terning(fro: number): () => number {
  let a = fro >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let v = Math.imul(a ^ (a >>> 15), 1 | a);
    v ^= v + Math.imul(v ^ (v >>> 7), 61 | v);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

/** A route label: a small cut plate with the altitude, beside its point. */
function skilt(c: CanvasRenderingContext2D, tekst: string, [x, y]: Punkt, side: -1 | 1, bunn: string, farge: string) {
  c.font = '750 34px "VUT Fet", sans-serif';
  const w = c.measureText(tekst).width + 32;
  const venstre = Math.max(24, Math.min(B - 24 - w, side < 0 ? x - 34 - w : x + 34));
  form(c, [[venstre + 10, y - 28], [venstre + w, y - 28], [venstre + w, y + 18], [venstre + w - 10, y + 28], [venstre, y + 28], [venstre, y - 18]], bunn);
  skriv(c, tekst, venstre + 16, y + 12, 'VUT Fet', 34, w, farge);
}

/** The crest is the real skyline around the summit, the same piece the title on the start screen uses. */
function kam(c: CanvasRenderingContext2D, fjell: Path2D, x: number, y: number, bredde: number, farge: string) {
  const [vx, vy, vw, vh] = [190, 100, 420, 165];
  const k = bredde / vw;
  c.save();
  c.translate(x - vx * k, y - vy * k);
  c.scale(k, k);
  c.beginPath();
  c.rect(vx, vy, vw, vh);
  c.clip();
  c.fillStyle = farge;
  c.fill(fjell);
  c.restore();
}

function tegn(c: CanvasRenderingContext2D, r: Resultat, skyline: Skyline): void {
  const d = DRAKT[r.utfall];
  const tilfeldig = terning(r.seed + r.moh);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';

  // Sky.
  const himmel = c.createLinearGradient(0, 0, 0, 900);
  himmel.addColorStop(0, d.himmel[0]);
  himmel.addColorStop(1, d.himmel[1]);
  c.fillStyle = himmel;
  c.fillRect(0, 0, B, H);

  // The mountain: one uniform scale, placed so that the summit and the whole route are inside the picture.
  // 1.51 keeps the foot of the route, where falls in the lower sections land, above the slab.
  const k = 1.51;
  const [toppX, toppY] = skyline.rute[skyline.rute.length - 1]!;
  const ox = 540 - toppX * k;
  const oy = 390 - toppY * k;
  const P = ([x, y]: Punkt): Punkt => [ox + x * k, oy + y * k];
  const [sx, sy] = P([toppX, toppY]);

  if (r.utfall === 'topp') {
    // Sunrise behind the summit, cut in facets.
    const sol = (radius: number, farge: string) =>
      form(c, Array.from({ length: 12 }, (_, i): Punkt => {
        const v = (i / 12) * 2 * Math.PI;
        return [sx + radius * Math.cos(v), sy + 40 + radius * Math.sin(v)];
      }), farge);
    sol(330, 'rgba(255,255,255,0.18)');
    sol(220, 'rgba(255,255,255,0.3)');
  }

  const fjell = new Path2D(skyline.fjell);
  const farger = c.createLinearGradient(0, toppY, 0, toppY + 340);
  farger.addColorStop(0, d.fjell[0]);
  farger.addColorStop(0.45, d.fjell[1]);
  farger.addColorStop(1, d.fjell[2]);
  c.save();
  c.translate(ox, oy);
  c.scale(k, k);
  c.fillStyle = farger;
  c.fill(fjell);
  // Inner ridges: a shadow side under each, so the face reads as rock in planes.
  c.clip(fjell);
  for (const rygg of skyline.rygger) {
    const sti = new Path2D(rygg);
    c.fillStyle = 'rgba(35,38,43,0.07)';
    c.fill(sti);
    c.strokeStyle = 'rgba(35,38,43,0.45)';
    c.lineWidth = 1.4;
    c.stroke(sti);
  }
  c.restore();

  // The route: the whole line faintly, then what was climbed in lichen.
  const rute = skyline.rute.map(P);
  const paa = (i: number): Punkt => {
    const n = Math.max(0, Math.min(rute.length - 2, Math.floor(i)));
    const f = Math.min(1, Math.max(0, i - n));
    return [rute[n]![0] + (rute[n + 1]![0] - rute[n]![0]) * f, rute[n]![1] + (rute[n + 1]![1] - rute[n]![1]) * f];
  };
  const hoyest = hoyestePunkt(r);
  const klatret = [...rute.slice(0, Math.floor(hoyest.indeks) + 1), paa(hoyest.indeks)];
  linje(c, rute, 'rgba(35,38,43,0.7)', 5, [4, 16]);
  linje(c, klatret, GNEIS, 22);
  linje(c, klatret, KARTLAV, 12);
  const merke = paa(hoyest.indeks);
  const hoyestTekst = t('resultat.moh', { moh: hoyest.moh });

  if (r.utfall === 'topp') {
    linje(c, [[sx, sy], [sx, sy - 120]], GNEIS, 9);
    form(c, [[sx + 4, sy - 120], [sx + 92, sy - 96], [sx + 4, sy - 68]], KARTLAV);
    linje(c, [[sx + 4, sy - 120], [sx + 92, sy - 96], [sx + 4, sy - 68]], GNEIS, 5);
  } else if (r.utfall === 'snudde') {
    // A turn-around sign on the ledge.
    const [x, y] = merke;
    c.beginPath();
    c.arc(x, y, 40, 0, 2 * Math.PI);
    c.fillStyle = KARTLAV;
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = GNEIS;
    c.stroke();
    c.beginPath();
    c.moveTo(x - 14, y + 18);
    c.lineTo(x - 14, y - 6);
    c.arc(x, y - 6, 14, Math.PI, 0);
    c.lineTo(x + 14, y + 6);
    c.lineWidth = 8;
    c.stroke();
    form(c, [[x + 2, y + 4], [x + 26, y + 4], [x + 14, y + 22]], GNEIS);
    skilt(c, hoyestTekst, [x - 12, y], -1, GNEIS, SNO);
  } else {
    const [fx, fy] = merke;
    const [px, ly] = paa(landingsIndeks(r));
    // A short fall would bury the cross and its label in the drift, so the drift then lies off to the right.
    const kort = Math.hypot(px - fx, ly - fy) < 200;
    const lx = kort ? Math.min(B - 160, Math.max(px, fx + 230)) : px;
    // A snowdrift where it ends, with a climber-shaped hole in it: head, arms out, legs apart.
    form(c, [[lx - 140, ly + 46], [lx - 92, ly - 16], [lx - 30, ly - 46], [lx + 48, ly - 34], [lx + 100, ly - 6], [lx + 140, ly + 46]], SNO);
    const hull = '#56616f';
    c.beginPath();
    c.arc(lx, ly - 20, 13, 0, 2 * Math.PI);
    c.fillStyle = hull;
    c.fill();
    linje(c, [[lx - 34, ly - 22], [lx - 14, ly - 2], [lx + 14, ly - 2], [lx + 34, ly - 22]], hull, 13);
    linje(c, [[lx, ly - 2], [lx, ly + 14]], hull, 18);
    linje(c, [[lx - 26, ly + 36], [lx, ly + 14], [lx + 26, ly + 36]], hull, 14);
    for (let i = 0; i < 9; i++) {
      const v = Math.PI * (1.05 + 0.9 * (i / 8));
      const a = 74 + 30 * tilfeldig();
      linje(c, [[lx + Math.cos(v) * a, ly + Math.sin(v) * a], [lx + Math.cos(v) * (a + 26), ly + Math.sin(v) * (a + 26)]], SNO, 7);
    }
    // The drop.
    const bue: Punkt[] = Array.from({ length: 30 }, (_, i) => {
      const u = i / 29;
      const mx = kort ? (fx + lx) / 2 : Math.max(fx, lx) + 190;
      const my = Math.min(fy, ly) - (kort ? 230 : 90);
      return [(1 - u) ** 2 * fx + 2 * u * (1 - u) * mx + u * u * (lx + 14), (1 - u) ** 2 * fy + 2 * u * (1 - u) * my + u * u * (ly - 66)];
    });
    linje(c, bue, GNEIS, 14, [2, 30]);
    linje(c, bue, MORGENRODE, 8, [2, 30]);
    linje(c, [[fx - 22, fy - 22], [fx + 22, fy + 22]], GNEIS, 20);
    linje(c, [[fx + 22, fy - 22], [fx - 22, fy + 22]], GNEIS, 20);
    linje(c, [[fx - 22, fy - 22], [fx + 22, fy + 22]], MORGENRODE, 10);
    linje(c, [[fx + 22, fy - 22], [fx - 22, fy + 22]], MORGENRODE, 10);
    skilt(c, hoyestTekst, merke, -1, GNEIS, SNO);
  }

  // The storm had arrived: snow sideways from the west (the right, seen from the north).
  if (r.vatt) {
    for (let i = 0; i < 260; i++) {
      const x = tilfeldig() * (B + 200);
      const y = tilfeldig() * 960;
      const l = 14 + 46 * tilfeldig();
      linje(c, [[x, y], [x - l, y + l * 0.28]], `rgba(238,242,243,${0.25 + 0.55 * tilfeldig()})`, 2 + 3 * tilfeldig());
    }
  }

  // The name, typeset over the sky.
  c.textAlign = 'center';
  kam(c, fjell, 540 - 100, 36, 200, d.logo);
  skriv(c, 'VENGETIND', 540, 192, 'VUT Bred', 92, B - 96, d.logo);
  skriv(c, 'U T E N   T A U', 540, 240, 'VUT Bred', 38, B - 96, d.logo);
  c.textAlign = 'left';

  // The slab with the result. Its top edge is torn rock, or the lumps of a drift after a fall.
  const kant = 958;
  const rand = terning(7);
  const topp: Punkt[] = [];
  for (let x = 0; x <= B; x += 72) topp.push([x, kant + (r.utfall === 'falt' ? Math.sin(x / 90) * 12 : rand() * 26 - 13)]);
  form(c, [...topp, [B, topp.at(-1)![1]], [B, H], [0, H]], d.plate);

  const X = 68;
  skriv(c, t(`resultat.${r.utfall}`), X, 1030, 'VUT Bred', 52, B - 2 * X, d.tekst);
  const tall = skriv(c, String(r.moh), X - 6, 1186, 'VUT Bred', 176, 760, d.tekst);
  skriv(c, etikett('resultat.moh'), X + tall + 14, 1186, 'VUT Fet', 54, 160, d.tekst);
  if (r.utfall === 'topp') {
    form(c, [[880, 1176], [944, 1076], [968, 1108], [988, 1096], [1024, 1176]], GNEIS);
  }

  const stiltall = t('del.linje3', { stil: r.stil, tak: r.tak, glipp: r.glipp });
  skriv(c, stiltall, X, 1246, 'VUT Fet', 40, B - 2 * X, d.tekst);
  const [aar, mnd, dag] = r.dato.split('-');
  const om = [
    stor(t(`del.tur.${r.modus}`, { turNr: r.turNr ?? '' })),
    `${dag}.${mnd}.${aar}`,
    ...(r.roligTempo ? [t('del.rolig')] : []),
  ].join(' · ');
  skriv(c, om, X, 1288, 'VUT Fet', 30, B - 2 * X, d.dempet);
  linje(c, [[X, 1304], [B - X, 1304]], r.utfall === 'snudde' ? FJORD : d.dempet, 2);
  skriv(c, ADRESSE, X, 1334, 'VUT Fet', 22, 560, d.dempet);
  c.textAlign = 'right';
  skriv(c, t('start.terrengdata'), B - X, 1334, 'VUT Fet', 22, 420, d.dempet);
  c.textAlign = 'left';
}

export const lagDelebilde: LagDelebilde = async (r, skyline) => {
  await lastSkrift();
  const lerret = document.createElement('canvas');
  lerret.width = B;
  lerret.height = H;
  const c = lerret.getContext('2d');
  if (!c) throw new Error('delebilde: ingen 2d');
  tegn(c, r, skyline);
  return new Promise<Blob>((ferdig, feil) =>
    lerret.toBlob((blob) => (blob ? ferdig(blob) : feil(new Error('delebilde: tom blob'))), 'image/png'),
  );
};
