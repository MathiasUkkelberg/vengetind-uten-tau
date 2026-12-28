// Poses as plain numbers, so any two can be blended. No three.js here.
// The climber faces −Z (the rock). Right side = +X = screen right. Angles in radians.
import type { Figur } from '../contracts';

/** [out from the body, forward, extra bend out at elbow/knee, extra bend forward] */
export type Lem = [number, number, number, number];

export interface Positur {
  /** [x, y, z, yaw (π = facing out), pitch, roll]. x/y/z are offsets in climber heights. */
  kropp: [number, number, number, number, number, number];
  /** [forward lean, side lean, head pitch (+ = up), head tilt] */
  rygg: [number, number, number, number];
  armH: Lem;
  armV: Lem;
  beinH: Lem;
  beinV: Lem;
}

const DELER = ['kropp', 'rygg', 'armH', 'armV', 'beinH', 'beinV'] as const;

export const kopi = (p: Positur): Positur => ({
  kropp: [...p.kropp],
  rygg: [...p.rygg],
  armH: [...p.armH],
  armV: [...p.armV],
  beinH: [...p.beinH],
  beinV: [...p.beinV],
});

/** Moves `ut` towards `til` by k (0–1). Returns the largest difference left. `ut` may be `fra`. */
export function bland(ut: Positur, fra: Positur, til: Positur, k: number): number {
  let rest = 0;
  for (const d of DELER) {
    const a = fra[d];
    const b = til[d];
    const u = ut[d];
    for (let i = 0; i < b.length; i++) {
      u[i] = a[i]! + (b[i]! - a[i]!) * k;
      rest = Math.max(rest, Math.abs(b[i]! - u[i]!));
    }
  }
  return rest;
}

export const blandet = (fra: Positur, til: Positur, k: number): Positur => {
  const ut = kopi(fra);
  bland(ut, fra, til, k);
  return ut;
};

/** Mirror image: the other hand is high, the other foot is up. */
export const speil = (p: Positur): Positur => ({
  kropp: [-p.kropp[0], p.kropp[1], p.kropp[2], p.kropp[3], p.kropp[4], -p.kropp[5]],
  rygg: [p.rygg[0], -p.rygg[1], p.rygg[2], -p.rygg[3]],
  armH: [...p.armV],
  armV: [...p.armH],
  beinH: [...p.beinV],
  beinV: [...p.beinH],
});

/** Hanging on: right hand high, right foot up, and Pål's lazy hip to one side. */
export const HENG: Positur = {
  kropp: [0, -0.02, 0.02, 0, 0, -0.04],
  rygg: [0.02, 0.1, 0.25, 0.14],
  armH: [2.45, -0.2, 0.45, 0],
  armV: [1.55, -0.25, 1.15, 0],
  beinH: [0.85, 0.15, -1.0, -0.15],
  beinV: [0.22, -0.05, -0.12, 0],
};

/** How each climber hangs: Pål slouches, Bendik flexes, Sunniva is square to the wall, Turid strolls. */
export const HENG_FOR: Record<Figur, Positur> = {
  pal: HENG,
  bendik: {
    ...HENG,
    kropp: [0, 0.02, 0.04, 0, 0, 0],
    rygg: [-0.08, 0.02, 0.15, 0],
    armH: [2.2, -0.25, 1.0, 0],
    armV: [1.55, -0.25, 1.55, 0],
  },
  sunniva: {
    ...HENG,
    kropp: [0, 0, 0.02, 0, 0, 0],
    rygg: [0.02, 0, 0.3, 0],
    beinH: [0.65, 0.1, -0.75, -0.1],
    beinV: [0.3, -0.05, -0.2, 0],
  },
  turid: {
    ...HENG,
    kropp: [0, -0.02, 0.03, 0.18, 0, -0.02],
    rygg: [0, 0.04, 0.2, -0.12],
    armH: [2.6, -0.2, 0.2, 0],
    armV: [1.0, -0.2, 0.55, 0],
    beinH: [0.5, 0.1, -0.55, -0.1],
    beinV: [0.14, -0.05, -0.08, 0],
  },
};

/** Out of the snow and back on the wall: low, both hands up, after a protest. */
export const KLATRE_OPP: Positur = {
  kropp: [0, -0.3, 0.08, 0, 0, 0],
  rygg: [0.25, 0, 0.45, 0],
  armH: [2.95, -0.2, 0.1, 0],
  armV: [2.75, -0.2, 0.25, 0],
  beinH: [0.9, 0.4, -1.4, -0.3],
  beinV: [0.3, 0.1, -0.5, -0.1],
};

/** Standing with a cup of coffee held out. */
export const BY_PAA_KAFFE: Positur = {
  kropp: [0, 0, 0, Math.PI, 0, 0],
  rygg: [0.06, 0, -0.05, -0.1],
  armH: [0.35, 1.35, 0, 0.2],
  armV: [0.9, 0, -1.7, 0],
  beinH: [0.14, 0, -0.04, 0],
  beinV: [0.14, 0, -0.04, 0],
};

