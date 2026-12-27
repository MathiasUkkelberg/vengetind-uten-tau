// The mountain: one flat colour per triangle (snow, rock, heath, water), lit per facet in the shader.
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, ShaderMaterial, Vector4 } from 'three';
import type { TerrengNett } from '../contracts';
import { GLSL_HIMMEL, type Himmel } from './himmel';

/** Cheap value noise in metres, 0–1. Gives the snow ragged borders instead of contour lines. */
function stoy(x: number, z: number): number {
  const h = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = h(ix, iz) + (h(ix + 1, iz) - h(ix, iz)) * ux;
  const b = h(ix, iz + 1) + (h(ix + 1, iz + 1) - h(ix, iz + 1)) * ux;
  return a + (b - a) * uz;
}

const rgb = (hex: string): readonly [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const SNO = rgb('#eef2f3');
const SNO_SKAR = rgb('#dbe1e7');
const SVA = rgb('#666d78');
const SVA_MORK = rgb('#515863');
const LYNG = rgb('#999782');
const SKOG = rgb('#48534c');
const VANN = rgb('#1f5f6b');

function tone(moh: number, helning: number, x: number, z: number, vann: boolean): readonly [number, number, number] {
  if (vann) return VANN;
  const grov = stoy(x / 130, z / 130);
  const fin = stoy(x / 37, z / 37);
  const bart = helning + (grov - 0.5) * 8 + (fin - 0.5) * 6;
  if (bart > 54) return SVA_MORK;
  if (bart > 43) return SVA;
  // Under the snow line the snow lies in patches, broad enough not to speckle the coarse mesh.
  const flekk = stoy(x / 260 + 7.3, z / 260);
  if (moh + (grov - 0.5) * 120 < 600 && flekk < 0.66) {
    if (helning > 34) return SVA;
    return moh < 420 + (grov - 0.5) * 80 ? SKOG : LYNG;
  }
  return bart > 33 || grov > 0.68 ? SNO_SKAR : SNO;
}

const VERTEKS = /* glsl */ `
attribute vec3 farge;
varying vec3 vFarge;
varying vec3 vVerden;
void main() {
  vFarge = pow(farge, vec3(2.2));
  vec4 v = modelMatrix * vec4(position, 1.0);
  vVerden = v.xyz;
  gl_Position = projectionMatrix * viewMatrix * v;
}`;

const FRAGMENT = /* glsl */ `
${GLSL_HIMMEL}
uniform vec3 uSol;
uniform vec3 uHimmellys;
uniform vec3 uBakkelys;
uniform vec3 uSolRetning;
uniform vec4 uKant;
varying vec3 vFarge;
varying vec3 vVerden;
void main() {
  vec3 n = normalize(cross(dFdx(vVerden), dFdy(vVerden)));
  vec3 lys = mix(uBakkelys, uHimmellys, n.y * 0.5 + 0.5) * 0.95 + uSol * max(dot(n, uSolRetning), 0.0);
  vec3 farge = vFarge * lys;

  vec3 blikk = vVerden - cameraPosition;
  float avstand = length(blikk);
  float dis = smoothstep(2200.0, 10500.0, avstand) * (0.8 + 0.2 * uUvaer) + uUvaer * 0.25 * smoothstep(600.0, 3500.0, avstand);
  // Morning mist in the valley, and a fade where the height data ends.
  float taake = 0.55 * smoothstep(640.0, 150.0, vVerden.y) * smoothstep(900.0, 3000.0, avstand);
  float inn = min(min(vVerden.x - uKant.x, uKant.y - vVerden.x), min(vVerden.z - uKant.z, uKant.w - vVerden.z));
  float ytterst = 1.0 - smoothstep(30.0, 750.0, inn);
  float borte = clamp(max(max(dis, taake), ytterst), 0.0, 1.0);
  farge = mix(farge, himmelfarge(blikk / avstand), borte);
  gl_FragColor = vec4(farge, 1.0);
  #include <colorspace_fragment>
}`;

export interface Fjell {
  gruppe: Group;
  avslutt(): void;
}

/** x min, x max, z min, z max of the outer mesh: where the data ends. */
export function ytterkant(nett: readonly TerrengNett[]): Vector4 {
  const k = new Vector4(Infinity, -Infinity, Infinity, -Infinity);
  for (const { posisjoner: p } of nett) {
    for (let i = 0; i < p.length; i += 3) {
      k.x = Math.min(k.x, p[i]!);
      k.y = Math.max(k.y, p[i]!);
      k.z = Math.min(k.z, p[i + 2]!);
      k.w = Math.max(k.w, p[i + 2]!);
    }
  }
  return k;
}

export function lagFjell(nett: readonly TerrengNett[], himmel: Himmel): Fjell {
  const gruppe = new Group();
  const materiale = new ShaderMaterial({ uniforms: himmel.uniforms, vertexShader: VERTEKS, fragmentShader: FRAGMENT });
  const geometrier: BufferGeometry[] = [];
  const hjelp = new Color();

  for (const { posisjoner: p, indekser, helning, ao, vann } of nett) {
    const pos = new Float32Array(indekser.length * 3);
    const farge = new Uint8Array(indekser.length * 3);
    for (let t = 0; t < indekser.length; t += 3) {
      const a = indekser[t]!, b = indekser[t + 1]!, c = indekser[t + 2]!;
      const x = (p[a * 3]! + p[b * 3]! + p[c * 3]!) / 3;
      const y = (p[a * 3 + 1]! + p[b * 3 + 1]! + p[c * 3 + 1]!) / 3;
      const z = (p[a * 3 + 2]! + p[b * 3 + 2]! + p[c * 3 + 2]!) / 3;
      const grader = (helning[a]! + helning[b]! + helning[c]!) / 3;
      const erVann = vann !== undefined && vann[a]! + vann[b]! + vann[c]! >= 2;
      const [r, g, bl] = tone(y, grader, x, z, erVann);
      // Occlusion is only a hint: the facets carry the shape.
      const skygge = 0.66 + 0.34 * ((ao[a]! + ao[b]! + ao[c]!) / 765);
      hjelp.setRGB(r * skygge, g * skygge, bl * skygge);
      for (let k = 0; k < 3; k++) {
        const v = indekser[t + k]!;
        const ut = (t + k) * 3;
        pos[ut] = p[v * 3]!;
        pos[ut + 1] = p[v * 3 + 1]!;
        pos[ut + 2] = p[v * 3 + 2]!;
        farge[ut] = hjelp.r;
        farge[ut + 1] = hjelp.g;
        farge[ut + 2] = hjelp.b;
      }
    }
    const geometri = new BufferGeometry();
    geometri.setAttribute('position', new BufferAttribute(pos, 3));
    geometri.setAttribute('farge', new BufferAttribute(farge, 3, true));
    geometri.computeBoundingSphere();
    geometrier.push(geometri);
    gruppe.add(new Mesh(geometri, materiale));
  }

  return {
    gruppe,
    avslutt() {
      for (const g of geometrier) g.dispose();
      materiale.dispose();
      gruppe.removeFromParent();
    },
  };
}
