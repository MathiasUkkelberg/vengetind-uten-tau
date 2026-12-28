// The two who are not climbing: Tante Turid (walks past on the ledges, waits on the summit with coffee) and
// Geita Gunnvor (turns up where nobody can stand when things go badly). Both follow Tilstand alone, so a layer
// that loads late shows the same thing.
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { gunnvorSer, turidPaaHylle, type SceneVert, type Tilstand } from '../contracts';
import { lagGeit, type Geit } from './geit';
import { lagKlatrer, type Figur3d } from './modell';
import { BY_PAA_KAFFE, gange, type Positur } from './positurer';

/** Seconds: the fall (VARIGHET.fall) is over before Gunnvor leans in to look. */
const ETTER_FALL = 2.6;

/** Turid's trip along the ledge, in climber heights and seconds. */
const TUR = { vent: 0.7, fra: -2.3, stopp: 1.1, til: 2.8, fart: 0.8, hils: 1.3, z: 0.4 } as const;
const T_STOPP = TUR.vent + (TUR.stopp - TUR.fra) / TUR.fart;
const T_VIDERE = T_STOPP + TUR.hils;
const T_BORTE = T_VIDERE + (TUR.til - TUR.stopp) / TUR.fart;

const klem = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function lagGjester(vert: SceneVert) {
  const rolig = vert.redusertBevegelse;

  // ---------- Turid ----------
  let turid: (Figur3d & { kaffe: boolean }) | undefined;
  let turNokkel = '';
  let turTid = 0;
  let turidSted = '';

  /** Chosen once per summit: which side of the climber she stands on, and how she is turned. */
  let topp: { sted: Vector3; side: Vector3; yaw: number } | undefined;

  const hentTurid = () => {
    if (!turid) {
      turid = { ...lagKlatrer('turid', true), kaffe: true };
      turid.gruppe.name = 'gjest-turid';
      turid.gruppe.visible = false;
      vert.klatrer.add(turid.gruppe);
    }
    return turid;
  };
  const skjulTurid = () => {
    if (!turid?.gruppe.visible) return;
    turid.gruppe.visible = false;
    turidSted = '';
    vert.beOmRamme();
  };

  /** Ground height in anchor space, kept close to the climber's feet: one unit can be 90 m of mountain. */
  const bakke = (x: number, z: number, ned: number, opp: number): number => {
    vert.klatrer.updateWorldMatrix(true, false);
    vert.verden.updateWorldMatrix(true, false);
    const p = vert.verden.worldToLocal(vert.klatrer.localToWorld(new Vector3(x, 0, z)));
    const g = new Vector3(p.x, vert.terreng.hoyde(p.x, -p.z), p.z);
    const y = vert.klatrer.worldToLocal(vert.verden.localToWorld(g)).y;
    return Number.isFinite(y) ? klem(y, ned, opp) : 0;
  };

  /** Puts her there; asks for a frame only when that changed something. */
  const vis = (f: Figur3d, x: number, y: number, z: number, skala: number, nokkel: string) => {
    const p = f.gruppe.position;
    p.x += x;
    p.y += y;
    p.z += z;
    f.gruppe.scale.setScalar(skala);
    f.gruppe.visible = true;
    if (nokkel !== turidSted) {
      turidSted = nokkel;
      vert.beOmRamme();
    }
  };

  /** She was up long before: not tied to the anchor, which is still gliding up the last pitch. */
  const paaToppen = (f: Figur3d) => {
    const skala = vert.klatrer.scale.x;
    if (!topp) {
      const p = vert.terreng.posisjon(5, 1);
      const sted = new Vector3(p.x, p.moh, -p.y);
      vert.kamera.updateMatrixWorld();
      const hoyre = new Vector3().setFromMatrixColumn(vert.kamera.matrixWorld, 0).setY(0).normalize();
      const hoyde = (s: number) =>
        vert.terreng.hoyde(sted.x + hoyre.x * s * 0.75 * skala, -(sted.z + hoyre.z * s * 0.75 * skala));
      const s = hoyde(1) >= hoyde(-1) ? 1 : -1;
      const side = hoyre.clone().multiplyScalar(s);
      // Turned half towards him and half towards us.
      const frem = new Vector3(-hoyre.z, 0, hoyre.x);
      const blikk = frem.sub(side);
      topp = { sted, side, yaw: Math.atan2(-blikk.x, -blikk.z) };
      f.gruppe.removeFromParent();
      vert.verden.add(f.gruppe);
    }
    // The anchor stands a little out from the route along its own +Z.
    const ut = vert.klatrer.rotation.y;
    const x = topp.sted.x + Math.sin(ut) * 0.18 * skala;
    const z = topp.sted.z + Math.cos(ut) * 0.18 * skala;
    // The scene's feet are 4 m above the route (less matters only in the small world of the demo).
    const gulv = vert.terreng.hoyde(topp.sted.x, -topp.sted.z) + Math.min(4, 0.15 * skala);
    const hx = x + topp.side.x * 0.75 * skala;
    const hz = z + topp.side.z * 0.75 * skala;
    const y = klem(vert.terreng.hoyde(hx, -hz), gulv - 0.3 * skala, gulv + 0.15 * skala);
    f.settPositur({ ...BY_PAA_KAFFE, kropp: [0, 0, 0, topp.yaw, 0, 0] });
    f.gruppe.position.x += hx;
    f.gruppe.position.y += y;
    f.gruppe.position.z += hz;
    f.gruppe.scale.setScalar(0.95 * skala);
    f.gruppe.visible = true;
    const nokkel = `topp ${hx.toFixed(1)} ${y.toFixed(1)} ${hz.toFixed(1)} ${skala.toFixed(2)}`;
    if (nokkel !== turidSted) {
      turidSted = nokkel;
      vert.beOmRamme();
    }
  };

  /** Screen-right and towards-the-camera, level, in anchor space. */
  const retninger = () => {
    vert.kamera.updateMatrixWorld();
    vert.klatrer.updateWorldMatrix(true, false);
    const lokal = new Matrix4().copy(vert.klatrer.matrixWorld).invert();
    const hoyre = new Vector3().setFromMatrixColumn(vert.kamera.matrixWorld, 0).transformDirection(lokal).setY(0).normalize();
    return { hoyre, frem: new Vector3(-hoyre.z, 0, hoyre.x) };
  };

  const oppdaterTurid = (dt: number, t: Tilstand | null) => {
    const oppe = !!t && t.fase === 'ferdig' && t.resultat?.utfall === 'topp' && t.figur !== 'turid';
    const hylle = !!t && t.fase === 'hylle' && turidPaaHylle(t.seksjon, t.figur);
    if (!hylle) turNokkel = '';
    if (!oppe) topp = undefined;
    if (!oppe && !hylle) return skjulTurid();

    const f = hentTurid();
    const k = vert.klatrer;
    const anker = `${k.position.x.toFixed(1)} ${k.position.y.toFixed(1)} ${k.position.z.toFixed(1)} ${k.scale.x.toFixed(2)}`;

    if (oppe) return paaToppen(f);
    if (f.gruppe.parent !== k) k.add(f.gruppe);
    const nokkel = `${t!.seed} ${t!.seksjon}`;
    if (nokkel !== turNokkel) {
      turNokkel = nokkel;
      turTid = 0;
    }
    // The path runs across the picture, whichever way the camera faces on this ledge.
    const { hoyre, frem } = retninger();
    const mot = (x: number, z: number): [number, number] => [hoyre.x * x + frem.x * z, hoyre.z * x + frem.z * z];
    const yawMot = (dx: number, dz: number) => Math.atan2(-dx, -dz);
    const staa = (yaw: number) => ({ ...BY_PAA_KAFFE, kropp: [0, 0, 0, yaw, 0, 0] as Positur['kropp'] });

    if (rolig) {
      const [x, z] = mot(1.05, 0.2);
      f.settPositur(staa(yawMot(...mot(-0.5, 1))));
      vis(f, x, bakke(x, z, -0.3, 0.25), z, 0.95, `rolig ${anker}`);
      return;
    }
    turTid += dt;
    if (turTid < TUR.vent || turTid >= T_BORTE) return skjulTurid();
    const staar = turTid >= T_STOPP && turTid < T_VIDERE;
    const langs =
      turTid < T_STOPP ? TUR.fra + (turTid - TUR.vent) * TUR.fart
      : staar ? TUR.stopp
      : TUR.stopp + (turTid - T_VIDERE) * TUR.fart;
    if (staar) {
      // "Hei hei!": turns to the climber and lifts the cup.
      const u = turTid - T_STOPP;
      f.settPositur({ ...staa(yawMot(...mot(-0.7, 1))), armV: [2.5, 0, 0.3 + Math.sin(u * 11) * 0.45, 0] });
    } else {
      f.settPositur(gange(langs * 9, yawMot(hoyre.x, hoyre.z)));
    }
    // She steps into view at one end and round the corner at the other.
    const skala = 0.95 * klem(Math.min((turTid - TUR.vent) / 0.3, (T_BORTE - turTid) / 0.45), 0.01, 1);
    const [x, z] = mot(langs, TUR.z);
    vis(f, x, bakke(x, z, -0.3, 0.25), z, skala, `gaar ${turTid.toFixed(3)}`);
  };

  // ---------- Gunnvor ----------
  let geit: Geit | undefined;
  const sted = new Vector3();
  let harSted = false;
  let stedAnker = new Vector3();
  let geitNokkel = '';
  let geitTid = 0;
  let fallTid = 0;
  let saaUtenFall = false;
  /** After a fall she has to clear the drift, and she looks *down*. */
  let overDriva = false;

  const kameraPos = new Vector3();
  const prov = new Vector3();

  /** Is this spot (verden space, at the goat's middle) inside the free part of the picture and in front of rock? */
  const synlig = (p: Vector3, skala: number, medFjell = true): boolean => {
    const kam = vert.kamera;
    kam.updateMatrixWorld();
    vert.verden.updateWorldMatrix(true, false);
    kameraPos.setFromMatrixPosition(kam.matrixWorld);
    vert.verden.worldToLocal(kameraPos);
    const anker = vert.klatrer.position;
    const langt = kameraPos.distanceTo(p) / (kameraPos.distanceTo(anker) || 1);
    if (langt > 1.5 || langt < 0.65) return false;

    const skjerm = (q: Vector3): [number, number] | null => {
      const n = vert.verden.localToWorld(q.clone()).project(kam);
      return n.z > 1 || n.z < -1 ? null : [n.x, n.y];
    };
    const g = skjerm(p);
    const k = skjerm(new Vector3(anker.x, anker.y + skala * 0.5, anker.z));
    if (!g || !k) return false;
    // With a view offset the free rectangle is known; without one the whole picture counts.
    const view = kam instanceof PerspectiveCamera ? kam.view : null;
    let x = (g[0] + 1) / 2;
    let y = (1 - g[1]) / 2;
    let kx = (k[0] + 1) / 2;
    let ky = (1 - k[1]) / 2;
    let b = 1, h = 1;
    if (view?.enabled) {
      b = view.fullWidth;
      h = view.fullHeight;
      x = (view.offsetX + x * view.width) / b;
      kx = (view.offsetX + kx * view.width) / b;
      y = (view.offsetY + y * view.height) / h;
      ky = (view.offsetY + ky * view.height) / h;
    }
    if (x < 0.1 || x > 0.9 || y < 0.12 || y > 0.9) return false;
    // Not on top of the climber, and after a fall well above the snowdrift.
    if (view?.enabled && Math.hypot((x - kx) * b, (y - ky) * h) < (overDriva ? 70 : 34)) return false;
    if (overDriva && y > ky) return false;
    // Sampled right up to half a climber short of her, or a rib just in front of the spot goes unnoticed.
    const slutt = 1 - klem((skala * 0.5) / kameraPos.distanceTo(p), 0.01, 0.5);
    for (let i = 1; medFjell && i <= 64; i++) {
      prov.lerpVectors(kameraPos, p, (i / 64) * slutt);
      if (prov.y < vert.terreng.hoyde(prov.x, -prov.z) + Math.min(3, 0.1 * skala)) return false;
    }
    return true;
  };

  /** A goat spot from the height data if one is in the picture, otherwise the best ledge-less place nearby. */
  const velgSted = (skala: number) => {
    const anker = vert.klatrer.position;
    const midt = (p: Vector3) => new Vector3(p.x, p.y + skala * 0.45, p.z);
    const spotter = (vert.terreng.plasser ?? [])
      .filter((p) => p.hva === 'geit')
      .map((p) => new Vector3(p.x, p.moh, -p.y))
      .sort((a, b) => a.distanceTo(anker) - b.distanceTo(anker));
    const funnet = spotter.find((p) => synlig(midt(p), skala));
    if (geit) geit.gruppe.userData.ekte = !!funnet;
    if (funnet) return sted.copy(funnet);

    vert.kamera.updateMatrixWorld();
    vert.verden.updateWorldMatrix(true, false);
    const hoyre = new Vector3().setFromMatrixColumn(vert.kamera.matrixWorld, 0).setY(0).normalize();
    const inn = new Vector3(-hoyre.z, 0, hoyre.x).negate(); // away from the camera
    let beste: Vector3 | undefined;
    let poeng = Infinity;
    for (const dx of [1.7, -1.7, 2.5, -2.5, 1.2, -1.2]) {
      for (const dz of [0, 0.8, -0.8]) {
        const p = anker.clone().addScaledVector(hoyre, dx * skala).addScaledVector(inn, dz * skala);
        p.y = vert.terreng.hoyde(p.x, -p.z);
        // Preferably a bit above the climber, so she can look down on him.
        let q = Math.abs((p.y - anker.y) / skala - 0.7) + Math.abs(dx) * 0.15;
        if (q >= poeng) continue;
        if (!synlig(midt(p), skala)) q += 100;
        if (q < poeng) {
          poeng = q;
          beste = p;
        }
      }
    }
    if (poeng < 100) return sted.copy(beste!);
    // Nothing on the ground is in view: she stands on the air beside him. Nobody else can.
    for (const dy of [0.6, 1.4]) {
      for (const dx of [1.5, -1.5, 2.1, -2.1, 1.05, -1.05, 0.7, -0.7]) {
        const p = anker.clone().addScaledVector(hoyre, dx * skala).setY(anker.y + dy * skala);
        if (synlig(midt(p), skala, false)) return sted.copy(p);
      }
    }
    return sted.copy(anker).addScaledVector(hoyre, 0.9 * skala).setY(anker.y + 1.4 * skala);
  };

  const skjulGeit = () => {
    harSted = false;
    geitNokkel = '';
    if (!geit?.gruppe.visible) return;
    geit.gruppe.visible = false;
    vert.beOmRamme();
  };

  const oppdaterGeit = (dt: number, t: Tilstand | null) => {
    const falt = !!t && t.resultat?.utfall === 'falt';
    if (t && !falt) saaUtenFall = true;
    if (!t) saaUtenFall = false;
    fallTid = falt ? fallTid + dt : 0;
    // A layer that loads after the fall skips the wait.
    const venter = falt && saaUtenFall && !rolig && fallTid < ETTER_FALL;
    if (!t || !gunnvorSer(t) || venter || !vert.klatrer.visible) return skjulGeit();

    if (!geit) {
      geit = lagGeit();
      geit.gruppe.visible = false;
      vert.verden.add(geit.gruppe);
    }
    overDriva = falt;
    const anker = vert.klatrer.position;
    const skala = vert.klatrer.scale.x;
    const kam = vert.kamera;
    const view = kam instanceof PerspectiveCamera ? kam.view : null;
    const nokkel = [
      anker.x, anker.y, anker.z, skala, kam.position.x, kam.position.y, kam.position.z,
      view?.offsetX ?? 0, view?.offsetY ?? 0, view?.fullHeight ?? 0,
    ].map((v) => v.toFixed(1)).join(' ');
    const flyttet = nokkel !== geitNokkel;
    if (flyttet) {
      geitNokkel = nokkel;
      // Keep her where she is while that still works, so she doesn't hop about.
      const beholdes =
        harSted && stedAnker.distanceTo(anker) < skala * 0.5
        && synlig(new Vector3(sted.x, sted.y + skala * 0.45, sted.z), skala);
      if (!beholdes) {
        velgSted(skala);
        stedAnker = anker.clone();
        if (!harSted) geitTid = 0;
        harSted = true;
      }
    }

    const tittet = !rolig && geitTid < 1.6;
    if (tittet) geitTid += dt;
    if (!flyttet && !tittet && geit.gruppe.visible) return;

    // In profile, nose towards the climber, then the head turns to the viewer: judging.
    kam.updateMatrixWorld();
    const hoyre = new Vector3().setFromMatrixColumn(kam.matrixWorld, 0).setY(0).normalize();
    const mot = anker.clone().sub(sted).dot(hoyre) >= 0 ? 1 : -1;
    const retning = hoyre.multiplyScalar(mot);
    const yaw = Math.atan2(-retning.x, -retning.z);
    geit.gruppe.position.copy(sted);
    geit.gruppe.rotation.y = yaw;
    geit.gruppe.scale.setScalar(skala * 0.95);
    geit.gruppe.visible = true;
    const k = rolig ? 1 : klem((geitTid - 0.5) / 0.9, 0, 1);
    geit.settHode(mot * 0.9 * k, (falt ? 0.55 : 0.2) * k);
    vert.beOmRamme();
  };

  return {
    ramme(dt: number, t: Tilstand | null) {
      oppdaterTurid(dt, t);
      oppdaterGeit(dt, t);
    },
    nullstill() {
      turNokkel = '';
      topp = undefined;
      skjulTurid();
      skjulGeit();
      saaUtenFall = false;
    },
    avslutt() {
      turid?.avslutt();
      turid = undefined;
      geit?.avslutt();
      geit = undefined;
    },
  };
}
