// Sideways snow and streaks of wind. They live in screen coordinates and are placed in front of the camera each
// frame, so they blow across the picture whichever way the camera faces.
import {
  Color, InstancedMesh, MeshBasicMaterial, Object3D, OctahedronGeometry, Vector3,
} from 'three';
import type { SceneVert } from '../contracts';

export function lagVaer(maksSno: number, maksVind: number) {
  const maks = maksSno + maksVind;
  const geo = new OctahedronGeometry(0.5);
  // Drawn over everything on the canvas, after the route lines.
  const materiale = new MeshBasicMaterial({ transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, fog: false });
  const mesh = new InstancedMesh(geo, materiale, maks);
  mesh.name = 'fx-vaer';
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.visible = false;
  const farge = new Color();
  for (let i = 0; i < maks; i++) mesh.setColorAt(i, farge);
  mesh.count = 0;

  // x and y in normalised device coordinates, plus a speed and size factor that stays with the flake.
  const flak = new Float32Array(maks * 3);
  for (let i = 0; i < maks; i++) flak.set([Math.random() * 2.2 - 1.1, Math.random() * 2.2 - 1.1, Math.random()], i * 3);

  const o = new Object3D();
  const midt = new Vector3();
  const hoyre = new Vector3();
  const opp = new Vector3();
  const kameraPos = new Vector3();
  const anker = new Vector3();
  let tid = 0;
  let retning = 0; // +1 to the right, −1 to the left; chosen when the weather starts
  const side = new Vector3();

  return {
    mesh,
    synlig: () => mesh.visible,
    skjul() {
      mesh.visible = false;
      mesh.count = 0;
      retning = 0;
    },
    tegn(vert: SceneVert, dt: number, sno: number, vind: number) {
      tid += dt;
      const kam = vert.kamera;
      kam.updateMatrixWorld();
      vert.verden.updateWorldMatrix(true, false);
      vert.klatrer.updateWorldMatrix(true, false);
      kameraPos.setFromMatrixPosition(kam.matrixWorld);
      anker.setFromMatrixPosition(vert.klatrer.matrixWorld);
      // The weather comes from the west and blows east (+X). Seen from the north, that is right to left.
      retning ||= side.setFromMatrixColumn(kam.matrixWorld, 0).x > 0.3 ? 1 : -1;
      // A plane between the camera and the climber, spanned by what one NDC unit is there.
      const dybde = Math.max(20, kameraPos.distanceTo(anker) * 0.6);
      const paaPlan = (x: number, y: number, ut: Vector3) => {
        ut.set(x, y, 0.5).unproject(kam).sub(kameraPos).normalize();
        return ut.multiplyScalar(dybde).add(kameraPos);
      };
      vert.verden.worldToLocal(paaPlan(0, 0, midt));
      vert.verden.worldToLocal(paaPlan(1, 0, hoyre)).sub(midt);
      vert.verden.worldToLocal(paaPlan(0, 1, opp)).sub(midt);
      const b = hoyre.length();
      const h = opp.length();
      // Sizes follow the shorter side, so phones don't get pancakes.
      const e = Math.min(b, h);
      o.quaternion.copy(kam.quaternion);

      let n = 0;
      const ett = (i: number, fartX: number, fartY: number) => {
        let x = flak[i * 3]! + fartX * retning * dt;
        let y = flak[i * 3 + 1]! + fartY * dt;
        if (Math.abs(x) > 1.1) {
          x -= 2.2 * Math.sign(x);
          y = Math.random() * 2.2 - 1.1;
        }
        if (y < -1.1) y += 2.2;
        flak[i * 3] = x;
        flak[i * 3 + 1] = y;
        o.position.copy(midt).addScaledVector(hoyre, x).addScaledVector(opp, y);
      };
      for (let i = 0; i < Math.min(sno, maksSno); i++, n++) {
        const v = flak[i * 3 + 2]!;
        ett(i, 0.75 + 0.9 * v, -(0.16 + 0.2 * v) + Math.sin(tid * 3 + i) * 0.12);
        const s = e * (0.012 + 0.016 * v * v);
        o.scale.set(s * 1.7, s, s);
        o.updateMatrix();
        mesh.setMatrixAt(n, o.matrix);
        mesh.setColorAt(n, farge.setHex(v > 0.35 ? 0xffffff : 0xd6e2ea));
      }
      for (let j = 0; j < Math.min(vind, maksVind); j++, n++) {
        const i = maksSno + j;
        const v = flak[i * 3 + 2]!;
        ett(i, 2.1 + 1.2 * v, -0.22);
        o.scale.set(e * (0.16 + 0.22 * v), e * 0.006, e * 0.006);
        o.updateMatrix();
        mesh.setMatrixAt(n, o.matrix);
        mesh.setColorAt(n, farge.setHex(0xc4d0d8));
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
      mesh.visible = true;
    },
    avslutt() {
      mesh.removeFromParent();
      mesh.dispose();
      geo.dispose();
      materiale.dispose();
    },
  };
}
