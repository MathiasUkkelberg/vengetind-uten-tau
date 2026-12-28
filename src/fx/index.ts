// Effects: chalk, pebbles, the heavier hit, the fump of a fall, and sideways snow and wind in bad weather.
// Two pooled InstancedMeshes, nothing allocated per particle: one for bursts on the mountain, one for weather.
// Reduced motion: nothing at all (the hole in the drift is figures' and still shows).
// The layer follows Tilstand for the weather and Hendelse for the bursts.
import { Vector3 } from 'three';
import { VARIGHET, type Hendelse, type LagSceneLag, type SceneVert, type Tilstand } from '../contracts';
import { fallVri, fallsted } from '../figures/fallsted';
import { lagSverm } from './sverm';
import { lagVaer } from './vaer';

/** Most particles alive at once. figures' drift adds 14 chunks of its own, so 'lav' stays under 400. */
export const TAK = {
  lav: { sverm: 150, sno: 200, vind: 18 },
  hoy: { sverm: 320, sno: 480, vind: 36 },
} as const;

type Slag = 'kalk' | 'kalksky' | 'stein' | 'treff' | 'fump';

/** Seconds from the event to the burst: the hand has to get there first, the climber has to land first. */
const VENT: Record<Slag, number> = { kalk: 0.25, kalksky: 0.15, stein: 0, treff: 0.25, fump: (VARIGHET.fall * 0.8) / 1000 };

const KALK = [0xffffff, 0xf2f0e8, 0xe4e2da];
const STEIN = [0x4a4f57, 0x23262b, 0x6d737c];
const SNO = [0xffffff, 0xeef2f3, 0xc9dbe6];

