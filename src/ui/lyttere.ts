// Scene, figures, fx and audio are optional: every call is guarded, and a listener that throws is dropped.
import type { Hendelse, LagSceneLag, Lytter, SceneLag, Tilstand } from '../contracts';

export function lagLyttere() {
  const aktive = new Map<Lytter, (() => void) | undefined>();

  const fjern = (l: Lytter): void => {
    if (!aktive.delete(l)) return;
    try {
      l.avslutt?.();
    } catch (feil) {
      console.warn('lytter: avslutt feilet', feil);
    }
  };
  const forHver = (kall: (l: Lytter) => void): void => {
    for (const [l, vedFeil] of [...aktive]) {
      try {
        kall(l);
      } catch (feil) {
        console.warn('lytter droppet', feil);
        fjern(l);
        vedFeil?.();
      }
    }
  };

  return {
    legg(l: Lytter, vedFeil?: () => void): void {
      aktive.set(l, vedFeil);
    },
    fjern,
    har: (l: Lytter): boolean => aktive.has(l),
    hendelse: (h: Hendelse, t: Tilstand): void => forHver((l) => l.hendelse(h, t)),
    ramme: (dt: number, t: Tilstand | null): void => forHver((l) => l.ramme?.(dt, t)),
  };
}

const tomt: SceneLag = { hendelse() {}, ramme() {}, avslutt() {} };

/** The scene drives figures and fx itself, so they are guarded here before it gets them. */
export const trygtLag = (lagFabrikk: LagSceneLag): LagSceneLag => (vert) => {
  let lag: SceneLag;
  try {
    lag = lagFabrikk(vert);
  } catch (feil) {
    console.warn('scenelag kunne ikke lages', feil);
    return tomt;
  }
  let dod = false;
  const prov = (kall: () => void) => {
    if (dod) return;
    try {
      kall();
    } catch (feil) {
      dod = true;
      console.warn('scenelag droppet', feil);
    }
  };
  return {
    hendelse: (h, t) => prov(() => lag.hendelse(h, t)),
    ramme: (dt, t) => prov(() => lag.ramme(dt, t)),
    avslutt: () => {
      dod = false;
      prov(() => lag.avslutt());
    },
  };
};
