// Low-poly climbers built from boxes, cylinders and icosahedra. 1 unit = the climber's height, feet at the origin,
// facing −Z. One merged mesh per joint plus a dark back-face shell, so the silhouette holds at 40 px.
// All four share one skeleton, so every pose works for every climber. Only the parts differ.
import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, IcosahedronGeometry,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, Vector3, type Material,
} from 'three';
import type { Figur } from '../contracts';
import type { Lem, Positur } from './positurer';

type Tre = readonly [number, number, number];
export interface Del { g: BufferGeometry; f: number; p?: Tre; r?: Tre; utenKant?: boolean }

const KANT = 0.014;

/** Merges parts into one vertex-coloured geometry and one slightly larger shell for the outline. */
export function form(deler: readonly Del[]): { geo: BufferGeometry; kant: BufferGeometry } {
  const pos: number[] = [];
  const farge: number[] = [];
  const kant: number[] = [];
  const str = new Vector3();
  const midt = new Vector3();
  const c = new Color();
  for (const d of deler) {
    const g = d.g.index ? d.g.toNonIndexed() : d.g.clone();
    g.computeBoundingBox();
    g.boundingBox!.getSize(str);
    g.boundingBox!.getCenter(midt);
    const skall = g.clone();
    skall.translate(-midt.x, -midt.y, -midt.z);
    skall.scale(1 + (2 * KANT) / (str.x || 1), 1 + (2 * KANT) / (str.y || 1), 1 + (2 * KANT) / (str.z || 1));
    skall.translate(midt.x, midt.y, midt.z);
    for (const x of [g, skall]) {
      if (d.r) {
        x.rotateX(d.r[0]);
        x.rotateY(d.r[1]);
        x.rotateZ(d.r[2]);
      }
      if (d.p) x.translate(...d.p);
    }
    const a = g.getAttribute('position');
    c.set(d.f);
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i));
      farge.push(c.r, c.g, c.b);
    }
    if (!d.utenKant) {
      const k = skall.getAttribute('position');
      for (let i = 0; i < k.count; i++) kant.push(k.getX(i), k.getY(i), k.getZ(i));
    }
    g.dispose();
    skall.dispose();
    d.g.dispose();
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(farge), 3));
  geo.computeVertexNormals();
  const ytre = new BufferGeometry();
  ytre.setAttribute('position', new BufferAttribute(new Float32Array(kant), 3));
  return { geo, kant: ytre };
}

export const boks = (b: number, h: number, d: number) => new BoxGeometry(b, h, d);
export const sylinder = (topp: number, bunn: number, h: number, sider = 6) => new CylinderGeometry(topp, bunn, h, sider);
export const kule = (r: number, n = 0) => new IcosahedronGeometry(r, n);

const HUD = 0xe7b694;
const STOVEL = 0x1b1e23;
const HVIT = 0xeef2f3;
const GRA = 0xd5dade;
const MORK = 0x23262b;
const LAV = 0xc9d63f;

/** What differs between the climbers. `s` is +1 for the right side. */
interface Drakt {
  skulderX: number;
  hofte(): Del[];
  overkropp(): Del[];
  hode(): Del[];
  overarm(s: 1 | -1): Del[];
  underarm(s: 1 | -1): Del[];
  lar(s: 1 | -1): Del[];
  legg(s: 1 | -1): Del[];
}

const ansikt = (): Del[] => [
  { g: kule(0.082, 1), f: HUD, p: [0, 0.06, 0] },
  { g: boks(0.018, 0.022, 0.02), f: STOVEL, p: [-0.03, 0.065, -0.078], utenKant: true },
  { g: boks(0.018, 0.022, 0.02), f: STOVEL, p: [0.03, 0.065, -0.078], utenKant: true },
  { g: boks(0.028, 0.026, 0.035), f: HUD, p: [0, 0.042, -0.085], utenKant: true },
];

/** Upper arm and forearm with a big mitten and a thumb. */
const vott = (s: 1 | -1, farge: number): Del[] => [
  { g: kule(0.068), f: farge, p: [0, -0.19, 0] },
  { g: kule(0.03), f: farge, p: [-s * 0.055, -0.175, 0] },
];

// Pudder-Pål: floppy beanie with a big bobble, goggles, baggy ski pants, oversized jacket, tape on everything.
const JAKKE = 0xd98e3a;
const JAKKE_MORK = 0xb26f2b;
const BUKSE = 0x2e6674;

