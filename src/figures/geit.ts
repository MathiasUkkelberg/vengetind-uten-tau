// Geita Gunnvor. 1 unit = the climber's height; her hooves are at the origin, bunched on a spike of gneiss
// where nobody could stand. She faces −Z, and she does not say anything.
import { BackSide, ConeGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, type BufferGeometry } from 'three';
import { boks, form, kule, sylinder, type Del } from './modell';

const PELS = 0xe9e3d3;
const FLEKK = 0x6b4b36;
const HORN = 0x8d8578;
const KLOV = 0x23262b;

export interface Geit {
  gruppe: Group;
  /** `vri` turns the head (+ = to her left), `ned` lowers the nose, both in radians. */
  settHode(vri: number, ned: number): void;
  avslutt(): void;
}

export function lagGeit(): Geit {
  const stoff = new MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x1c1c1c });
  const kantStoff = new MeshBasicMaterial({ color: 0x15171b, side: BackSide });
  const geometrier: BufferGeometry[] = [];
  const del = (forelder: Group, deler: readonly Del[]): Group => {
    const g = new Group();
    const f = form(deler);
    geometrier.push(f.geo, f.kant);
    g.add(new Mesh(f.geo, stoff), new Mesh(f.kant, kantStoff));
    forelder.add(g);
    return g;
  };

  const gruppe = new Group();
  gruppe.name = 'gunnvor';

  // Four legs that meet in almost one point.
  const ben = (x: number, z: number): Del => ({
    g: sylinder(0.034, 0.022, 0.31, 5), f: PELS, p: [x * 0.55, 0.155, z * 0.6], r: [-z * 0.95, 0, x * 1.1],
  });
  del(gruppe, [
    ben(-0.09, -0.19), ben(0.09, -0.19), ben(-0.09, 0.19), ben(0.09, 0.19),
    { g: boks(0.13, 0.045, 0.16), f: KLOV, p: [0, 0.015, 0] },
    { g: kule(0.17, 1).scale(0.85, 0.85, 1.35), f: PELS, p: [0, 0.4, 0.01] },
    { g: kule(0.1).scale(0.95, 0.8, 1.2), f: FLEKK, p: [0.03, 0.47, 0.09] },
    { g: sylinder(0.015, 0.04, 0.13, 5), f: PELS, p: [0, 0.52, 0.245], r: [0.75, 0, 0] },
    // Neck, leaning forward.
    { g: sylinder(0.062, 0.09, 0.22, 6), f: PELS, p: [0, 0.52, -0.19], r: [-0.6, 0, 0] },
  ]);

  // The spike.
  const stein = new MeshLambertMaterial({ color: 0x4a4f57, flatShading: true });
  const spiss = new ConeGeometry(0.15, 0.55, 5);
  spiss.rotateX(Math.PI);
  spiss.translate(0, -0.275, 0);
  geometrier.push(spiss);
  gruppe.add(new Mesh(spiss, stein));

  const nakke = new Group();
  nakke.position.set(0, 0.61, -0.25);
  nakke.rotation.order = 'YXZ';
  gruppe.add(nakke);
  const horn = (x: number): Del[] => [
    { g: sylinder(0.022, 0.035, 0.13, 5), f: HORN, p: [x, 0.16, 0.0], r: [0.35, 0, -x * 3] },
    { g: sylinder(0.006, 0.022, 0.11, 5), f: HORN, p: [x * 1.9, 0.245, 0.065], r: [1.05, 0, -x * 4] },
  ];
  del(nakke, [
    { g: kule(0.09, 1).scale(0.9, 0.95, 1.05), f: PELS, p: [0, 0.05, -0.02] },
    { g: boks(0.085, 0.08, 0.13), f: PELS, p: [0, 0.02, -0.12] },
    { g: boks(0.07, 0.045, 0.035), f: 0xb98f86, p: [0, 0.015, -0.195] },
    // Flat, unimpressed eyes.
    { g: boks(0.02, 0.012, 0.035), f: KLOV, p: [-0.075, 0.075, -0.07], utenKant: true },
    { g: boks(0.02, 0.012, 0.035), f: KLOV, p: [0.075, 0.075, -0.07], utenKant: true },
    { g: boks(0.12, 0.035, 0.05), f: FLEKK, p: [-0.13, 0.06, 0.01], r: [0, 0, 0.3] },
    { g: boks(0.12, 0.035, 0.05), f: FLEKK, p: [0.13, 0.06, 0.01], r: [0, 0, -0.3] },
    ...horn(-0.04),
    ...horn(0.04),
    // Beard.
    { g: sylinder(0.03, 0.004, 0.11, 5), f: 0xcfc7b4, p: [0, -0.07, -0.13] },
  ]);

  return {
    gruppe,
    settHode(vri, ned) {
      nakke.rotation.set(-ned, vri, 0);
    },
    avslutt() {
      gruppe.removeFromParent();
      for (const g of geometrier) g.dispose();
      for (const m of [stoff, kantStoff, stein]) m.dispose();
    },
  };
}
