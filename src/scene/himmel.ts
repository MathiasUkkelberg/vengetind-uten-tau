// Sky, light and haze. The terrain shader and the sky dome use the same function, so the edge of the height
// data fades into exactly the colour behind it.
import {
  BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, ShaderMaterial, SphereGeometry, Vector3, Vector4,
  type Group,
} from 'three';

interface Lys {
  moh: number;
  topp: string; horisont: string;
  sol: string; solStyrke: number; solHoyde: number;
  himmellys: string; bakkelys: string;
}

/** Blue dawn at the lake, pink on Skulderpressen, hard white on the ridge. */
const LYS: readonly Lys[] = [
  { moh: 526, topp: '#8ea3c1', horisont: '#c6c9d7', sol: '#e8e4ee', solStyrke: 0.66, solHoyde: 22, himmellys: '#a9bad8', bakkelys: '#565a66' },
  { moh: 950, topp: '#8fa5c6', horisont: '#d5cbd4', sol: '#ffe4da', solStyrke: 0.72, solHoyde: 24, himmellys: '#a8b6d6', bakkelys: '#5b5862' },
  { moh: 1330, topp: '#8b9fc4', horisont: '#f2bdb6', sol: '#ffc4b4', solStyrke: 0.86, solHoyde: 26, himmellys: '#a6b0d4', bakkelys: '#66565e' },
  { moh: 1640, topp: '#6f9dcd', horisont: '#dfe9f2', sol: '#ffffff', solStyrke: 0.98, solHoyde: 38, himmellys: '#a3bbdc', bakkelys: '#5c626e' },
];
const UVAER = {
  topp: new Color('#333b47'), horisont: new Color('#767d87'), sol: new Color('#9aa3ae'),
  himmellys: new Color('#7d8794'), bakkelys: new Color('#3c4048'),
};

export const GLSL_HIMMEL = /* glsl */ `
uniform vec3 uTopp;
uniform vec3 uHorisont;
uniform vec3 uSkyKant;
uniform vec3 uSkyKjerne;
uniform float uUvaer;

float skyKorn(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Noise on a triangle lattice: its contour lines are straight pieces, so the clouds get facets.
float skyStoy(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 o = f.x > f.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  float a = skyKorn(i);
  float b = skyKorn(i + o);
  float c = skyKorn(i + 1.0);
  return f.x > f.y ? a + (b - a) * f.x + (c - b) * f.y : a + (b - a) * f.y + (c - b) * f.x;
}

vec3 himmelfarge(vec3 r) {
  vec3 farge = mix(uHorisont, uTopp, smoothstep(0.0, 0.42, r.y));
  if (uUvaer > 0.001) {
    // West is -X. A ragged bank of cloud, in two tones, that closes eastwards.
    float langs = max(length(r.xz), 0.001);
    float vest = -r.x / langs;
    // Built straight from the direction, not from angles, so there is no seam anywhere.
    vec2 p = vec2(r.z * 4.5 - r.x * 1.6, r.y * 11.0 + r.x * 2.0);
    float tagg = (skyStoy(p) - 0.5) * 0.55 + (skyStoy(p * 2.7) - 0.5) * 0.22;
    float front = 1.12 - 2.05 * uUvaer;
    float over = smoothstep(-0.01, 0.05, r.y);
    float a = vest + tagg + 0.25 * r.y - front;
    float b = vest - tagg * 1.3 + 0.45 * r.y - front - 0.35;
    // One pixel of softening, however steep the noise is on screen.
    float kant = clamp(a / max(fwidth(a), 1e-4) + 0.5, 0.0, 1.0);
    float kjerne = clamp(b / max(fwidth(b), 1e-4) + 0.5, 0.0, 1.0);
    farge = mix(farge, mix(uSkyKant, uSkyKjerne, kjerne), kant * over * min(1.0, uUvaer * 2.2));
  }
  return farge;
}
`;

export interface Himmel {
  /** Shared with the terrain material. */
  uniforms: Record<string, { value: unknown }>;
  solRetning: Vector3;
  dome: Mesh;
  taake: Fog;
  sett(moh: number, uvaer: number): void;
  avslutt(): void;
}

