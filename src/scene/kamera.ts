// Camera maths, free of three so it can be tested. Coordinates are scene metres (tilScene): X east, Y up, Z south.
// The camera is looked at through the free rectangle only: `tanV` and `skyv` describe that rectangle.

export type Vek = readonly [number, number, number];

export interface Kamera {
  x: number; y: number; z: number;
  /** Heading: 0 = towards +Z (south), positive turns towards +X (east). */
  retning: number;
  stigning: number;
  /** Half vertical field of view of the free rectangle, as a tangent. */
  tanV: number;
  /** Principal point moved sideways, as a share of the free width (start screen on portrait phones). */
  skyv: number;
}

export interface Landskap {
  /** Terrain height under scene (x, z). */
  bakke(x: number, z: number): number;
  /** Point on the route surface at fractional index 0–300. */
  rute(i: number): Vek;
  topp: Vek;
}

const GRAD = Math.PI / 180;
const klem = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Shortest signed difference b − a. */
export const vinkel = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function mot(fra: Vek, til: Vek): { retning: number; stigning: number } {
  const dx = til[0] - fra[0];
  const dy = til[1] - fra[1];
  const dz = til[2] - fra[2];
  return { retning: Math.atan2(dx, dz), stigning: Math.atan2(dy, Math.hypot(dx, dz)) };
}

/** Normalised position in the free rectangle: x −1 (left) … 1, y −1 (bottom) … 1. null behind the camera. */
export function projiser(k: Kamera, p: Vek, aspekt: number): [number, number] | null {
  const v = [p[0] - k.x, p[1] - k.y, p[2] - k.z] as const;
  const sr = Math.sin(k.retning), cr = Math.cos(k.retning);
  const ss = Math.sin(k.stigning), cs = Math.cos(k.stigning);
  const frem = v[0] * sr * cs + v[1] * ss + v[2] * cr * cs;
  if (frem <= 0) return null;
  const hoyre = -v[0] * cr + v[2] * sr;
  const opp = -v[0] * sr * ss + v[1] * cs - v[2] * cr * ss;
  return [hoyre / (frem * k.tanV * aspekt) - 2 * k.skyv, opp / (frem * k.tanV)];
}

// ---------- Start screen ----------

/** The camera of inputs/terrain/preview_nord.png, in local metres (x, y, moh) turned into scene axes. */
const START_POS: Vek = [-485, 1000, -2820];
const START_MAL: Vek = [65, 1330, -120];
const REF_TAN = Math.tan(19 * GRAD);
const REF_ASPEKT = 760 / 470;
/** Shoulder … right ridge as fractions of the reference width, with a little air. */
const UTSNITT: readonly [number, number] = [0.28, 0.87];

export function startKamera(aspekt: number): Kamera {
  const tilTan = (f: number) => (2 * f - 1) * REF_TAN * REF_ASPEKT;
  const venstre = tilTan(UTSNITT[0]);
  const hoyre = tilTan(UTSNITT[1]);
  const tanV = Math.max(REF_TAN, (hoyre - venstre) / 2 / aspekt);
  const andel = klem((REF_ASPEKT - aspekt) / (REF_ASPEKT - 1), 0, 1);
  const skyv = (andel * (venstre + hoyre)) / 2 / (2 * tanV * aspekt);
  return { x: START_POS[0], y: START_POS[1], z: START_POS[2], ...mot(START_POS, START_MAL), tanV, skyv };
}

// ---------- Terrain checks ----------

const MARGIN = 45;

export const friHoyde = (l: Landskap, p: Vek, margin = MARGIN): boolean => p[1] >= l.bakke(p[0], p[2]) + margin;

/** Is the straight line from `fra` to `til` above the rock? The last stretch next to the target is not counted. */
export function ser(l: Landskap, fra: Vek, til: Vek): boolean {
  const lengde = Math.hypot(til[0] - fra[0], til[1] - fra[1], til[2] - fra[2]);
  const slutt = 1 - klem(35 / lengde, 0.02, 0.5);
  const n = Math.max(8, Math.ceil(lengde / 18));
  for (let i = 1; i <= n; i++) {
    const t = (i / n) * slutt;
    const y = fra[1] + (til[1] - fra[1]) * t;
    if (y < l.bakke(fra[0] + (til[0] - fra[0]) * t, fra[2] + (til[2] - fra[2]) * t) + 3) return false;
  }
  return true;
}

const fraKule = (p: Vek, az: number, el: number, d: number): Vek => [
  p[0] + Math.sin(az) * Math.cos(el) * d,
  p[1] + Math.sin(el) * d,
  p[2] + Math.cos(az) * Math.cos(el) * d,
];

// ---------- Follow path ----------

export interface Sete { az: number; el: number; avstand: number }

