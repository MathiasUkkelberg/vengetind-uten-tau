// The snowdrift that catches a fall, with a climber-shaped hole in it, and the chunks that fly out. Fump.
import {
  ExtrudeGeometry, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry,
  Path, Shape, ShapeGeometry, Vector2, type BufferGeometry, type Material,
} from 'three';
import type { Figur } from '../contracts';

/** How far the face of the drift leans back, so it reads both from the side and from above. */
export const HELNING = 0.7;
const DYBDE = 0.17;
const KLUMPER = 14;

// A spread-eagled climber, centred on the origin, 1 unit tall. The head tells who it was.
type Punkt = readonly [number, number];

const HODE: Record<Figur, readonly Punkt[]> = {
  // The bobble on the hat.
  pal: [[-0.07, 0.29], [-0.11, 0.38], [-0.07, 0.47], [0.02, 0.49], [0.07, 0.55], [0.14, 0.53], [0.14, 0.45],
    [0.11, 0.37], [0.07, 0.29]],
  // Small head, short cap.
  bendik: [[-0.06, 0.3], [-0.09, 0.37], [-0.06, 0.46], [0.06, 0.46], [0.09, 0.37], [0.06, 0.3]],
  // Helmet.
  sunniva: [[-0.08, 0.29], [-0.16, 0.35], [-0.12, 0.37], [-0.11, 0.47], [0, 0.53], [0.11, 0.47], [0.12, 0.37],
    [0.16, 0.35], [0.08, 0.29]],
  // The bun.
  turid: [[-0.07, 0.29], [-0.1, 0.38], [-0.07, 0.46], [-0.04, 0.48], [-0.05, 0.54], [0, 0.57], [0.05, 0.54],
    [0.04, 0.48], [0.07, 0.46], [0.1, 0.38], [0.07, 0.29]],
};

/** Right arm and side down to the right foot; the left half is its mirror image. */
function hull(figur: Figur): Punkt[] {
  const skulder = figur === 'bendik' ? 0.25 : 0.16;
  const hofte = figur === 'turid' ? 0.24 : 0.16;
  const side: Punkt[] = [
    [skulder, 0.25], [0.31, 0.38], [0.36, 0.49], [0.47, 0.48], [0.48, 0.37], [0.38, 0.29], [0.21, 0.1],
    [hofte, 0.02], [0.18, -0.12], [0.29, -0.29], [0.38, -0.44], [0.33, -0.52], [0.2, -0.51], [0.14, -0.38],
  ];
  const venstre = side.map(([x, y]): Punkt => [-x, y]).reverse();
  return [...HODE[figur], ...side, [0, -0.17], ...venstre];
}

export interface Drive {
  gruppe: Group;
  /** Closed = untouched snow. Open = the hole. */
  settApen(apen: boolean): void;
  /** Seconds since impact. Returns true while chunks are in the air. */
  klumper(t: number): boolean;
  avslutt(): void;
}

export function lagDrive(figur: Figur): Drive {
  const sno = new MeshLambertMaterial({ color: 0xeef2f3, emissive: 0x333a3f, flatShading: true });
  const skygge = new MeshLambertMaterial({ color: 0x9db8ca, emissive: 0x26323c, flatShading: true });
  const bunn = new MeshBasicMaterial({ color: 0x34495a });
  const materialer: Material[] = [sno, skygge, bunn];

  const punkter = hull(figur).map(([x, y]) => new Vector2(x, y));
  // An irregular blob, wider than tall.
  const kant = Array.from({ length: 14 }, (_, i) => {
    const v = (i / 14) * Math.PI * 2;
    const r = 1 + 0.11 * Math.sin(i * 2.7) + 0.06 * Math.cos(i * 4.3);
    return new Vector2(Math.cos(v) * 0.86 * r, Math.sin(v) * 0.74 * r);
  });
  const flate = new Shape(kant);
  flate.holes.push(new Path(punkter));

  const plate = new ExtrudeGeometry(flate, { depth: DYBDE, bevelEnabled: false });
  plate.translate(0, 0, -DYBDE);
  const form = new Shape(punkter);
  const lokk = new ShapeGeometry(form);
  lokk.translate(0, 0, 0.003);
  const dyp = new ShapeGeometry(form);
  dyp.translate(0, 0, -DYBDE + 0.005);
  // A dark edge, or the drift vanishes against the snow on the mountain.
  const rand = new ShapeGeometry(new Shape(kant));
  rand.scale(1.09, 1.11, 1);
  rand.translate(0, 0, -DYBDE - 0.01);
  const haug = new IcosahedronGeometry(0.72, 1);
  haug.scale(1.25, 0.8, 0.36);
  haug.translate(0, -0.12, -0.5);
  const klump = new OctahedronGeometry(0.06);
  const geometrier: BufferGeometry[] = [plate, lokk, dyp, rand, haug, klump];

  const gruppe = new Group();
  gruppe.name = 'snodrive';
  const flaten = new Group();
  flaten.rotation.x = -HELNING;
  gruppe.add(flaten);
  // ExtrudeGeometry has two groups: the faces and the walls.
  const lokkMesh = new Mesh(lokk, sno);
  flaten.add(new Mesh(plate, [sno, skygge]), new Mesh(dyp, bunn), lokkMesh, new Mesh(rand, bunn), new Mesh(haug, skygge));

  const biter = Array.from({ length: KLUMPER }, () => {
    const m = new Mesh(klump, sno);
    m.visible = false;
    flaten.add(m);
    return m;
  });

  return {
    gruppe,
    settApen(apen) {
      lokkMesh.visible = !apen;
    },
    klumper(t) {
      const flyr = t >= 0 && t < 0.9;
      for (let i = 0; i < biter.length; i++) {
        const m = biter[i]!;
        m.visible = flyr;
        if (!flyr) continue;
        const v = (i / KLUMPER) * Math.PI * 2 + (i % 3);
        const fart = 0.7 + 0.13 * (i % 5);
        // Out of the plate (local +Z) and back down.
        m.position.set(
          Math.cos(v) * (0.25 + fart * t),
          Math.sin(v) * (0.25 + fart * t * 0.8) - 0.6 * t * t,
          (1.2 + 0.2 * (i % 4)) * t - 1.6 * t * t,
        );
        m.rotation.set(t * 7 + i, t * 5, 0);
        m.scale.setScalar((0.6 + 0.2 * (i % 4)) * (1 - t / 0.9));
      }
      return flyr;
    },
    avslutt() {
      gruppe.removeFromParent();
      for (const g of geometrier) g.dispose();
      for (const m of materialer) m.dispose();
    },
  };
}