const PAL: Drakt = {
  skulderX: 0.145,
  hofte: () => [{ g: boks(0.2, 0.1, 0.13), f: BUKSE }],
  overkropp: () => [
    { g: sylinder(0.15, 0.135, 0.29), f: JAKKE, p: [0, 0.175, 0] },
    { g: sylinder(0.147, 0.147, 0.055), f: JAKKE_MORK, p: [0, 0.045, 0] },
    { g: boks(0.17, 0.06, 0.15), f: JAKKE_MORK, p: [0, 0.32, 0] },
    // Tape, mostly on the back since that is what we see.
    { g: boks(0.09, 0.028, 0.02), f: GRA, p: [0.045, 0.215, 0.13], r: [0, 0, 0.5], utenKant: true },
    { g: boks(0.09, 0.028, 0.02), f: GRA, p: [0.045, 0.215, 0.132], r: [0, 0, -0.6], utenKant: true },
    { g: boks(0.075, 0.025, 0.02), f: GRA, p: [-0.06, 0.11, 0.128], r: [0, 0, -0.2], utenKant: true },
  ],
  hode: () => [
    ...ansikt(),
    // Unwashed ski hair: tells back from front.
    { g: kule(0.078), f: 0xc79a4b, p: [0, 0.058, 0.026] },
    { g: sylinder(0.093, 0.096, 0.045, 7), f: LAV, p: [0, 0.11, 0] },
    { g: sylinder(0.06, 0.09, 0.07, 7), f: MORK, p: [0, 0.165, 0.005] },
    // The floppy tip.
    { g: sylinder(0.022, 0.058, 0.09, 6), f: MORK, p: [0.04, 0.215, 0.015], r: [0, 0, -0.85] },
    { g: kule(0.045), f: LAV, p: [0.092, 0.222, 0.018] },
    { g: boks(0.12, 0.035, 0.03), f: 0xf2a7a0, p: [0, 0.112, -0.09] },
    { g: boks(0.19, 0.018, 0.175), f: GRA, p: [0, 0.112, 0.004], utenKant: true },
  ],
  overarm: (s) => [
    { g: sylinder(0.052, 0.045, 0.19), f: JAKKE, p: [0, -0.08, 0] },
    ...(s < 0 ? [{ g: boks(0.11, 0.032, 0.11), f: GRA, p: [0, -0.15, 0], utenKant: true } as Del] : []),
  ],
  underarm: (s) => [
    { g: sylinder(0.04, 0.05, 0.14), f: JAKKE, p: [0, -0.06, 0] },
    { g: sylinder(0.044, 0.044, 0.028), f: MORK, p: [0, -0.135, 0] },
    ...vott(s, LAV),
  ],
  lar: () => [{ g: sylinder(0.062, 0.058, 0.21), f: BUKSE, p: [0, -0.09, 0] }],
  legg: (s) => [
    // Baggy ski pants flare out over the boot.
    { g: sylinder(0.058, 0.076, 0.15), f: BUKSE, p: [0, -0.07, 0] },
    { g: boks(0.095, 0.065, 0.14), f: STOVEL, p: [0, -0.173, -0.02] },
    ...(s > 0 ? [{ g: boks(0.13, 0.038, 0.13), f: GRA, p: [0, -0.012, 0], utenKant: true } as Del] : []),
  ],
};

// Benk-Bendik: an enormous V of a back, thick bare arms, stringer, shorts, thin legs, chalk bag, cap backwards.
const STRINGER = 0x2fa7b5;
const SHORTS = 0x2b2e35;

