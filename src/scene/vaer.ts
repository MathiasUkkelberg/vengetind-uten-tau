// How far the storm has closed in from the west. Free of three; the sky shader gets these numbers as uniforms.

/** [storm strength, how far from due west the clouds reach, in radians]. */
const FRONT: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.18, 0.8], // 150 minutes before: low in the west
  [0.48, 1.6], // 90
  [0.64, 2.25], // 60: in the picture whichever way the route faces
  [0.8, 2.8], // 30
  [1, 4.5], // here: all round and overhead
];

export function skyFront(uvaer: number): number {
  for (let i = 1; i < FRONT.length; i++) {
    const [a, fa] = FRONT[i - 1]!;
    const [b, fb] = FRONT[i]!;
    if (uvaer <= b) return fa + ((fb - fa) * Math.max(0, uvaer - a)) / (b - a);
  }
  return FRONT[FRONT.length - 1]![1];
}

/**
 * Elevation (the y of a unit view direction) that the cloud bank reaches `fraVest` radians from due west, before
 * the noise that gives it a ragged edge. Negative = no cloud there yet. The same line stands in GLSL_HIMMEL.
 */
export const skyHoyde = (fraVest: number, uvaer: number): number =>
  (skyFront(uvaer) - fraVest) * 0.6 + Math.max(0, uvaer - 0.8) * 4;