/** A steady walk, `fase` in radians. `yaw` −π/2 walks towards +X. */
export function gange(fase: number, yaw: number): Positur {
  const s = Math.sin(fase);
  const c = Math.cos(fase);
  return {
    kropp: [0, Math.abs(c) * 0.025, 0, yaw, 0, 0],
    rygg: [0.12, s * 0.04, 0, 0],
    armH: [0.16, -s * 0.55, 0, 0.5],
    armV: [0.16, s * 0.55, 0, 0.5],
    beinH: [0.03, s * 0.55, 0, -Math.max(0, c) * 0.9],
    beinV: [0.03, -s * 0.55, 0, -Math.max(0, -c) * 0.9],
  };
}

/** First half of a move: full stretch for the next hold. */
export const STREKK: Positur = {
  kropp: [0.02, 0.07, 0.02, 0, 0, -0.1],
  rygg: [0, -0.1, 0.5, 0.05],
  armH: [3.0, -0.2, 0.08, 0],
  armV: [1.0, -0.2, 0.9, 0],
  beinH: [0.3, 0, -0.3, 0],
  beinV: [0.12, -0.05, -0.1, 0],
};

/** Second half: elbows bend, a knee comes high. */
export const DRA: Positur = {
  kropp: [0, 0.1, 0.05, 0, 0, 0.06],
  rygg: [0.08, 0.05, 0.3, -0.08],
  armH: [1.65, -0.1, 1.5, 0],
  armV: [1.2, -0.1, 1.7, 0],
  beinH: [0.2, 0.1, -0.2, -0.3],
  beinV: [1.35, 0.3, -1.6, -0.2],
};

/** Foot and hand gone, the rest swings. */
export const SLIPP: Positur = {
  kropp: [-0.04, -0.14, 0.08, 0.25, 0, 0.3],
  rygg: [-0.12, 0.15, -0.25, 0.3],
  armH: [1.15, -0.8, 0.5, 0.3],
  armV: [2.75, -0.2, 0.25, 0],
  beinH: [0.55, -0.55, 0.25, -0.9],
  beinV: [0.1, -0.25, -0.1, -0.5],
};

/** One arm dropped and loose. Mirrors to the other arm. */
export const RIST: Positur = {
  ...HENG,
  kropp: [0, -0.04, 0.02, 0, 0, -0.04],
  armH: [2.35, -0.2, 0.55, 0],
  armV: [0.45, -0.25, 0.1, 0.25],
  rygg: [0, 0.05, -0.15, -0.2],
};

/** Sitting on the ledge, facing out, hands behind the head. */
export const HVILE: Positur = {
  kropp: [0, -0.31, 0.02, Math.PI, 0, 0],
  rygg: [-0.3, 0.06, 0.05, 0.16],
  armH: [2.0, 0.1, 2.0, 0],
  armV: [2.0, 0.1, 2.0, 0],
  beinH: [0.5, 1.45, 0.1, -1.0],
  beinV: [0.15, 1.5, 0, -0.35],
};

/** After Hvil: still sitting, both arms loose. */
export const RISTHVILE: Positur = {
  ...HVILE,
  rygg: [0.15, 0, 0, 0],
  armH: [0.8, 0.5, 0.1, 0.3],
  armV: [0.8, 0.5, 0.1, 0.3],
};

export const TOPP: Positur = {
  kropp: [0, 0, 0.05, Math.PI, 0, 0],
  rygg: [-0.12, 0, 0.3, 0],
  armH: [2.55, 0, 0.25, 0],
  armV: [2.55, 0, 0.25, 0],
  beinH: [0.28, 0, -0.1, 0],
  beinV: [0.28, 0, -0.1, 0],
};

/** Turned back: facing us, one hand on the hip, the other with a mitten up. */
export const SNUDD: Positur = {
  kropp: [0, 0, 0.05, Math.PI, 0, 0],
  rygg: [0.05, 0.14, 0, 0.16],
  armH: [1.35, 0.25, 1.55, 0],
  armV: [0.85, 0, -1.75, 0],
  beinH: [0.32, 0.05, -0.15, 0],
  beinV: [0.1, 0, 0, 0],
};

/** Spread-eagle. The hole in the snow has this shape. */
export const SPRELL: Positur = {
  kropp: [0, 0, 0, 0, 0, 0],
  rygg: [0, 0, 0.1, 0],
  armH: [2.2, 0, 0.1, 0],
  armV: [2.2, 0, 0.1, 0],
  beinH: [0.55, 0, 0, 0],
  beinV: [0.55, 0, 0, 0],
};

/** Head and mittens out of the hole: all is well, apart from the ego. */
export const OPPDUKKET: Positur = {
  kropp: [0, 0, 0, Math.PI, 0, 0],
  rygg: [0, 0.08, 0, 0.25],
  armH: [1.9, 0.3, 0.9, 0],
  armV: [1.15, 0.4, -0.2, 0],
  beinH: [0.3, 0, 0, 0],
  beinV: [0.3, 0, 0, 0],
};
