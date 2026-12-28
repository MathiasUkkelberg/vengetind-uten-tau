// Procedural sound. Owner: lyd-tekst.
// Nothing exists before laasOpp() is called from a tap. ui stores mute and volumes and passes them on here.
// Sound never throws into the page: a bad moment costs the sounds of that moment, nothing more.
import { VARIGHET, gunnvorSer, type Hendelse, type LagLyd, type Tilstand } from '../contracts';
import { lagBakgrunn, type Bakgrunn } from './bakgrunn';
import { endelig, lagGraf, type Graf } from './graf';
import * as l from './lyder';

const FALL_TREFF = (VARIGHET.fall * 0.8) / 1000;   // the same moment as in figures and scene
const REDUSERT_TREFF = 0.15;

type AudioContextKlasse = new () => AudioContext;

/** For every entry point, timer and listener. */
const trygt = (f: () => void): void => {
  try {
    f();
  } catch {
    // Silence is the only acceptable failure.
  }
};

export const lagLyd: LagLyd = () => {
  let ctx: AudioContext | undefined;
  let graf: Graf | undefined;
  let bakgrunn: Bakgrunn | undefined;
  let dempet = false;
  const volum = { effekter: 0.8, musikk: 0.6 };
  let sisteOppdatering = -1;
  /** Sounds of a fall in progress, so a protest can cut them off. */
  let fallbuss: GainNode | undefined;
  let sovner: ReturnType<typeof setTimeout> | undefined;

  const skjult = () => typeof document !== 'undefined' && document.hidden;
  const taus = (lovnad: Promise<void> | undefined) => void lovnad?.catch(() => {});
  const vekk = () => {
    clearTimeout(sovner);
    // iOS may report 'interrupted'; anything that isn't running gets a new attempt.
    if (ctx && !dempet && !skjult() && ctx.state !== 'running') taus(ctx.resume());
  };
  const sov = () => {
    if (ctx && ctx.state !== 'closed') taus(ctx.suspend());
  };

  /** Set when the levels could not be scheduled; hendelse and ramme try again. */
  let nivaaVenter = false;
  /** Squared, so the slider feels even to the ear. */
  const settNivaa = () => trygt(() => {
    if (!graf) return;
    nivaaVenter = true;
    const t = graf.ctx.currentTime;
    if (!endelig(t)) return;
    graf.effekter.gain.setTargetAtTime(volum.effekter ** 2, t, 0.02);
    graf.musikk.gain.setTargetAtTime(volum.musikk ** 2, t, 0.02);
    graf.hoved.gain.setTargetAtTime(dempet ? 0 : 1, t, 0.015);
    nivaaVenter = false;
  });

  const vedSynlighet = () => trygt(() => (skjult() ? sov() : vekk()));
  const harDokument = typeof document !== 'undefined';
  if (harDokument) trygt(() => document.addEventListener('visibilitychange', vedSynlighet));

  const stoppFall = () => {
    if (!fallbuss || !graf) return;
    const buss = fallbuss;
    fallbuss = undefined;
    const t = graf.ctx.currentTime;
    // Without a clock there is no fade, but the bus still goes.
    if (endelig(t)) trygt(() => buss.gain.setTargetAtTime(0, t, 0.03));
    setTimeout(() => trygt(() => buss.disconnect()), 300);
  };

  const redusert = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function spill(g: Graf, h: Hendelse, tilstand: Tilstand): void {
    if (h.type === 'turStartet' || (h.type === 'protestGodtatt' && h.reddet)) stoppFall();
    const t = g.ctx.currentTime + 0.01;
    if (!endelig(t)) return;
    switch (h.type) {
      case 'turStartet': l.start(g, t); break;
      case 'grepValgt': l.velg(g, t); break;
      case 'riktig': l.riktig(g, t, h.friksjon); break;
      case 'glipp':
        if (h.kostnad === 0) l.gratisGlipp(g, t);
        else l.glipp(g, t);
        // From the third miss on the same hold, Gunnvor has something to say about each one.
        if (tilstand.fase === 'svarer' && gunnvorSer(tilstand)) l.geit(g, t + 0.45);
        break;
      case 'brukt': l.brukt(g, t); break;
      case 'byttet': l.byttet(g, t); break;
      case 'utstyrBrukt':
        if (h.utstyr === 'kalk') l.kalk(g, t, 0.45);
        else l[h.utstyr](g, t);
        break;
      case 'protestGodtatt': l.protest(g, t); break;
      case 'seksjonBonus': l.bonus(g, t + 0.35); break;
      case 'uvaerNaermerSeg': l.varsel(g, t); break;
      case 'uvaerTraff': l.torden(g, t); break;
      case 'hylleNadd': l.hylle(g, t + VARIGHET.flytt / 1000); break;
      case 'hvilte': if (h.termos) l.termos(g, t); l.hvil(g, t); break;
      case 'videre': l.videre(g, t); break;
      case 'ferdig':
        if (h.resultat.utfall === 'topp') l.topp(g, t + 0.3);
        else if (h.resultat.utfall === 'snudde') l.snudd(g, t);
        else {
          stoppFall();
          fallbuss = g.ctx.createGain();
          fallbuss.connect(g.effekter);
          const treff = redusert() ? REDUSERT_TREFF : FALL_TREFF;
          l.fall(g, t, treff, fallbuss);
          // She looks down once the snow has settled.
          l.geit(g, t + treff + 1, fallbuss);
        }
        break;
      default: break;
    }
  }

  function bygg(): void {
    const global = globalThis as unknown as { AudioContext?: AudioContextKlasse; webkitAudioContext?: AudioContextKlasse };
    const Klasse = global.AudioContext ?? global.webkitAudioContext;
    if (!Klasse) return;
    const ny = new Klasse();
    // Kept only if the whole graph was built, so that a later tap can try again.
    try {
      const nyGraf = lagGraf(ny);
      bakgrunn = lagBakgrunn(nyGraf);
      graf = nyGraf;
      ctx = ny;
    } catch (feil) {
      taus(ny.close());
      throw feil;
    }
  }

  return {
    laasOpp() {
      trygt(() => {
        if (!ctx) {
          bygg();
          if (!ctx) return;
          settNivaa();
          if (dempet || skjult()) return sov();
        }
        vekk();
      });
    },
    settDempet(verdi) {
      trygt(() => {
        dempet = verdi;
        settNivaa();
        clearTimeout(sovner);
        // Let the short fade finish, then stop the clock altogether.
        if (dempet) sovner = setTimeout(() => trygt(sov), 120);
        else vekk();
      });
    },
    settVolum(hva, v) {
      trygt(() => {
        volum[hva] = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : volum[hva];
        settNivaa();
      });
    },
    hendelse(h, t) {
      trygt(() => {
        if (nivaaVenter) settNivaa();
        if (graf && !dempet && !skjult()) spill(graf, h, t);
      });
    },
    ramme(_dt, t) {
      trygt(() => {
        if (nivaaVenter) settNivaa();
        if (!graf || !bakgrunn || dempet || skjult()) return;
        const nu = graf.ctx.currentTime;
        if (!endelig(nu)) return;
        // Ten times a second is plenty, and keeps the automation lists short. A clock that went back starts over.
        if (nu >= sisteOppdatering && nu - sisteOppdatering < 0.1) return;
        sisteOppdatering = nu;
        bakgrunn.oppdater(t, nu, 0.25);
      });
    },
    avslutt() {
      trygt(() => {
        const gammel = ctx;
        ctx = undefined;
        graf = undefined;
        bakgrunn = undefined;
        fallbuss = undefined;
        nivaaVenter = false;
        sisteOppdatering = -1;
        clearTimeout(sovner);
        if (harDokument) document.removeEventListener('visibilitychange', vedSynlighet);
        if (gammel && gammel.state !== 'closed') taus(gammel.close());
      });
    },
  };
};