export function lagHimmel(verden: Group, kant: Vector4): Himmel {
  const c = () => ({ value: new Color() });
  const uniforms = {
    uTopp: c(), uHorisont: c(), uSkyKant: c(), uSkyKjerne: c(), uUvaer: { value: 0 },
    uSol: c(), uHimmellys: c(), uBakkelys: c(), uSolRetning: { value: new Vector3() }, uKant: { value: kant },
  };
  uniforms.uSkyKant.value.set('#5a6270');
  uniforms.uSkyKjerne.value.set('#343b47');

  const geometri = new SphereGeometry(20000, 24, 12);
  const materiale = new ShaderMaterial({
    uniforms,
    side: BackSide,
    depthWrite: false,
    vertexShader: 'varying vec3 vR; void main(){ vR = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `${GLSL_HIMMEL}
      varying vec3 vR;
      void main(){ gl_FragColor = vec4(himmelfarge(normalize(vR)), 1.0);
      #include <colorspace_fragment>
      }`,
  });
  const dome = new Mesh(geometri, materiale);
  dome.renderOrder = -1;
  dome.frustumCulled = false;

  // For figures and effects, which use ordinary three materials. PI matches them to the terrain shader.
  const sol = new DirectionalLight();
  const omgivelse = new HemisphereLight();
  omgivelse.intensity = Math.PI;
  verden.add(sol, omgivelse);
  const taake = new Fog(0xffffff, 3200, 11000);
  const solRetning = uniforms.uSolRetning.value;
  const a = new Color(), b = new Color();
  const bland = (mal: Color, fra: string, til: string, e: number, uvaer: Color, s: number) =>
    mal.copy(a.set(fra)).lerp(b.set(til), e).lerp(uvaer, s);

  return {
    uniforms,
    solRetning,
    dome,
    taake,
    sett(moh, uvaer) {
      let i = 0;
      while (i < LYS.length - 2 && moh > LYS[i + 1]!.moh) i++;
      const l = LYS[i]!;
      const h = LYS[i + 1]!;
      const e = Math.min(1, Math.max(0, (moh - l.moh) / (h.moh - l.moh)));
      // Tint and dimming lag behind the clouds, so there is something left to lose.
      const s = Math.pow(uvaer, 1.6) * 0.85;
      bland(uniforms.uTopp.value, l.topp, h.topp, e, UVAER.topp, s);
      bland(uniforms.uHorisont.value, l.horisont, h.horisont, e, UVAER.horisont, s);
      bland(uniforms.uSol.value, l.sol, h.sol, e, UVAER.sol, s);
      bland(uniforms.uHimmellys.value, l.himmellys, h.himmellys, e, UVAER.himmellys, s);
      bland(uniforms.uBakkelys.value, l.bakkelys, h.bakkelys, e, UVAER.bakkelys, s);
      const styrke = (l.solStyrke + (h.solStyrke - l.solStyrke) * e) * (1 - 0.75 * Math.pow(uvaer, 1.5));
      uniforms.uSol.value.multiplyScalar(styrke);
      uniforms.uUvaer.value = uvaer;
      // Morning sun from the east-north-east: east is +X, north is -Z.
      const hoyde = ((l.solHoyde + (h.solHoyde - l.solHoyde) * e) * Math.PI) / 180;
      solRetning.set(0.86 * Math.cos(hoyde), Math.sin(hoyde), -0.51 * Math.cos(hoyde)).normalize();

      sol.color.copy(uniforms.uSol.value);
      sol.intensity = Math.PI;
      sol.position.copy(solRetning).multiplyScalar(1000);
      omgivelse.color.copy(uniforms.uHimmellys.value);
      omgivelse.groundColor.copy(uniforms.uBakkelys.value);
      taake.color.copy(uniforms.uHorisont.value);
      taake.near = 3200 - 1800 * uvaer;
      taake.far = 11000 - 5000 * uvaer;
    },
    avslutt() {
      geometri.dispose();
      materiale.dispose();
      verden.remove(sol, omgivelse);
      sol.dispose();
      omgivelse.dispose();
    },
  };
}
