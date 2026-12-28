// Development page for the two mountain views. Not part of the game.
//   demo.html?state=start|s0…s5|s0-2.5|hylle0…4|hylle3-60|uvaer150|uvaer0|uvaer60-1|fall1…5|reddet3|topp|toppvaat|snudd
//   &vis=2d  &q=lav|hoy|auto
//   &fri=x,y,w,h  &redusert  &figur=0  &spill
import { SEKSJONER, landingMoh, type FjellVisning, type LagSceneLag, type Tilstand, type Utfall } from '../contracts';
import { lagMockMotor, spillAv } from '../mocks';
import { lastTerreng } from '../terrain';
import { SKYLINE } from '../terrain/skyline';
import { lagScene } from './index';
import { lagSilhuett } from './silhuett';

const valg = new URLSearchParams(location.search);
const element = document.querySelector<HTMLElement>('.fjell')!;
const redusertBevegelse = valg.has('redusert');

const grunn = lagMockMotor().start({
  modus: 'fritur', seed: 1, dato: '2026-12-27', figur: 'pal', sekk: [], roligTempo: false,
}).tilstand;

function paa(seksjon: number, andel: number, mer: Partial<Tilstand> = {}): Tilstand {
  const s = SEKSJONER[seksjon]!;
  const moh = Math.round(s.fraMoh + (s.tilMoh - s.fraMoh) * andel);
  return { ...grunn, seksjon, moh, uvaerMin: 240, ...mer };
}

const ferdig = (t: Tilstand, utfall: Utfall): Tilstand => ({
  ...t, fase: 'ferdig',
  resultat: {
    utfall, moh: utfall === 'falt' ? landingMoh(t.seksjon, 2) : t.moh, stil: 0, seksjon: t.seksjon, tak: 0, glipp: 0, seed: 1, dato: t.dato, modus: t.modus,
    figur: t.figur, roligTempo: false, logg: [], protester: [],
  },
});

/** The states a run passes through to reach `navn`. */
function tilstander(navn: string): (Tilstand | null)[] {
  const m = /^s([0-5])(?:-([\d.]+))?$/.exec(navn);
  if (m) {
    const s = Number(m[1]);
    return [paa(s, m[2] ? Math.min(1, Number(m[2]) / 6) : 0.5)];
  }
  // `hylle3-60` = the ledge after section 3 with 60 game minutes left before the storm.
  const hylle = /^hylle([0-4])(?:-(\d+))?$/.exec(navn);
  if (hylle) return [paa(Number(hylle[1]), 1, { fase: 'hylle', minutter: 240 - Number(hylle[2] ?? 240) })];
  const uvaer = /^uvaer(\d+)(?:-([0-5]))?$/.exec(navn);
  if (uvaer) return [paa(Number(uvaer[2] ?? 3), 0.5, { minutter: 240 - Number(uvaer[1]) })];
  // `reddet` is a fall that a Protest undid. `fall` alone is a fall in section 3.
  const fall = /^(fall|reddet)([1-5])?$/.exec(navn);
  if (fall) {
    const t = paa(Number(fall[2] ?? 3), 0.6, { fase: 'svarer' });
    const falt = [t, ferdig(t, 'falt')];
    return fall[1] === 'reddet' ? [...falt, t] : falt;
  }
  // Gunnvor turns up: three misses on the same hold.
  const geit = /^geit([1-5])$/.exec(navn);
  if (geit) {
    const logg = [{ sporsmalId: 'x', seksjon: Number(geit[1]), grep: 'jugg', kategori: 'fjell', glipp: 3, avvist: [], byttet: false }];
    return [paa(Number(geit[1]), 0.55, { fase: 'svarer', logg } as Partial<Tilstand>)];
  }
  if (navn === 'topp') return [paa(5, 0.7), ferdig(paa(5, 1), 'topp')];
  if (navn === 'toppvaat') {
    const vaatt = { minutter: 260, vatt: true };
    return [paa(5, 0.7, vaatt), ferdig(paa(5, 1, vaatt), 'topp')];
  }
  if (navn === 'snudd') return [paa(2, 1, { fase: 'hylle' }), ferdig(paa(2, 1), 'snudde')];
  return [null];
}

