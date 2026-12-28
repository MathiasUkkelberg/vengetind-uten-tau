// The sea of clouds that sinks below the summit. One opaque, faceted sheet: it hides the mountain under it and the
// route lines with it, and fades into the sky far away.
import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, type Group } from 'three';
import { GLSL_HIMMEL, type Himmel } from './himmel';

const RADIER = [0, 110, 230, 360, 500, 660, 840, 1050, 1300, 1620, 2050, 2600, 3350, 4300, 5600, 7500, 11000, 16000];
/** Points round each ring: more further out, so that no triangle is a needle. */
const antall = (r: number): number => (r === 0 ? 1 : Math.min(56, Math.max(7, Math.round((2 * Math.PI * r) / Math.max(150, r * 0.13)))));
/** Highest a puff stands above the level of the sheet, in metres. */
export const SKY_BOLGE = 46;

const VERTEKS = /* glsl */ `
varying vec3 vVerden;
void main() {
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
uniform float uDekke;
varying vec3 vVerden;
void main() {
  vec3 n = normalize(cross(dFdx(vVerden), dFdy(vVerden)));
  if (n.y < 0.0) n = -n;
  vec3 lys = mix(uBakkelys, uHimmellys, n.y * 0.5 + 0.5) * 0.95 + uSol * max(dot(n, uSolRetning), 0.0);
  // Greyer than the snow on the peak, so the mountain stands clear of it.
  vec3 farge = vec3(0.56, 0.62, 0.72) * lys;
  vec3 blikk = vVerden - cameraPosition;
  float avstand = length(blikk);
  farge = mix(farge, himmelfarge(blikk / avstand), smoothstep(1800.0, 9000.0, avstand));
  gl_FragColor = vec4(farge, uDekke);
  #include <colorspace_fragment>
}`;

export interface Skyhav {
  /** Level of the sheet in moh, and how solid it is (0 hides it). */
  sett(moh: number, dekke: number): void;
  avslutt(): void;
}

type Punkt = [number, number, number];

/** The sheet as a triangle soup: rings of jittered points, neighbouring rings zipped together. */
export function skyflate(): number[] {
  const ringer: { v: number; p: Punkt }[][] = RADIER.map((radius, ring) => {
    const n = antall(radius);
    return Array.from({ length: n }, (_, k) => {
      const s = Math.sin(ring * 127.1 + k * 311.7) * 43758.5453;
      const tilf = s - Math.floor(s);
      // Jittered round, out and up: puffs, not a dartboard.
      const v = ((k + (ring % 2) * 0.5 + (tilf - 0.5) * 0.4) / n) * Math.PI * 2;
      const r = radius * (0.9 + 0.2 * tilf);
      return { v, p: [Math.cos(v) * r, (((tilf * 7) % 1) * 2 - 1) * SKY_BOLGE, Math.sin(v) * r] };
    });
  });
  const pos: number[] = [];
  const trekant = (a: Punkt, b: Punkt, c: Punkt) => pos.push(...a, ...b, ...c);
  for (let ring = 0; ring < ringer.length - 1; ring++) {
    const inne = ringer[ring]!;
    const ute = ringer[ring + 1]!;
    const ved = (liste: typeof inne, i: number) => {
      const x = liste[i % liste.length]!;
      return { v: x.v + Math.floor(i / liste.length) * Math.PI * 2, p: x.p };
    };
    const m = inne.length === 1 ? 0 : inne.length;
    let i = 0, j = 0;
    while (i < m || j < ute.length) {
      // Step along whichever ring is behind.
      if (j < ute.length && (i >= m || ved(ute, j + 1).v <= ved(inne, i + 1).v)) {
        trekant(ved(inne, i).p, ved(ute, j + 1).p, ved(ute, j).p);
        j++;
      } else {
        trekant(ved(inne, i).p, ved(inne, i + 1).p, ved(ute, j).p);
        i++;
      }
    }
  }
  return pos;
}

export function lagSkyhav(verden: Group, himmel: Himmel): Skyhav {
  const pos = skyflate();
  const geometri = new BufferGeometry();
  geometri.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  const uDekke = { value: 0 };
  const materiale = new ShaderMaterial({
    uniforms: { ...himmel.uniforms, uDekke },
    vertexShader: VERTEKS,
    fragmentShader: FRAGMENT,
    transparent: true,
    side: 2,
  });
  const flate = new Mesh(geometri, materiale);
  flate.visible = false;
  flate.frustumCulled = false;
  // Before the route lines (1–3), which are depth tested against it.
  flate.renderOrder = 0;
  verden.add(flate);
  return {
    sett(moh, dekke) {
      flate.position.y = moh;
      uDekke.value = dekke;
      flate.visible = dekke > 0;
    },
    avslutt() {
      flate.removeFromParent();
      geometri.dispose();
      materiale.dispose();
    },
  };
}
