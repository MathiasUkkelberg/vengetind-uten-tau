// A pool of small tumbling shards with gravity: chalk, pebbles, powder snow. Positions are in verden space.
import { Color, InstancedMesh, MeshBasicMaterial, Object3D, OctahedronGeometry } from 'three';

/** A burst marked `sakte` runs at this speed for its first moment: the short slow-mo of a heavy hit. */
const SAKTE = 0.25;
const SAKTE_SEK = 0.35;

export function lagSverm(maks: number) {
  const geo = new OctahedronGeometry(0.5);
  const materiale = new MeshBasicMaterial({ color: 0xffffff });
  const mesh = new InstancedMesh(geo, materiale, maks);
  mesh.name = 'fx-sverm';
  mesh.frustumCulled = false;
  const farge = new Color();
  for (let i = 0; i < maks; i++) mesh.setColorAt(i, farge);
  mesh.count = 0;

  const P = 3, V = 3;
  const pos = new Float32Array(maks * P);
  const fart = new Float32Array(maks * V);
  const g = new Float32Array(maks);
  const alder = new Float32Array(maks); // seconds lived
  const liv = new Float32Array(maks);
  const str = new Float32Array(maks);
  const farger = new Uint32Array(maks);
  const sakte = new Float32Array(maks); // seconds of slow motion left
  let n = 0;
  const o = new Object3D();

  const tegn = () => {
    for (let i = 0; i < n; i++) {
      const rest = 1 - alder[i]! / liv[i]!;
      o.position.set(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
      o.rotation.set(alder[i]! * 6 + i, alder[i]! * 4 + i * 2, 0);
      // Full size most of its life, then gone quickly.
      o.scale.setScalar(str[i]! * Math.min(1, rest * 2.2));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, farge.setHex(farger[i]!));
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  };

  const flyttInn = (fra: number, til: number) => {
    pos.copyWithin(til * 3, fra * 3, fra * 3 + 3);
    fart.copyWithin(til * 3, fra * 3, fra * 3 + 3);
    for (const a of [g, alder, liv, str, sakte, farger]) a[til] = a[fra]!;
  };

  return {
    mesh,
    antall: () => n,
    legg(
      x: number, y: number, z: number, vx: number, vy: number, vz: number,
      tyngde: number, levetid: number, storrelse: number, hex: number, langsom: boolean,
    ) {
      if (n >= maks) return;
      pos.set([x, y, z], n * 3);
      fart.set([vx, vy, vz], n * 3);
      g[n] = tyngde;
      alder[n] = 0;
      liv[n] = levetid;
      str[n] = storrelse;
      farger[n] = hex;
      sakte[n] = langsom ? SAKTE_SEK : 0;
      n++;
    },
    flytt(dt: number) {
      for (let i = 0; i < n; i++) {
        const d = sakte[i]! > 0 ? dt * SAKTE : dt;
        sakte[i] = sakte[i]! - dt;
        alder[i] = alder[i]! + d;
        if (alder[i]! >= liv[i]!) {
          flyttInn(--n, i);
          i--;
          continue;
        }
        const bremse = Math.max(0, 1 - 1.6 * d);
        fart[i * 3] = fart[i * 3]! * bremse;
        fart[i * 3 + 2] = fart[i * 3 + 2]! * bremse;
        fart[i * 3 + 1] = fart[i * 3 + 1]! - g[i]! * d;
        for (let k = 0; k < 3; k++) pos[i * 3 + k] = pos[i * 3 + k]! + fart[i * 3 + k]! * d;
      }
      tegn();
    },
    toem() {
      n = 0;
      mesh.count = 0;
    },
    avslutt() {
      mesh.removeFromParent();
      mesh.dispose();
      geo.dispose();
      materiale.dispose();
    },
  };
}
