// Where the drift goes. Shared with fx, so the powder rises from the hole.
// The fall camera swings to the side, so the drift and the tumbling climber turn with it: the hole must face us.
import { Vector3 } from 'three';
import type { SceneVert } from '../contracts';

/** Climber heights out from the rock, towards the camera. */
const UT = 0.85;
const OPP = new Vector3(0, 1, 0);

/** How far to turn about the anchor's up axis to face the camera. */
export function fallVri(vert: SceneVert): number {
  vert.kamera.updateMatrixWorld();
  vert.klatrer.updateWorldMatrix(true, false);
  const k = vert.klatrer.worldToLocal(new Vector3().setFromMatrixPosition(vert.kamera.matrixWorld));
  const vri = Math.atan2(k.x, k.z);
  return Number.isFinite(vri) ? Math.min(1.4, Math.max(-1.4, vri)) : 0;
}

/**
 * The drift's place in a frame turned `vri` from the anchor: a little out and just below, resting on the terrain
 * under that spot. Turn the result by `vri` to get anchor space.
 */
export function fallsted(vert: SceneVert, ut: Vector3, vri: number): Vector3 {
  vert.klatrer.updateWorldMatrix(true, false);
  vert.verden.updateWorldMatrix(true, false);
  const p = vert.verden.worldToLocal(vert.klatrer.localToWorld(new Vector3(0, 0, UT).applyAxisAngle(OPP, vri)));
  const bakke = new Vector3(p.x, vert.terreng.hoyde(p.x, -p.z), p.z);
  const y = vert.klatrer.worldToLocal(vert.verden.localToWorld(bakke)).y;
  return ut.set(0.15, Number.isFinite(y) ? Math.min(0.2, Math.max(-0.9, y + 0.68)) : -0.7, UT);
}