const klatrerPunkt = (l: Landskap, i: number): Vek => {
  const p = l.rute(i);
  return [p[0], p[1] + 12, p[2]];
};

/** One seat (direction and distance from the climber) per route point, chosen once. */
export function lagBane(l: Landskap): Sete[] {
  const STEG = 10;
  const noekler: Sete[] = [];
  let forrige: Sete | undefined;
  for (let i = 0; i <= 300; i += STEG) {
    const p = klatrerPunkt(l, i);
    const foran = klatrerPunkt(l, Math.min(300, i + 25));
    // Away from the summit keeps the summit behind the climber, i.e. in frame.
    const basis = i < 297 ? mot(l.topp, p).retning : forrige!.az;
    let beste: Sete | undefined;
    let poeng = Infinity;
    for (const avvik of [-80, -60, -42, -25, -10, 10, 25, 42, 60, 80]) {
      for (const el of [10, 17, 24, 32, 42, 54]) {
        for (const avstand of [300, 420, 560]) {
          const s: Sete = { az: basis + avvik * GRAD, el: el * GRAD, avstand };
          const c = fraKule(p, s.az, s.el, s.avstand);
          let q = Math.abs(avvik) / 55 + Math.abs(el - 18) / 30 + Math.abs(avstand - 400) / 400;
          if (forrige) {
            q += Math.abs(vinkel(forrige.az, s.az)) / (22 * GRAD)
              + Math.abs(s.el - forrige.el) / (30 * GRAD) + Math.abs(avstand - forrige.avstand) / 300;
          }
          if (q >= poeng) continue;
          if (!friHoyde(l, c)) q += 100;
          else if (!ser(l, c, p)) q += 50;
          if (q >= poeng) continue;
          if (!ser(l, c, foran)) q += 2;
          if (!ser(l, c, l.topp)) q += 3;
          if (q < poeng) {
            poeng = q;
            beste = s;
          }
        }
      }
    }
    forrige = beste!;
    noekler.push(beste!);
  }

  const raa: Sete[] = [];
  for (let i = 0; i <= 300; i++) {
    const k = Math.min(noekler.length - 2, Math.floor(i / STEG));
    const a = noekler[k]!;
    const b = noekler[k + 1]!;
    const f = i / STEG - k;
    raa.push({
      az: a.az + vinkel(a.az, b.az) * f,
      el: a.el + (b.el - a.el) * f,
      avstand: a.avstand + (b.avstand - a.avstand) * f,
    });
  }
  const glatt = raa.map((s, i) => {
    let az = 0, el = 0, avstand = 0, n = 0;
    for (let j = Math.max(0, i - 6); j <= Math.min(300, i + 6); j++, n++) {
      az += vinkel(s.az, raa[j]!.az);
      el += raa[j]!.el;
      avstand += raa[j]!.avstand;
    }
    return { az: s.az + az / n, el: el / n, avstand: avstand / n };
  });
  // Smoothing may have pushed a seat behind a rib: lift those until they see again.
  const loft = glatt.map((s, i) => {
    const p = klatrerPunkt(l, i);
    let el = s.el;
    while (el < 75 * GRAD) {
      const c = fraKule(p, s.az, el, s.avstand);
      if (friHoyde(l, c) && ser(l, c, p)) break;
      el += 3 * GRAD;
    }
    return el - s.el;
  });
  return glatt.map((s, i) => {
    let maks = 0;
    for (let j = Math.max(0, i - 8); j <= Math.min(300, i + 8); j++) {
      maks = Math.max(maks, loft[j]! * (1 - Math.abs(i - j) / 10));
    }
    return { az: s.az, el: s.el + maks, avstand: s.avstand };
  });
}

function seteVed(bane: readonly Sete[], i: number): Sete {
  const k = klem(Math.floor(i), 0, 299);
  const f = klem(i - k, 0, 1);
  const a = bane[k]!;
  const b = bane[k + 1]!;
  return {
    az: a.az + vinkel(a.az, b.az) * f,
    el: a.el + (b.el - a.el) * f,
    avstand: a.avstand + (b.avstand - a.avstand) * f,
  };
}

// ---------- Framing ----------

/**
 * Turn a camera at `c` so that `klatrer`, the way ahead and, when there is room, `mal` are all in the free
 * rectangle. When they don't fit, the climber wins.
 */
