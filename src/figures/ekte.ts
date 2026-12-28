// Development page: the real mountain and scene with both of figur's layers.
//   ekte.html?s=heng|hylle|topp|fall|glipp|uvaer|riktig|kalk  &seksjon=0..5  &figur=pal  &fri=x,y,w,h  &redusert  &uvaer
// window.demo.kjor(seconds) moves time on. Not part of the game.
import { Vector3 } from 'three';
import { SEKSJONER, type Figur, type Hendelse, type LagSceneLag, type SceneVert, type Tilstand, type Utfall } from '../contracts';
import { lagEffekter } from '../fx';
import { lagMockMotor } from '../mocks';
import { lagScene } from '../scene';
import { lastTerreng } from '../terrain';
import { lagFigurer } from './index';

const valg = new URLSearchParams(location.search);
const element = document.querySelector<HTMLElement>('.fjell')!;
const figur = (valg.get('figur') ?? 'pal') as Figur;
const s = valg.get('s') ?? 'heng';
const seksjon = Number(valg.get('seksjon') ?? 1);
const sek = SEKSJONER[seksjon]!;
const andel = s === 'hylle' ? 1 : 0.55;
const uvaer = s === 'uvaer' || valg.has('uvaer');

const grunn = lagMockMotor().start({
  modus: 'fritur', seed: 1, dato: '2026-12-27', figur, sekk: ['kalk'], roligTempo: false,
}).tilstand;
let tilstand: Tilstand = {
  ...grunn, fase: 'svarer', seksjon, moh: Math.round(sek.fraMoh + (sek.tilMoh - sek.fraMoh) * andel),
  uvaerMin: 240, minutter: uvaer ? 260 : 0, vatt: uvaer,
};

const terreng = await lastTerreng();
// A silent third layer, to look inside from the console.
let vert: SceneVert | undefined;
const spion: LagSceneLag = (v) => {
  vert = v;
  return { hendelse() {}, ramme() {}, avslutt() {} };
};
/** Where the guests are on screen, in CSS px. */
const hvor = () => ['gunnvor', 'gjest-turid'].map((navn) => {
  const o = vert?.verden.getObjectByName(navn);
  if (!o?.visible) return { navn, synlig: false };
  o.updateWorldMatrix(true, false);
  const p = new Vector3().setFromMatrixPosition(o.matrixWorld).project(vert!.kamera);
  return { navn, synlig: true, ...(navn === 'gunnvor' && { ekteSted: o.userData.ekte }), x: Math.round(((p.x + 1) / 2) * innerWidth), y: Math.round(((1 - p.y) / 2) * innerHeight) };
});
const visning = await lagScene({
  element, terreng, lag: [lagFigurer, lagEffekter, spion], redusertBevegelse: valg.has('redusert'), kvalitet: 'hoy',
});
const fri = (valg.get('fri') ?? `0,0,${innerWidth},${innerHeight}`).split(',').map(Number) as [number, number, number, number];
const [x, y, bredde, hoyde] = fri;
visning.settFriFlate({ x, y, bredde, hoyde });
Object.assign(document.getElementById('fri')!.style, {
  left: `${x}px`, top: `${y}px`, width: `${bredde}px`, height: `${hoyde}px`,
});

const kjor = (sekunder: number) => {
  for (let i = 0; i < sekunder * 30; i++) visning.ramme(1 / 30, tilstand);
};
const send = (h: Hendelse) => visning.hendelse(h, tilstand);
const ferdig = (utfall: Utfall) => {
  const resultat = {
    utfall, moh: tilstand.moh, stil: 0, seksjon, tak: 0, glipp: 0, seed: 1, dato: tilstand.dato, modus: tilstand.modus,
    figur, roligTempo: false, logg: [], protester: [],
  };
  tilstand = { ...tilstand, fase: 'ferdig', resultat };
  send({ type: 'ferdig', resultat });
};

kjor(3);
if (s === 'hylle') {
  tilstand = { ...tilstand, fase: 'hylle' };
  send({ type: 'hylleNadd', seksjon, moh: tilstand.moh });
} else if (s === 'topp') ferdig('topp');
else if (s === 'fall') ferdig('falt');
else if (s === 'glipp') {
  tilstand = { ...tilstand, logg: [{ sporsmalId: 'x', seksjon, grep: 'jugg', kategori: 'fjell', glipp: 3, avvist: [], byttet: false }] };
  send({ type: 'glipp', tekst: 'x', kostnad: 12, pumpe: 40 });
} else if (s === 'riktig') send({ type: 'riktig', friksjon: 5 } as Hendelse);
else if (s === 'kalk') send({ type: 'utstyrBrukt', utstyr: 'kalk' });

Object.assign(window, { demo: { kjor, hvor, plasser: terreng.plasser?.length ?? 0 }, klar: true });
