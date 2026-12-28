// Dev server only: /vengetind-uten-tau/src/figures/demo.html. All four climbers, both guests and every effect.
// Big view plus an inset where the climber is 40 px tall. ekte.html shows the same on the real mountain.
import { Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshLambertMaterial, PerspectiveCamera, BoxGeometry, Scene, WebGLRenderer } from 'three';
import type { Figur, Hendelse, Resultat, SceneLag, SceneVert, Tilstand } from '../contracts';
import { lagEffekter } from '../fx';
import { lagMockMotor, lagMockTerreng, spillAv } from '../mocks';
import { lagFigurer } from './index';

const canvas = document.querySelector('canvas')!;
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));

const scene = new Scene();
scene.background = new Color(0x9fb3c2);
const sol = new DirectionalLight(0xffffff, 2);
sol.position.set(-2, 3, 2);
scene.add(sol, new HemisphereLight(0xdfe8ee, 0x4a4f57, 1.6));

// A leaning rock wall behind the climber, with a ledge at the feet.
const sten = new MeshLambertMaterial({ color: 0x6d737c, flatShading: true });
const vegg = new Mesh(new BoxGeometry(3.2, 4.5, 0.3), sten);
vegg.position.set(0, 0.2, -0.55);
vegg.rotation.x = -0.15;
const hylle = new Mesh(new BoxGeometry(0.7, 0.1, 0.45), sten);
hylle.position.set(0, -0.05, -0.15);
const snovegg = new Mesh(new BoxGeometry(1.2, 4.5, 0.3), new MeshLambertMaterial({ color: 0xeef2f3, flatShading: true }));
snovegg.position.set(2.2, 0.2, -0.55);
snovegg.rotation.x = -0.15;
scene.add(vegg, hylle, snovegg);

const verden = new Group();
const klatrer = new Group();
scene.add(verden, klatrer);

const kamera = new PerspectiveCamera(30, 1, 0.1, 100);
const terreng = lagMockTerreng();
// No real slope here: the ground is at the feet, and 2.3 climber heights down under a fall. On a fall the demo
// moves the anchor 1.6 down, the way the scene moves it down the route. One goat spot to the upper right.
let fallTid = 0;
const demoTerreng = {
  ...terreng,
  plasser: [{ hva: 'geit' as const, seksjon: 1, x: 0.85, y: 0.2, moh: 0.55 }],
  hoyde: () => (tilstand.resultat?.utfall === 'falt' ? -2.3 : 0),
  // The summit is right here, too.
  posisjon: () => ({ x: 0, y: 0, moh: 0, distanse: 0, helning: 0 }),
};

let rammer = 0;
let rolig = matchMedia('(prefers-reduced-motion: reduce)').matches;
const vert = (): SceneVert => ({
  verden, klatrer, kamera, terreng: demoTerreng, redusertBevegelse: rolig, kvalitet: 'hoy',
  beOmRamme: () => void rammer++,
});

const motor = lagMockMotor();
const start = motor.start({ modus: 'fritur', seed: 1, dato: '2026-12-27', figur: 'pal', sekk: [], roligTempo: false }).tilstand;
let tilstand: Tilstand = { ...start, fase: 'svarer' };
const lagBegge = (): SceneLag => {
  const v = vert();
  const lagene = [lagFigurer(v), lagEffekter(v)];
  return {
    hendelse: (h, t) => lagene.forEach((l) => l.hendelse(h, t)),
    ramme: (dt, t) => lagene.forEach((l) => l.ramme(dt, t)),
    avslutt: () => lagene.forEach((l) => l.avslutt()),
  };
};
let lag: SceneLag = lagBegge();
let stopp: (() => void) | undefined;
let vidt = false;

const send = (h: Hendelse) => lag.hendelse(h, tilstand);
const sett = (endring: Partial<Tilstand>) => (tilstand = { ...tilstand, ...endring });
const ferdig = (utfall: 'topp' | 'snudde' | 'falt') => {
  const resultat = { utfall } as Resultat;
  sett({ fase: 'ferdig', resultat });
  send({ type: 'ferdig', resultat });
};
const tilbake = () => {
  stopp?.();
  stopp = undefined;
  sett({ fase: 'svarer', resultat: undefined, seksjon: 0, logg: [] });
};
const nyttLag = () => {
  tilbake();
  lag.avslutt();
  lag = lagBegge();
};