export function ramInn(
  c: Vek, klatrer: Vek, foran: Vek, mal: Vek, aspekt: number, minGrader = 40, maksGrader = 66,
): Kamera {
  const p = mot(c, klatrer);
  const rel = (q: Vek) => {
    const r = mot(c, q);
    return { retning: vinkel(p.retning, r.retning), stigning: r.stigning };
  };
  const a = rel(foran);
  const m = rel(mal);
  const tanMin = Math.tan((minGrader / 2) * GRAD);
  const tanMaks = Math.tan((maksGrader / 2) * GRAD);
  const trengs = (dr: number, ds: number) =>
    Math.max(Math.tan(Math.min(1.4, ds / 2)) / 0.68, Math.tan(Math.min(1.4, dr / 2)) / (0.75 * aspekt));

  const retninger = [0, a.retning, m.retning];
  const stigninger = [p.stigning, a.stigning, m.stigning];
  const rMin = Math.min(...retninger), rMaks = Math.max(...retninger);
  const sMin = Math.min(...stigninger), sMaks = Math.max(...stigninger);
  const alt = trengs(rMaks - rMin, sMaks - sMin);
  let tanV: number;
  let dr: number;
  let stigning: number;
  if (alt <= tanMaks) {
    tanV = Math.max(alt, tanMin);
    dr = (rMin + rMaks) / 2;
    stigning = (sMin + sMaks) / 2;
  } else {
    tanV = klem(trengs(Math.abs(a.retning), Math.abs(a.stigning - p.stigning)), tanMin, tanMaks);
    const halvV = Math.atan(tanV);
    const halvH = Math.atan(tanV * aspekt);
    dr = klem((a.retning + m.retning) / 2, -0.6 * halvH, 0.6 * halvH);
    stigning = klem((a.stigning + m.stigning) / 2, p.stigning - 0.15 * halvV, p.stigning + 0.66 * halvV);
  }
  return { x: c[0], y: c[1], z: c[2], retning: p.retning + dr, stigning, tanV, skyv: 0 };
}

export function folgKamera(l: Landskap, bane: readonly Sete[], i: number, aspekt: number): Kamera {
  const s = seteVed(bane, i);
  const p = klatrerPunkt(l, i);
  const c = fraKule(p, s.az, s.el, s.avstand);
  return ramInn(c, p, klatrerPunkt(l, Math.min(300, i + 25)), l.topp, aspekt);
}

/** Lift the elevation until the camera is out of the rock and sees what it should. */
function finnSted(l: Landskap, sentrum: Vek, az: number, el: number, d: number, sikt: readonly Vek[]): Vek {
  for (; el < 70 * GRAD; el += 4 * GRAD) {
    const c = fraKule(sentrum, az, el, d);
    if (friHoyde(l, c, 80) && sikt.every((p) => ser(l, c, p))) return c;
  }
  return fraKule(sentrum, az, 70 * GRAD, d);
}

/** Wide shots move in when the free area is low, so the climber doesn't shrink to a dot. */
export const naerhet = (flateHoyde: number): number => klem(flateHoyde / 460, 0.52, 1);

/** Wide shot from a ledge: the climber, the summit and the way up. */
export function vidKamera(l: Landskap, bane: readonly Sete[], i: number, aspekt: number, naer = 1): Kamera {
  const s = seteVed(bane, i);
  const p = klatrerPunkt(l, i);
  const c = finnSted(l, p, s.az, Math.max(s.el, 15 * GRAD), 1250 * naer, [p, l.topp]);
  return ramInn(c, p, klatrerPunkt(l, Math.min(300, i + 60)), l.topp, aspekt, 42, 66);
}

/** Swing out after a fall: both where it happened and where it ended. */
export function fallKamera(
  l: Landskap, bane: readonly Sete[], fra: number, til: number, aspekt: number, naer = 1,
): Kamera {
  const s = seteVed(bane, til);
  const slutt = klatrerPunkt(l, til);
  const start = klatrerPunkt(l, fra);
  const c = finnSted(l, slutt, s.az + 32 * GRAD, Math.max(s.el, 20 * GRAD), 1150 * naer, [slutt, start]);
  return ramInn(c, slutt, start, l.topp, aspekt, 46, 68);
}

/** The look-around: circle the summit and look out over it. `rundt` is radians travelled. */
export function toppKamera(l: Landskap, bane: readonly Sete[], rundt: number): Kamera {
  const az = seteVed(bane, 300).az + rundt;
  const c = fraKule(l.topp, az, 24 * GRAD, 380);
  return {
    x: c[0], y: c[1], z: c[2], retning: mot(c, l.topp).retning, stigning: -12 * GRAD,
    tanV: Math.tan(25 * GRAD), skyv: 0,
  };
}

export function bland(a: Kamera, b: Kamera, e: number): Kamera {
  const m = (x: number, y: number) => x + (y - x) * e;
  return {
    x: m(a.x, b.x), y: m(a.y, b.y), z: m(a.z, b.z),
    retning: a.retning + vinkel(a.retning, b.retning) * e,
    stigning: m(a.stigning, b.stigning),
    tanV: m(a.tanV, b.tanV),
    skyv: m(a.skyv, b.skyv),
  };
}
