// Low-poly climber built from boxes, cylinders and icosahedra. 1 unit = the climber's height, feet at the origin,
// facing −Z. One merged mesh per joint plus a dark back-face shell, so the silhouette holds at 40 px.
import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, IcosahedronGeometry,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, Vector3, type Material,
} from 'three';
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

const boks = (b: number, h: number, d: number) => new BoxGeometry(b, h, d);
const sylinder = (topp: number, bunn: number, h: number, sider = 6) => new CylinderGeometry(topp, bunn, h, sider);
const kule = (r: number, n = 0) => new IcosahedronGeometry(r, n);

// Pudder-Pål: floppy beanie with a big bobble, goggles, baggy ski pants, oversized jacket, tape on everything.
const JAKKE = 0xd98e3a;
const JAKKE_MORK = 0xb26f2b;
const BUKSE = 0x2e6674;
const LUE = 0x23262b;
const VOTT = 0xc9d63f;
const HUD = 0xe7b694;
const STOVEL = 0x1b1e23;
const TEIP = 0xd5dade;
const HAR = 0xc79a4b;

const HOFTE_Y = 0.41;
/** Pivot for whole-body turns and tumbles. */
export const MIDJE = 0.5;

export interface Figur3d {
  gruppe: Group;
  /** Applies a pose. `skjelv` adds the pump shake on top. */
  settPositur(p: Positur): void;
  /** 0 = fresh, 1 = the forearms are cooked. */
  settPumpefarge(k: number): void;
  avslutt(): void;
}

export function lagPal(): Figur3d {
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
  gruppe.name = 'klatrer-pal';
  gruppe.rotation.order = 'YXZ';
  const indre = new Group();
  indre.position.y = -MIDJE;
  gruppe.add(indre);

  const hofte = ledd(indre, [0, HOFTE_Y, 0], [
    { g: boks(0.2, 0.1, 0.13), f: BUKSE, p: [0, 0.0, 0] },
  ]);
  const overkropp = ledd(hofte, [0, 0, 0], [
    { g: sylinder(0.15, 0.135, 0.29), f: JAKKE, p: [0, 0.175, 0] },
    { g: sylinder(0.147, 0.147, 0.055), f: JAKKE_MORK, p: [0, 0.045, 0] },
    { g: boks(0.17, 0.06, 0.15), f: JAKKE_MORK, p: [0, 0.32, 0] },
    // Tape, mostly on the back since that is what we see.
    { g: boks(0.09, 0.028, 0.02), f: TEIP, p: [0.045, 0.215, 0.13], r: [0, 0, 0.5], utenKant: true },
    { g: boks(0.09, 0.028, 0.02), f: TEIP, p: [0.045, 0.215, 0.132], r: [0, 0, -0.6], utenKant: true },
    { g: boks(0.075, 0.025, 0.02), f: TEIP, p: [-0.06, 0.11, 0.128], r: [0, 0, -0.2], utenKant: true },
  ]);

  const hode = ledd(overkropp, [0, 0.34, 0], [
    { g: kule(0.082, 1), f: HUD, p: [0, 0.06, 0] },
    // Unwashed ski hair: tells back from front.
    { g: kule(0.078), f: HAR, p: [0, 0.058, 0.026] },
    { g: boks(0.018, 0.022, 0.02), f: STOVEL, p: [-0.03, 0.065, -0.078], utenKant: true },
    { g: boks(0.018, 0.022, 0.02), f: STOVEL, p: [0.03, 0.065, -0.078], utenKant: true },
    { g: boks(0.028, 0.026, 0.035), f: HUD, p: [0, 0.042, -0.085], utenKant: true },
    { g: sylinder(0.093, 0.096, 0.045, 7), f: VOTT, p: [0, 0.11, 0] },
    { g: sylinder(0.06, 0.09, 0.07, 7), f: LUE, p: [0, 0.165, 0.005] },
    // The floppy tip.
    { g: sylinder(0.022, 0.058, 0.09, 6), f: LUE, p: [0.04, 0.215, 0.015], r: [0, 0, -0.85] },
    { g: kule(0.045), f: VOTT, p: [0.092, 0.222, 0.018] },
    { g: boks(0.12, 0.035, 0.03), f: 0xf2a7a0, p: [0, 0.112, -0.09] },
    { g: boks(0.19, 0.018, 0.175), f: TEIP, p: [0, 0.112, 0.004], utenKant: true },
  ]);

  const arm = (s: 1 | -1) => {
    const skulder = ledd(overkropp, [s * 0.145, 0.275, 0], [
      { g: sylinder(0.052, 0.045, 0.19), f: JAKKE, p: [0, -0.08, 0] },
      ...(s < 0 ? [{ g: boks(0.11, 0.032, 0.11), f: TEIP, p: [0, -0.15, 0], utenKant: true } as Del] : []),
    ]);
    const albue = ledd(skulder, [0, -0.17, 0], [
      { g: sylinder(0.04, 0.05, 0.14), f: JAKKE, p: [0, -0.06, 0] },
      { g: sylinder(0.044, 0.044, 0.028), f: LUE, p: [0, -0.135, 0] },
      { g: kule(0.068), f: VOTT, p: [0, -0.19, 0] },
      { g: kule(0.03), f: VOTT, p: [-s * 0.055, -0.175, 0] },
    ], underarmStoff);
    return { skulder, albue };
  };

  const bein = (s: 1 | -1) => {
    const lar = ledd(hofte, [s * 0.065, -0.02, 0], [
      { g: sylinder(0.062, 0.058, 0.21), f: BUKSE, p: [0, -0.09, 0] },
    ]);
    const kne = ledd(lar, [0, -0.185, 0], [
      // Baggy ski pants flare out over the boot.
      { g: sylinder(0.058, 0.076, 0.15), f: BUKSE, p: [0, -0.07, 0] },
      { g: boks(0.095, 0.065, 0.14), f: STOVEL, p: [0, -0.173, -0.02] },
      ...(s > 0 ? [{ g: boks(0.13, 0.038, 0.13), f: TEIP, p: [0, -0.012, 0], utenKant: true } as Del] : []),
    ]);
    return { lar, kne };
  };

  const armH = arm(1);
  const armV = arm(-1);
  const beinH = bein(1);
  const beinV = bein(-1);

  const settArm = (a: typeof armH, s: number, v: Lem) => {
    a.skulder.rotation.set(v[1], 0, s * v[0]);
    a.albue.rotation.set(v[3], 0, s * v[2]);
  };
  const settBein = (b: typeof beinH, s: number, v: Lem) => {
    b.lar.rotation.set(v[1], 0, s * v[0]);
    b.kne.rotation.set(v[3], 0, s * v[2]);
  };

  return {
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