const BENDIK: Drakt = {
  skulderX: 0.19,
  hofte: () => [
    { g: boks(0.17, 0.1, 0.12), f: SHORTS },
    { g: sylinder(0.055, 0.05, 0.09, 7), f: MORK, p: [0, -0.01, 0.11] },
    { g: sylinder(0.06, 0.06, 0.02, 7), f: HVIT, p: [0, 0.04, 0.11] },
  ],
  overkropp: () => [
    { g: sylinder(0.21, 0.092, 0.29).scale(1, 1, 0.62), f: HUD, p: [0, 0.175, 0] },
    // The stringer: a narrow strip, so the back shows on both sides of it.
    { g: sylinder(0.11, 0.1, 0.15).scale(1, 1, 0.72), f: STRINGER, p: [0, 0.095, 0] },
    { g: boks(0.065, 0.16, 0.02), f: STRINGER, p: [0, 0.235, 0.105], r: [0.25, 0, 0], utenKant: true },
    { g: sylinder(0.055, 0.12, 0.07).scale(1, 1, 0.8), f: HUD, p: [0, 0.34, 0] },
    { g: kule(0.082), f: HUD, p: [-0.175, 0.28, 0] },
    { g: kule(0.082), f: HUD, p: [0.175, 0.28, 0] },
  ],
  hode: () => [
    { g: kule(0.07, 1), f: HUD, p: [0, 0.065, 0] },
    { g: boks(0.018, 0.02, 0.02), f: STOVEL, p: [-0.026, 0.07, -0.066], utenKant: true },
    { g: boks(0.018, 0.02, 0.02), f: STOVEL, p: [0.026, 0.07, -0.066], utenKant: true },
    { g: sylinder(0.052, 0.076, 0.045, 7), f: HVIT, p: [0, 0.125, 0] },
    { g: boks(0.08, 0.018, 0.07), f: HVIT, p: [0, 0.11, 0.09] },
  ],
  overarm: () => [
    { g: sylinder(0.07, 0.048, 0.19), f: HUD, p: [0, -0.08, 0] },
    { g: kule(0.068), f: HUD, p: [0, -0.075, -0.012] },
  ],
  underarm: (s) => [
    { g: sylinder(0.064, 0.038, 0.15), f: HUD, p: [0, -0.065, 0] },
    { g: sylinder(0.043, 0.043, 0.03), f: MORK, p: [0, -0.135, 0] },
    ...vott(s, HVIT),
  ],
  lar: () => [
    { g: sylinder(0.055, 0.05, 0.12), f: SHORTS, p: [0, -0.045, 0] },
    { g: sylinder(0.038, 0.032, 0.1), f: HUD, p: [0, -0.145, 0] },
  ],
  legg: () => [
    { g: sylinder(0.036, 0.03, 0.11), f: HUD, p: [0, -0.045, 0] },
    { g: sylinder(0.038, 0.038, 0.05), f: HVIT, p: [0, -0.12, 0] },
    { g: boks(0.105, 0.075, 0.15), f: HVIT, p: [0, -0.168, -0.022] },
  ],
};

// Skrog-Sunniva: one-colour boiler suit, big yellow helmet with ear defenders, and the slide rule on her harness.
const KJELEDRESS = 0x2f66c4;
const KJELEDRESS_MORK = 0x244f9a;
const HJELM = 0xf4c521;

const SUNNIVA: Drakt = {
  skulderX: 0.14,
  hofte: () => [
    { g: boks(0.18, 0.11, 0.12), f: KJELEDRESS },
    // Harness.
    { g: boks(0.2, 0.035, 0.14), f: MORK, p: [0, 0.045, 0] },
    // The slide rule: a long pale stick well outside the silhouette, with its slider and marks.
    { g: boks(0.038, 0.34, 0.022), f: HVIT, p: [0.165, -0.06, 0.12], r: [0, 0, 0.75] },
    { g: boks(0.05, 0.05, 0.03), f: MORK, p: [0.16, -0.055, 0.122], r: [0, 0, 0.75], utenKant: true },
    { g: boks(0.008, 0.28, 0.026), f: MORK, p: [0.165, -0.06, 0.121], r: [0, 0, 0.75], utenKant: true },
  ],
  overkropp: () => [
    { g: sylinder(0.128, 0.11, 0.29).scale(1, 1, 0.82), f: KJELEDRESS, p: [0, 0.175, 0] },
    { g: boks(0.14, 0.05, 0.13), f: KJELEDRESS_MORK, p: [0, 0.32, 0] },
    // Reflective band across the back.
    { g: sylinder(0.129, 0.127, 0.03).scale(1, 1, 0.84), f: GRA, p: [0, 0.19, 0], utenKant: true },
  ],
  hode: () => [
    ...ansikt(),
    { g: sylinder(0.128, 0.132, 0.022, 8), f: HJELM, p: [0, 0.102, 0] },
    { g: kule(0.112, 1).scale(1, 0.85, 1), f: HJELM, p: [0, 0.125, 0.004] },
    { g: boks(0.035, 0.085, 0.07), f: MORK, p: [-0.108, 0.062, 0.005] },
    { g: boks(0.035, 0.085, 0.07), f: MORK, p: [0.108, 0.062, 0.005] },
    // Ponytail.
    { g: sylinder(0.035, 0.014, 0.13, 6), f: 0x7a3f23, p: [0, 0.02, 0.11], r: [-0.5, 0, 0] },
  ],
  overarm: () => [{ g: sylinder(0.05, 0.042, 0.19), f: KJELEDRESS, p: [0, -0.08, 0] }],
  // Sleeves rolled up, work gloves.
  underarm: (s) => [
    { g: sylinder(0.052, 0.052, 0.035), f: KJELEDRESS_MORK, p: [0, -0.015, 0] },
    { g: sylinder(0.036, 0.03, 0.13), f: HUD, p: [0, -0.085, 0] },
    ...vott(s, 0xe8742c),
  ],
  lar: () => [{ g: sylinder(0.056, 0.048, 0.21), f: KJELEDRESS, p: [0, -0.09, 0] }],
  legg: () => [
    { g: sylinder(0.048, 0.044, 0.15), f: KJELEDRESS, p: [0, -0.07, 0] },
    { g: boks(0.09, 0.07, 0.135), f: STOVEL, p: [0, -0.171, -0.018] },
  ],
};