/** A stand-in climber, for when the figures are missing. 1 unit tall, feet at the origin. */
async function klatrerLag(): Promise<LagSceneLag> {
  try {
    const { lagFigurer } = await import('../figures');
    return lagFigurer;
  } catch (e) {
    console.warn(e);
  }
  const { BoxGeometry, Mesh, MeshLambertMaterial } = await import('three');
  return (vert) => {
    const geometri = new BoxGeometry(0.4, 1, 0.3).translate(0, 0.5, 0);
    const materiale = new MeshLambertMaterial({ color: '#d8432e' });
    const boks = new Mesh(geometri, materiale);
    vert.klatrer.add(boks);
    return {
      hendelse() {},
      ramme() {},
      avslutt() {
        boks.removeFromParent();
        geometri.dispose();
        materiale.dispose();
      },
    };
  };
}

const terreng = await lastTerreng();
const lag = valg.get('figur') === '0' ? [] : [await klatrerLag(), (await import('../fx')).lagEffekter];
const fri = valg.get('fri')?.split(',').map(Number);
const kvalitet = (valg.get('q') as 'lav' | 'hoy' | 'auto' | null) ?? 'hoy';

async function lagVisning(): Promise<FjellVisning> {
  const v =
    valg.get('vis') === '2d'
      ? lagSilhuett({ element, skyline: SKYLINE, redusertBevegelse })
      : await lagScene({ element, terreng, lag, redusertBevegelse, kvalitet });
  if (fri) {
    const [x, y, bredde, hoyde] = fri as [number, number, number, number];
    v.settFriFlate({ x, y, bredde, hoyde });
    Object.assign(document.getElementById('fri')!.style, {
      display: 'block', left: `${x}px`, top: `${y}px`, width: `${bredde}px`, height: `${hoyde}px`,
    });
  }
  return v;
}

let visning = await lagVisning();

/** Runs the view through the states of `navn` without waiting for real time. */
function vis(navn: string, sekunder = 4): void {
  for (const t of tilstander(navn)) {
    for (let i = 0; i < sekunder * 20; i++) visning.ramme(0.05, t);
  }
}

if (valg.has('spill')) {
  spillAv([visning], { slutt: (valg.get('spill') || 'topp') as Utfall });
} else {
  vis(valg.get('state') ?? 'start');
}

// `&plasser` puts a post on every ledge spot (red) and goat spot (yellow) from the height data.
if (valg.has('plasser')) {
  const { BoxGeometry, Mesh, MeshBasicMaterial } = await import('three');
  visning.avslutt();
  visning = await lagScene({
    element, terreng, redusertBevegelse, kvalitet,
    lag: [(vert) => {
      for (const p of terreng.plasser ?? []) {
        const m = new Mesh(new BoxGeometry(6, 24, 6), new MeshBasicMaterial({ color: p.hva === 'hylle' ? '#d8432e' : '#f0d000' }));
        m.position.set(p.x, p.moh + 12, -p.y);
        vert.verden.add(m);
      }
      return { hendelse() {}, ramme() {}, avslutt() {} };
    }],
  });
  vis(valg.get('state') ?? 'start');
}

Object.assign(window, {
  demo: {
    vis,
    terreng,
    ramme: (dt: number, navn: string) => visning.ramme(dt, tilstander(navn).at(-1)!),
    avslutt: () => visning.avslutt(),
    fri: (x: number, y: number, bredde: number, hoyde: number) => visning.settFriFlate({ x, y, bredde, hoyde }),
    ny: async () => {
      visning = await lagVisning();
    },
  },
  klar: true,
});