const nav = document.querySelector('nav')!;
const knapp = (navn: string, gjor: () => void) => {
  const b = document.createElement('button');
  b.textContent = navn;
  b.dataset.navn = navn;
  b.onclick = gjor;
  nav.append(b);
};
for (const figur of ['pal', 'bendik', 'sunniva', 'turid'] as const satisfies readonly Figur[]) {
  knapp(figur, () => {
    tilbake();
    sett({ figur });
    send({ type: 'turStartet', figur });
  });
}
knapp('heng', () => {
  tilbake();
  send({ type: 'turStartet', figur: tilstand.figur });
});
knapp('riktig', () => {
  tilbake();
  send({ type: 'riktig', friksjon: 2 } as Hendelse);
});
knapp('friksjon 5', () => {
  tilbake();
  send({ type: 'riktig', friksjon: 5 } as Hendelse);
});
knapp('kalk', () => send({ type: 'utstyrBrukt', utstyr: 'kalk' }));
knapp('tre glipp', () => {
  tilbake();
  sett({ logg: [{ sporsmalId: 'x', seksjon: 0, grep: 'jugg', kategori: 'fjell', glipp: 3, avvist: [], byttet: false }] });
  send({ type: 'glipp', tekst: 'x', kostnad: 12, pumpe: tilstand.pumpe });
});
knapp('uvær', () => sett({ vatt: !tilstand.vatt }));
knapp('glipp', () => {
  tilbake();
  send({ type: 'glipp', tekst: 'x', kostnad: 12, pumpe: tilstand.pumpe });
});
knapp('rist', () => {
  tilbake();
  send({ type: 'byttet', gratis: false });
});
knapp('hylle', () => {
  tilbake();
  sett({ fase: 'hylle' });
});
knapp('hylle med Turid', () => {
  nyttLag();
  sett({ fase: 'hylle', seksjon: 1 });
});
knapp('hvil', () => {
  sett({ fase: 'hylle' });
  send({ type: 'hvilte', termos: false, pumpe: 0 });
});
knapp('snu', () => {
  tilbake();
  ferdig('snudde');
});
knapp('topp', () => {
  tilbake();
  ferdig('topp');
});
knapp('fall', () => {
  tilbake();
  ferdig('falt');
});
knapp('protest', () => {
  sett({ fase: 'svarer', resultat: undefined });
  send({ type: 'protestGodtatt', tekst: 'x', reddet: true });
});
knapp('kamera', () => (vidt = !vidt));
knapp('rolig', () => {
  rolig = !rolig;
  nyttLag();
});
knapp('spill topp', () => {
  nyttLag();
  stopp = spillAv([lag], { sekunderPerSteg: 1 });
});
knapp('spill fall', () => {
  nyttLag();
  stopp = spillAv([lag], { sekunderPerSteg: 0.8, slutt: 'falt' });
});
knapp('avslutt', () => lag.avslutt());

const pumpe = document.createElement('input');
pumpe.type = 'range';
pumpe.max = '100';
pumpe.value = '0';
pumpe.oninput = () => sett({ pumpe: Number(pumpe.value) });
nav.append('pump', pumpe);

const ut = document.querySelector('output')!;
let forrige = performance.now();
function tegn(naa: number) {
  const dt = Math.max(0, (naa - forrige) / 1000);
  forrige = naa;
  const fallt = tilstand.fase === 'ferdig' && tilstand.resultat?.utfall === 'falt';
  fallTid = fallt ? fallTid + Math.min(dt, 0.1) : 0;
  klatrer.position.y = -1.6 * Math.min(1, fallTid / 2.08) ** 2;
  if (!stopp) lag.ramme(dt, tilstand);

  const b = canvas.clientWidth;
  const h = canvas.clientHeight;
  renderer.setSize(b, h, false);
  kamera.aspect = b / h;
  const [y, avstand] = fallt || vidt ? [-0.6, 8] : [0.55, 3.3];
  kamera.position.set(0, y + 0.4, avstand);
  kamera.lookAt(0, y, 0);
  kamera.updateProjectionMatrix();
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, b, h);
  renderer.render(scene, kamera);

  // Inset: the view is 4 climber heights tall and 160 px, so the climber is 40 px.
  renderer.setScissorTest(true);
  renderer.setScissor(8, 8, 120, 160);
  renderer.setViewport(8, 8, 120, 160);
  const lite = new PerspectiveCamera(30, 120 / 160, 0.1, 100);
  const midt = fallt ? -0.7 : 0.5;
  lite.position.set(0, midt, 2 / Math.tan(Math.PI / 12));
  lite.lookAt(0, midt, 0);
  renderer.render(scene, lite);

  ut.textContent = `beOmRamme ${rammer} · geometrier ${renderer.info.memory.geometries} · kall ${renderer.info.render.calls}${rolig ? ' · rolig' : ''}`;
  requestAnimationFrame(tegn);
}
requestAnimationFrame(tegn);
