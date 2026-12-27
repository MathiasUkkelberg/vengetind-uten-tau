// The payload format of public/terrain/hoyder.bin (gzip bytes). Used by the loader and by verktoy/bygg.mjs,
// which Node runs with type stripping: erasable syntax only, no imports.
//
// Plain bytes: "VUT1", uint8 grid count, then per grid uint16 n, float32 step, float32 west, float32 north (LE),
// then per grid two planes of n*n bytes (high, low) holding the zigzagged 2D delta of the height in decimetres.

/** Heights on a square lattice. `h[i * n + j]` is at x = west + j*step, y = north − i*step, in decimetres. */
export interface Gitter {
  n: number;
  step: number;
  west: number;
  north: number;
  h: Uint16Array;
}

const MAGI = [0x56, 0x55, 0x54, 0x31];
const HODE = 14;

export function kod(gitre: readonly Gitter[]): Uint8Array {
  const lengde = 5 + gitre.reduce((sum, g) => sum + HODE + 2 * g.n * g.n, 0);
  const ut = new Uint8Array(lengde);
  const dv = new DataView(ut.buffer);
  ut.set(MAGI, 0);
  ut[4] = gitre.length;
  let p = 5;
  for (const g of gitre) {
    dv.setUint16(p, g.n, true);
    dv.setFloat32(p + 2, g.step, true);
    dv.setFloat32(p + 6, g.west, true);
    dv.setFloat32(p + 10, g.north, true);
    p += HODE;
  }
  for (const { n, h } of gitre) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const k = i * n + j;
        const gjett = (j ? h[k - 1]! : 0) + (i ? h[k - n]! : 0) - (i && j ? h[k - n - 1]! : 0);
        const d = ((h[k]! - gjett) << 16) >> 16;
        const z = ((d << 1) ^ (d >> 15)) & 0xffff;
        ut[p + k] = z >> 8;
        ut[p + n * n + k] = z & 255;
      }
    }
    p += 2 * n * n;
  }
  return ut;
}

export function dekod(data: Uint8Array): Gitter[] {
  if (!MAGI.every((b, i) => data[i] === b)) throw new Error('terrain: unknown file format');
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const gitre: Gitter[] = [];
  let p = 5;
  for (let g = 0; g < data[4]!; g++) {
    const n = dv.getUint16(p, true);
    gitre.push({
      n,
      step: dv.getFloat32(p + 2, true),
      west: dv.getFloat32(p + 6, true),
      north: dv.getFloat32(p + 10, true),
      h: new Uint16Array(n * n),
    });
    p += HODE;
  }
  for (const { n, h } of gitre) {
    if (p + 2 * n * n > data.length) throw new Error('terrain: truncated file');
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const k = i * n + j;
        const gjett = (j ? h[k - 1]! : 0) + (i ? h[k - n]! : 0) - (i && j ? h[k - n - 1]! : 0);
        const z = (data[p + k]! << 8) | data[p + n * n + k]!;
        h[k] = gjett + ((z >>> 1) ^ -(z & 1));
      }
    }
    p += 2 * n * n;
  }
  return gitre;
}

/** Unpacks gzip bytes. A server may already have done it, so look for the magic bytes first. */
export async function pakkUt(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  if (data[0] !== 0x1f || data[1] !== 0x8b) return data;
  const strom = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(strom).arrayBuffer());
}
