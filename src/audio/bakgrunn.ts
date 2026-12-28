// Everything that follows the state rather than single events: wind, rain, the body and the music.
// All of it is derived from Tilstand, so it is right after a reload and after a protest.
import { TOPP_MOH, type Tilstand } from '../contracts';
import { endelig, sus, tone, type Graf } from './graf';
import { lagMusikk } from './musikk';

export interface Niva {
  vind: number;        // gain of the wind
  vindF: number;       // where the wind sits, Hz
  ul: number;          // gain of the whistle high up
  regn: number;
  /** Seconds between heartbeats, 0 = not heard. */
  puls: number;
  pulsStyrke: number;
  /** Music layers, 1–6, one per section. 0 = silent. */
  lag: number;
}

const mellom = (a: number, b: number, andel: number): number => a + (b - a) * Math.min(1, Math.max(0, andel));

const tall = (x: number): number => (Number.isFinite(x) ? x : 0);

/** Pure: what the mountain and the body should sound like. `t` null = start screen. */
export function niva(t: Tilstand | null): Niva {
  if (!t) return { vind: 0.1, vindF: 380, ul: 0, regn: 0, puls: 0, pulsStyrke: 0, lag: 1 };
  const hoyde = tall((t.moh - 526) / (TOPP_MOH - 526));
  // The last 40 % before the storm: the wind tells you before the number does.
  const paVei = t.vatt ? 1 : Math.min(1, Math.max(0, (tall(t.minutter / t.uvaerMin) - 0.6) / 0.4));
  const klatrer = t.fase === 'velgGrep' || t.fase === 'svarer';
  const trett = klatrer && t.pumpe >= 50 ? (t.pumpe - 50) / 50 : -1;
  return {
    vind: mellom(0.1, 0.24, hoyde) * (1 + paVei * 0.4 + (t.vatt ? 0.3 : 0)),
    vindF: mellom(360, 800, hoyde) + paVei * 200,
    ul: Math.max(0, hoyde - 0.5) * 0.08 + (t.vatt ? 0.05 : 0),
    regn: t.vatt ? 0.08 : 0,
    puls: trett < 0 ? 0 : mellom(0.95, 0.46, trett),
    pulsStyrke: trett < 0 ? 0 : mellom(0.22, 0.45, trett),
    // A fall leaves only the wind.
    lag: t.resultat?.utfall === 'falt' ? 0 : Math.min(6, tall(t.seksjon) + 1),
  };
}

export interface Bakgrunn {
  /** Set levels and schedule everything that starts before `nu + horisont`. */
  oppdater(t: Tilstand | null, nu: number, horisont?: number): void;
}

/** A looped noise through one filter, with a gain that starts at silence. */
function strom(g: Graf, type: BiquadFilterType, f: number, q: number) {
  const kilde = g.ctx.createBufferSource();
  kilde.buffer = g.stoy;
  kilde.loop = true;
  const filter = g.ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = f;
  filter.Q.value = q;
  const v = g.ctx.createGain();
  v.gain.value = 0;
  kilde.connect(filter).connect(v).connect(g.effekter);
  kilde.start();
  return { filter, v };
}

export function lagBakgrunn(g: Graf): Bakgrunn {
  const vind = strom(g, 'bandpass', 380, 0.7);
  const ul = strom(g, 'bandpass', 900, 14);
  const regn = strom(g, 'highpass', 3200, 0.5);
  const musikk = lagMusikk(g);
  let nesteSlag = 0;
  let nestePust = 0;
  let inn = true;

  const hjerte = (t: number, styrke: number) => {
    for (const [d, s, f] of [[0, 1, 105], [0.16, 0.7, 90]] as const) {
      tone(g, { t: t + d, f, til: 52, varighet: 0.13, styrke: styrke * s });
      sus(g, { t: t + d, f: 320, filter: 'lowpass', varighet: 0.07, styrke: styrke * s * 0.6 });
    }
  };

  return {
    oppdater(t, nu, horisont = 0.15) {
      // A bad time stored in nesteSlag or in the music would silence them for good.
      if (!endelig(nu, horisont)) return;
      const n = niva(t);
      // Two slow waves that never line up make gusts.
      const kast = 1 + 0.28 * Math.sin(nu * 0.61) + 0.18 * Math.sin(nu * 1.73 + 2);
      vind.v.gain.setTargetAtTime(n.vind * kast, nu, 0.4);
      vind.filter.frequency.setTargetAtTime(n.vindF * (0.9 + 0.1 * kast), nu, 0.4);
      ul.v.gain.setTargetAtTime(n.ul * Math.max(0, kast - 0.6), nu, 0.5);
      ul.filter.frequency.setTargetAtTime(850 + 180 * Math.sin(nu * 0.37), nu, 0.5);
      regn.v.gain.setTargetAtTime(n.regn, nu, 0.8);

      if (!n.puls) {
        nesteSlag = nestePust = 0;
        inn = true;
      } else {
        if (nesteSlag < nu || nesteSlag > nu + horisont + 2) nesteSlag = nu + 0.02;
        if (nestePust < nu || nestePust > nu + horisont + 2) nestePust = nu + 0.25;
        while (nesteSlag < nu + horisont) {
          hjerte(nesteSlag, n.pulsStyrke);
          nesteSlag += n.puls;
        }
        while (nestePust < nu + horisont) {
          const lengde = n.puls * 1.5;
          sus(g, {
            t: nestePust, f: inn ? 1100 : 800, til: inn ? 1700 : 500, q: 1.4,
            varighet: lengde * 0.9, styrke: n.pulsStyrke * 0.45, anslag: lengde * 0.35,
          });
          inn = !inn;
          nestePust += lengde;
        }
      }

      musikk.oppdater(n.lag, nu, horisont);
    },
  };
}