// Tante Turid: A-line anorak, rucksack with a thermos, grey bun, breeches and long knitted socks.
const ANORAKK = 0xc0557f;
const ANORAKK_MORK = 0x96406a;
const STRIKK = 0xf0e8d8;
const NIKKERS = 0x3a404b;
const STAL = 0xcfd5db;

const TURID: Drakt = {
  skulderX: 0.135,
  hofte: () => [{ g: boks(0.19, 0.09, 0.13), f: NIKKERS }],
  overkropp: () => [
    { g: sylinder(0.095, 0.205, 0.37, 7).scale(1, 1, 0.8), f: ANORAKK, p: [0, 0.135, 0] },
    { g: sylinder(0.21, 0.212, 0.028, 7).scale(1, 1, 0.8), f: ANORAKK_MORK, p: [0, -0.045, 0] },
    { g: kule(0.075).scale(1.2, 0.8, 0.8), f: ANORAKK_MORK, p: [0, 0.315, 0.075] },
    // Rucksack and thermos: on the back, the side we see while she climbs.
    { g: boks(0.18, 0.19, 0.11), f: 0x52704a, p: [0, 0.15, 0.185] },
    { g: boks(0.19, 0.06, 0.12), f: 0x3f5839, p: [0, 0.245, 0.19] },
    { g: sylinder(0.038, 0.038, 0.19, 7), f: STAL, p: [0.125, 0.27, 0.17], r: [0, 0, -0.18] },
    { g: sylinder(0.026, 0.03, 0.045, 7), f: MORK, p: [0.146, 0.385, 0.17], r: [0, 0, -0.18] },
  ],
  hode: () => [
    ...ansikt(),
    { g: kule(0.086), f: GRA, p: [0, 0.074, 0.022] },
    { g: kule(0.048), f: GRA, p: [0, 0.158, 0.038] },
    { g: sylinder(0.09, 0.092, 0.028, 7), f: 0x1f5f6b, p: [0, 0.108, 0.002] },
  ],
  overarm: () => [{ g: sylinder(0.05, 0.044, 0.19), f: ANORAKK, p: [0, -0.08, 0] }],
  underarm: (s) => [
    { g: sylinder(0.04, 0.047, 0.14), f: ANORAKK, p: [0, -0.06, 0] },
    { g: sylinder(0.045, 0.045, 0.035), f: STRIKK, p: [0, -0.135, 0] },
    ...vott(s, STRIKK),
  ],
  lar: () => [{ g: sylinder(0.064, 0.052, 0.2), f: NIKKERS, p: [0, -0.085, 0] }],
  legg: () => [
    { g: sylinder(0.043, 0.038, 0.13), f: STRIKK, p: [0, -0.075, 0] },
    { g: sylinder(0.049, 0.049, 0.03), f: ANORAKK, p: [0, -0.02, 0] },
    { g: boks(0.09, 0.075, 0.14), f: 0x6b4630, p: [0, -0.168, -0.02] },
  ],
};

