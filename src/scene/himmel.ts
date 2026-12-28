// Sky, light and haze. The terrain shader and the sky dome use the same function, so the edge of the height
// data fades into exactly the colour behind it.
import {
  BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, ShaderMaterial, SphereGeometry, Vector3, Vector4,
  type Group,
} from 'three';
import { skyFront } from './vaer';

interface Lys {
  moh: number;
  topp: string; horisont: string;
  sol: string; solStyrke: number; solHoyde: number;
  himmellys: string; bakkelys: string;
}

/** Blue dawn at the lake, pink on Skulderpressen (1223–1488), hard white light once on the ridge. */
const LYS: readonly Lys[] = [
  { moh: 526, topp: '#8296bc', horisont: '#bfc4d6', sol: '#dfe0f0', solStyrke: 0.62, solHoyde: 20, himmellys: '#a2b4d8', bakkelys: '#525866' },
  { moh: 900, topp: '#8c9fc4', horisont: '#d6c6d2', sol: '#ffded8', solStyrke: 0.72, solHoyde: 23, himmellys: '#a7b4d6', bakkelys: '#595662' },
  { moh: 1223, topp: '#8a9bc2', horisont: '#f2b3ab', sol: '#ffbcac', solStyrke: 0.88, solHoyde: 25, himmellys: '#a5acd0', bakkelys: '#68555d' },
  { moh: 1470, topp: '#85a0c8', horisont: '#f5c4b8', sol: '#ffc9b8', solStyrke: 0.92, solHoyde: 28, himmellys: '#a4b0d2', bakkelys: '#665a60' },
  { moh: 1570, topp: '#5f93cc', horisont: '#e4eef6', sol: '#ffffff', solStyrke: 1.02, solHoyde: 40, himmellys: '#b2bfd4', bakkelys: '#7c7d80' },
];
// Neutral greys: the storm drains the colour, it doesn't turn the morning navy.
const UVAER = {
  topp: new Color('#5e6164'), horisont: new Color('#97999a'), sol: new Color('#a8aaab'),
  himmellys: new Color('#8b8e91'), bakkelys: new Color('#434446'),
};

export const GLSL_HIMMEL = /* glsl */ `
uniform vec3 uTopp;
uniform vec3 uHorisont;
uniform vec3 uSkyKant;
uniform vec3 uSkyKjerne;
uniform vec3 uSkyDis;
uniform float uUvaer;
uniform float uFront;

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
  float opp = smoothstep(0.0, 0.42, r.y);
  if (uUvaer <= 0.001) return mix(uHorisont, uTopp, opp);
  // West is -X. 0 = due west, PI = due east: no seam, since both ends meet themselves.
  float vinkel = acos(clamp(-r.x / max(length(r.xz), 0.001), -1.0, 1.0));
  float d = uFront - vinkel;
  // The horizon greys first, softly and from the west. The terrain haze uses this too.
  float gratt = smoothstep(-0.7, 0.8, d) * min(1.0, uUvaer * 1.5);
  vec3 farge = mix(mix(uHorisont, uSkyDis, gratt), uTopp, opp);

  // A ragged bank that rises and spreads eastwards, in flat streaks. vinkel folds back on itself at due west
  // and due east, so it has no seam either.
  vec2 p = vec2(vinkel * 9.0, r.y * 20.0 - vinkel * 2.0);
  float tagg = (skyStoy(p * 0.6) - 0.5) * 0.9 + (skyStoy(p * 1.5 + 5.0) - 0.5) * 0.4;
  float topp = d * 0.6 + max(0.0, uUvaer - 0.8) * 4.0;
  float a = topp - r.y + tagg * 0.26;
  // One pixel of softening, however steep the noise is on screen.
  float kant = clamp(a / max(fwidth(a), 1e-4) + 0.5, 0.0, 1.0);
  vec2 q = vec2(vinkel * 4.0, r.y * 17.0 + vinkel * 1.5);
  float b = skyStoy(q + 7.3) + (skyStoy(q * 2.3 + 3.1) - 0.5) * 0.5 - 0.52 + min(0.0, a - 0.06) * 5.0;
  float kjerne = clamp(b / max(fwidth(b), 1e-4) + 0.5, 0.0, 1.0);
  // The foot of the bank melts into the horizon over a tall, uneven band: never a ruled line.
  // In the last hour the dark reaches right down to the ridges.
  float sent = clamp((uUvaer - 0.45) / 0.55, 0.0, 1.0);
  float fot = smoothstep(-0.02, mix(0.2, 0.07, sent), r.y + (skyStoy(p * 0.6 + 11.0) - 0.5) * 0.12);
  vec3 sky = mix(uSkyKant, uSkyKjerne, kjerne);
  // A little lighter at the foot, so the bank stands in front of the horizon rather than on it.
  sky = mix(uSkyDis, sky, smoothstep(0.0, mix(0.3, 0.09, sent), r.y));
  return mix(farge, sky, kant * fot * min(1.0, uUvaer * 2.6));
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
    uTopp: c(), uHorisont: c(), uSkyKant: c(), uSkyKjerne: c(), uSkyDis: c(), uUvaer: { value: 0 }, uFront: { value: 0 },
    uSol: c(), uHimmellys: c(), uBakkelys: c(), uSolRetning: { value: new Vector3() }, uKant: { value: kant },
  };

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
      // The whole sky darkens through the last hour, so that 60, 30 and 0 minutes don't look alike.
      const morkt = 1 - 0.68 * Math.min(1, Math.max(0, (uvaer - 0.45) / 0.55));
      uniforms.uTopp.value.multiplyScalar(morkt);
      uniforms.uHorisont.value.multiplyScalar(morkt);
      uniforms.uSkyKant.value.set('#777a7d').multiplyScalar(morkt);
      uniforms.uSkyKjerne.value.set('#54575a').multiplyScalar(morkt);
      uniforms.uSkyDis.value.set('#8c8e90').multiplyScalar(morkt);
      uniforms.uUvaer.value = uvaer;
      uniforms.uFront.value = skyFront(uvaer);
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