export const lagEffekter: LagSceneLag = (vert: SceneVert) => {
  const rolig = vert.redusertBevegelse;
  const sverm = lagSverm(TAK.hoy.sverm);
  const vaer = lagVaer(TAK.hoy.sno, TAK.hoy.vind);
  vert.verden.add(sverm.mesh, vaer.mesh);

  let ko: { slag: Slag; om: number; x: number; sterk: number }[] = [];
  let hoyreHoyt = true;
  let styrke = 0; // of the weather, 0–1
  let ferdigTid = 0;
  let dod = false;

  const punkt = new Vector3();
  const tilfeldig = (a: number, b: number) => a + Math.random() * (b - a);
  const velg = (farger: readonly number[]) => farger[Math.floor(Math.random() * farger.length)]!;

  const toem = () => {
    ko = [];
    if (sverm.antall() === 0) return;
    sverm.toem();
    vert.beOmRamme();
  };

  /** `n` particles from a point in anchor space. Sizes and speeds are in climber heights. */
  const sky = (
    fra: Vector3, n: number,
    v: { ut: number; opp: number; spredt: number; g: number; liv: number; str: number; farger: readonly number[]; sakte?: boolean },
  ) => {
    const skala = vert.klatrer.scale.x;
    vert.klatrer.updateWorldMatrix(true, false);
    vert.verden.updateWorldMatrix(true, false);
    const tak = TAK[vert.kvalitet].sverm;
    for (let i = 0; i < n && sverm.antall() < tak; i++) {
      punkt.set(
        fra.x + tilfeldig(-v.spredt, v.spredt),
        fra.y + tilfeldig(-v.spredt, v.spredt),
        fra.z + tilfeldig(-v.spredt, v.spredt),
      );
      vert.verden.worldToLocal(vert.klatrer.localToWorld(punkt));
      const vinkel = tilfeldig(0, Math.PI * 2);
      const fart = tilfeldig(0.3, 1) * v.ut * skala;
      sverm.legg(
        punkt.x, punkt.y, punkt.z,
        Math.cos(vinkel) * fart, tilfeldig(0.2, 1) * v.opp * skala, Math.sin(vinkel) * fart,
        v.g * skala, tilfeldig(0.7, 1.2) * v.liv, tilfeldig(0.6, 1.35) * v.str * skala, velg(v.farger), !!v.sakte,
      );
    }
  };

  const fyr = (slag: Slag, x: number, sterk: number, figur: string) => {
    // Bendik and his chalk cloud.
    const mye = figur === 'bendik' ? 1.7 : 1;
    switch (slag) {
      case 'kalk':
        sky(new Vector3(x, 1.02, 0.14), Math.round((sterk ? 30 : 14) * mye), {
          ut: 0.45 + 0.25 * sterk, opp: 0.55, spredt: 0.05, g: 0.5, liv: 0.75, str: 0.085 * mye ** 0.4, farger: KALK,
          sakte: sterk > 0,
        });
        break;
      case 'kalksky':
        sky(new Vector3(0, 0.65, 0.2), Math.round(60 * mye), {
          ut: 0.75, opp: 0.8, spredt: 0.18, g: 0.45, liv: 1.1, str: 0.11, farger: KALK,
        });
        break;
      case 'stein':
        sky(new Vector3(x, 0.08, 0.25), 14 + Math.round(sterk * 6), {
          ut: 0.8, opp: 0.7, spredt: 0.12, g: 3, liv: 0.95, str: 0.13, farger: STEIN,
        });
        break;
      case 'treff':
        // Friksjon 4–5: rock breaks loose and hangs in the air for a moment.
        sky(new Vector3(x, 0.98, 0.16), 14 + sterk * 10, {
          ut: 1.1, opp: 1, spredt: 0.05, g: 2.6, liv: 0.9, str: 0.075, farger: STEIN, sakte: true,
        });
        sky(new Vector3(x, 0.98, 0.16), sterk * 14, {
          ut: 1.5, opp: 0.35, spredt: 0.02, g: 0.2, liv: 0.55, str: 0.07, farger: [0xf2a7a0, 0xffffff], sakte: true,
        });
        break;
      case 'fump': {
        const vri = fallVri(vert);
        sky(fallsted(vert, new Vector3(), vri).applyAxisAngle(new Vector3(0, 1, 0), vri), 110, {
          ut: 1.5, opp: 1.6, spredt: 0.2, g: 2.2, liv: 1.2, str: 0.1, farger: SNO,
        });
        break;
      }
    }
  };

  const legg = (slag: Slag, x = 0, sterk = 0) => {
    if (rolig) return;
    ko.push({ slag, om: VENT[slag], x, sterk });
    vert.beOmRamme();
  };

  return {
    hendelse(h: Hendelse) {
      switch (h.type) {
        case 'turStartet':
          hoyreHoyt = true;
          toem();
          break;
        case 'riktig': {
          // Mirrors figures: the other hand reaches this time.
          hoyreHoyt = !hoyreHoyt;
          const x = hoyreHoyt ? 0.2 : -0.2;
          const sterk = h.friksjon >= 4 ? h.friksjon - 3 : 0;
          legg('kalk', x, sterk);
          if (sterk) legg('treff', x, sterk);
          break;
        }
        case 'glipp':
          legg('stein', hoyreHoyt ? -0.1 : 0.1, h.kostnad > 0 ? 1 : 0);
          break;
        case 'utstyrBrukt':
          if (h.utstyr === 'kalk') legg('kalksky');
          break;
        case 'protestGodtatt':
          if (h.reddet) toem();
          break;
        case 'ferdig':
          if (h.resultat.utfall === 'falt') {
            legg('stein', 0, 1);
            legg('fump');
          }
          break;
        default:
          break;
      }
    },

    ramme(dt: number, t: Tilstand | null) {
      if (dod || rolig) return;
      const d = Math.min(0.1, Math.max(0, dt));
      if (!t) {
        toem();
        if (styrke > 0) vert.beOmRamme();
        styrke = 0;
        vaer.skjul();
        return;
      }

      if (ko.length) {
        const igjen: typeof ko = [];
        for (const k of ko) {
          k.om -= d;
          if (k.om > 0) igjen.push(k);
          else fyr(k.slag, k.x, k.sterk, t.figur);
        }
        ko = igjen;
        vert.beOmRamme();
      }
      if (sverm.antall() > 0) {
        sverm.flytt(d);
        vert.beOmRamme();
      }

      // Weather. It dies down a little after the run has ended, so the result screen can rest.
      ferdigTid = t.fase === 'ferdig' ? ferdigTid + d : 0;
      const mot = t.vatt && ferdigTid < 8 ? 1 : 0;
      if (styrke !== mot) styrke = mot > styrke ? Math.min(1, styrke + d / 1.5) : Math.max(0, styrke - d / 2);
      if (styrke > 0) {
        const tak = TAK[vert.kvalitet];
        vaer.tegn(vert, d, Math.round(tak.sno * styrke), Math.round(tak.vind * styrke));
        vert.beOmRamme();
      } else if (vaer.synlig()) {
        vaer.skjul();
        vert.beOmRamme();
      }
    },

    avslutt() {
      dod = true;
      ko = [];
      sverm.avslutt();
      vaer.avslutt();
    },
  };
};