const DRAKTER: Record<Figur, Drakt> = { pal: PAL, bendik: BENDIK, sunniva: SUNNIVA, turid: TURID };

const HOFTE_Y = 0.41;
/** Pivot for whole-body turns and tumbles. */
export const MIDJE = 0.5;

export interface Figur3d {
  figur: Figur;
  gruppe: Group;
  /** Applies a pose. */
  settPositur(p: Positur): void;
  /** 0 = fresh, 1 = the forearms are cooked. */
  settPumpefarge(k: number): void;
  avslutt(): void;
}

/** `kaffe` puts a thermos cup in the right hand, for the guest who has time for that sort of thing. */
export function lagKlatrer(figur: Figur, kaffe = false): Figur3d {
  const drakt = DRAKTER[figur];
  const stoff = new MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x1c1c1c });
  const underarmStoff = stoff.clone();
  const kantStoff = new MeshBasicMaterial({ color: 0x15171b, side: BackSide });
  const materialer: Material[] = [stoff, underarmStoff, kantStoff];
  const geometrier: BufferGeometry[] = [];

  const ledd = (forelder: Group, p: Tre, deler: readonly Del[], materiale = stoff): Group => {
    const g = new Group();
    g.position.set(...p);
    const f = form(deler);
    geometrier.push(f.geo, f.kant);
    g.add(new Mesh(f.geo, materiale), new Mesh(f.kant, kantStoff));
    forelder.add(g);
    return g;
  };

  const gruppe = new Group();
  gruppe.name = `klatrer-${figur}`;
  gruppe.rotation.order = 'YXZ';
  const indre = new Group();
  indre.position.y = -MIDJE;
  gruppe.add(indre);

  const hofte = ledd(indre, [0, HOFTE_Y, 0], drakt.hofte());
  const overkropp = ledd(hofte, [0, 0, 0], drakt.overkropp());
  const hode = ledd(overkropp, [0, 0.34, 0], drakt.hode());

  const arm = (s: 1 | -1) => {
    const skulder = ledd(overkropp, [s * drakt.skulderX, 0.275, 0], drakt.overarm(s));
    const albue = ledd(skulder, [0, -0.17, 0], drakt.underarm(s), underarmStoff);
    return { skulder, albue };
  };
  const bein = (s: 1 | -1) => {
    const lar = ledd(hofte, [s * 0.065, -0.02, 0], drakt.lar(s));
    const kne = ledd(lar, [0, -0.185, 0], drakt.legg(s));
    return { lar, kne };
  };

  const armH = arm(1);
  const armV = arm(-1);
  const beinH = bein(1);
  const beinV = bein(-1);

  if (kaffe) {
    ledd(armH.albue, [0, -0.19, -0.075], [
      { g: sylinder(0.04, 0.032, 0.075, 7), f: 0x1f5f6b },
      { g: sylinder(0.032, 0.032, 0.01, 7), f: 0x4a2c1a, p: [0, 0.04, 0], utenKant: true },
    ]);
  }

  const settArm = (a: typeof armH, s: number, v: Lem) => {
    a.skulder.rotation.set(v[1], 0, s * v[0]);
    a.albue.rotation.set(v[3], 0, s * v[2]);
  };
  const settBein = (b: typeof beinH, s: number, v: Lem) => {
    b.lar.rotation.set(v[1], 0, s * v[0]);
    b.kne.rotation.set(v[3], 0, s * v[2]);
  };

  return {
    figur,
    gruppe,
    settPositur(p) {
      const k = p.kropp;
      gruppe.position.set(k[0], MIDJE + k[1], k[2]);
      gruppe.rotation.set(k[4], k[3], k[5]);
      overkropp.rotation.set(-p.rygg[0], 0, p.rygg[1]);
      hode.rotation.set(p.rygg[2], 0, p.rygg[3]);
      settArm(armH, 1, p.armH);
      settArm(armV, -1, p.armV);
      settBein(beinH, 1, p.beinH);
      settBein(beinV, -1, p.beinV);
    },
    settPumpefarge(k) {
      underarmStoff.color.setRGB(1, 1 - 0.82 * k, 1 - 0.85 * k);
    },
    avslutt() {
      gruppe.removeFromParent();
      for (const g of geometrier) g.dispose();
      for (const m of materialer) m.dispose();
    },
  };
}
