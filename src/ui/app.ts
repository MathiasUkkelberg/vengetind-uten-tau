// Connects the engine to the screens, the input and the listeners (scene, figures, fx, sound).
// DOM first, listeners after: feedback is on screen in the same task as the key press.
import balanseFil from '../data/balance.json';
import { lastBank } from '../data/lastbank';
import { lagMotor, osloDato } from '../engine/index';
import { matcher, normaliser } from '../matching/index';
import {
  VARIGHET, fallMoh, snuMoh,
  type Balanse, type Bank, type Handling, type Hendelse, type Lyd, type Motor, type ReplikkNokkel,
  type SkjermNavn, type Terreng, type Tilstand,
} from '../contracts';
import { finn, fokuser, knapp, lag, settAttr, settTekst } from './dom';
import { lagFjell } from './fjell';
import { folgFlate, friFlate } from './flate';
import { lagHylleSkjerm, vaerTekst } from './hylle';
import { lagKlatreSkjerm } from './klatring';
import { lagLagring } from './lagring';
import { lagLyttere } from './lyttere';
import { lagResultatSkjerm } from './resultat';
import { etikett, lagReplikkvelger, t, uten } from './tekst';

const balanse = balanseFil as Balanse;
/** The climber pops up out of the snow about 2.8 s after the fall starts, a little after VARIGHET.fall. */
const FALL_FOR_RESULTAT = VARIGHET.fall + 700;
const FIGUR = 'pal';

/** When one action gives several events, the first of these that applies gets the spoken line. */
const PRIORITET: readonly ReplikkNokkel[] = [
  'topp', 'snudde', 'falt', 'turid', 'hylle', 'uvaerTraff', 'pumpe95', 'uvaerNaermerSeg', 'pumpe80', 'hvilte', 'pumpe50',
  'brukt', 'gunnvor', 'glipp', 'byttet', 'nesten', 'marin', 'riktigHoy', 'videre', 'start', 'riktigLav', 'grepValgt',
];
/** Small talk: only now and then, so there is never a joke on every move. */
const SMAPRAT: ReadonlySet<ReplikkNokkel> = new Set(['riktigLav', 'grepValgt']);

export function lagApp(app: HTMLElement, params: URLSearchParams) {
  const redusert = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const skjermer: Record<SkjermNavn, HTMLElement> = {
    start: finn('[data-skjerm="start"]', app),
    klatring: finn('[data-skjerm="klatring"]', app),
    hylle: finn('[data-skjerm="hylle"]', app),
    resultat: finn('[data-skjerm="resultat"]', app),
  };
  const fjellElement = finn('.fjell', app);
  const hud = finn('.hud', app);
  const hudMoh = finn('.hud-moh', app);
  const hudPumpe = finn('.hud-pumpe', app);
  const hudUvaer = finn('.hud-uvaer', app);
  const pause = finn('.pause', app);
  const opplesning = finn('.kun-skjermleser', app);

  // ---------- Static text ----------
  const mohTall = finn('span', hudMoh);
  const [forMoh = '', etterMoh = ''] = t('hud.moh').split('{moh}');
  hudMoh.replaceChildren(forMoh, mohTall, etterMoh);
  hudPumpe.setAttribute('aria-label', uten(t('hud.pumpe').replace('%', '')));

  const startskjerm = skjermer.start;
  const undertekst = finn('.undertekst', startskjerm);
  const startknapp = finn<HTMLButtonElement>('.knapp', startskjerm);
  const bunntekst = finn('.bunntekst', startskjerm);
  bunntekst.replaceChildren(lag('p', {}, t('start.advarsel')), lag('p', {}, t('start.terrengdata')));

  const fortsett = knapp('fortsett', 'primar', t('pause.fortsett'));
  pause.replaceChildren(lag('p', {}, t('pause.tittel')), fortsett);
  pause.setAttribute('role', 'dialog');
  pause.setAttribute('aria-modal', 'true');
  pause.setAttribute('aria-label', etikett('pause.tittel'));

  // ---------- State ----------
  const lyttere = lagLyttere();
  const fjell = lagFjell(app, fjellElement, lyttere, redusert);
  const lagring = lagLagring();
  const replikkFor = lagReplikkvelger(FIGUR);
  let motor: Motor | undefined;
  let bank: Bank | undefined;
  let tilstand: Tilstand | null = null;
  let synlig: SkjermNavn = 'start';
  let pauset = false;
  let beroring = false;
  let visHint = false;
  let pratetSist = false;
  let hylleLinje = '';
  let sluttLinje = '';
  let vistMoh = 0;
  let utsatt: { timer: ReturnType<typeof setTimeout>; kjor: () => void; tidligst: number } | undefined;
  let lyd: Lyd | undefined;
  let har3d = false;

  const klatring = lagKlatreSkjerm(skjermer.klatring, balanse, { velg, svar, byttGrep });
  const hylle = lagHylleSkjerm(skjermer.hylle, balanse, {
    hvil: () => utfor({ type: 'HVIL' }),
    videre: () => utfor({ type: 'KLATRE_VIDERE' }),
    snu: () => utfor({ type: 'SNU' }),
  });
  const resultat = lagResultatSkjerm(skjermer.resultat);

  // ---------- Drawing ----------
  function tegnPumpe(): void {
    const pumpe = tilstand?.pumpe ?? 0;
    app.style.setProperty('--pumpe', (pumpe / 100).toFixed(3));
    settAttr(app, 'data-pumpe', pumpe >= 95 ? '95' : pumpe >= 80 ? '80' : pumpe >= 50 ? '50' : 'rolig');
    const heltall = String(Math.floor(pumpe));
    if (hudPumpe.getAttribute('aria-valuenow') !== heltall) {
      hudPumpe.setAttribute('aria-valuenow', heltall);
      hudPumpe.setAttribute('aria-valuetext', t('hud.pumpe', { pumpe: heltall }));
    }
  }

  function tegn(): void {
    const s = tilstand;
    settAttr(app, 'data-fase', s?.fase ?? 'start');
    settAttr(app, 'data-seksjon', String(s?.seksjon ?? 0));
    settAttr(app, 'data-vatt', s?.vatt ? 'true' : undefined);
    settAttr(app, 'data-utfall', s?.resultat?.utfall);
    app.style.setProperty('--uvaer', s ? (s.vatt ? 1 : Math.min(1, s.minutter / s.uvaerMin)).toFixed(3) : '0');
    tegnPumpe();
    if (!s) return;
    settTekst(hudUvaer, vaerTekst(s));
    const q = s.fase === 'svarer' && s.aktivt ? bank?.hent(s.aktivt.sporsmalId) : undefined;
    klatring.tegn(s, q);
    if (s.fase === 'velgGrep' || s.fase === 'svarer') visSkjerm('klatring');
    else if (s.fase === 'hylle') {
      if (synlig === 'hylle') tegnHylle(s);
      else senere(VARIGHET.flytt, () => visSkjerm('hylle'));
    } else {
      const utfall = s.resultat!.utfall;
      const ms = utfall === 'snudde' ? 0 : !har3d ? 1200 : utfall === 'falt' ? FALL_FOR_RESULTAT : VARIGHET.topp;
      // The fall is never cut short: the climber has to get out of the snow before the result covers the mountain.
      senere(ms, () => visSkjerm('resultat'), utfall === 'falt' ? Infinity : 1000);
    }
  }

  const tegnHylle = (s: Tilstand) => hylle.vis(s, hylleLinje, visHint && s.seksjon === 0 ? t('hint.hylle') : '');

  /**
   * Lets the climber arrive, fall or look around before the screen changes. A tap or Enter skips the wait, but not
   * before `hoppEtter` ms, so the second half of a double tap on "Svar" doesn't count.
   */
  function senere(ms: number, kjor: () => void, hoppEtter = 350): void {
    avbrytUtsatt();
    // Reduced motion shows end poses at once: nothing to wait for on a ledge, a short beat before the result.
    const vent = !redusert ? ms : ms > VARIGHET.flytt ? 150 : 0;
    if (!vent) return kjor();
    utsatt = { timer: setTimeout(hopp, vent), kjor, tidligst: performance.now() + hoppEtter };
  }
  function avbrytUtsatt(): void {
    clearTimeout(utsatt?.timer);
    utsatt = undefined;
  }
  function hopp(): void {
    const kjor = utsatt?.kjor;
    avbrytUtsatt();
    kjor?.();
  }
  const hoppSelv = (): boolean => {
    if (!utsatt || performance.now() < utsatt.tidligst) return false;
    hopp();
    return true;
  };

  function visSkjerm(navn: SkjermNavn): void {
    if (navn === synlig) return;
    avbrytUtsatt();
    synlig = navn;
    for (const [n, element] of Object.entries(skjermer)) element.hidden = n !== navn;
    hud.hidden = navn === 'start' || navn === 'resultat';
    if (navn === 'hylle' && tilstand) {
      hylle.vern();
      tegnHylle(tilstand);
      fokuser(hylle.tittel);
      // The hints have done their job once somebody has reached a ledge.
      lagring.skriv({ hintSett: true });
    } else if (navn === 'resultat' && tilstand?.resultat && bank) {
      resultat.vis(tilstand.resultat, bank, sluttLinje);
      fokuser(resultat.tittel);
    }
    requestAnimationFrame(malFriFlate);
  }

  function malFriFlate(): void {
    const dekker: Parameters<typeof friFlate>[1][number][] = [];
    const med = (element: Element | null, side: 'topp' | 'bunn' | 'panel') => {
      if (element) dekker.push({ boks: element.getBoundingClientRect(), side });
    };
    if (!hud.hidden) med(hud, 'topp');
    if (synlig === 'start') {
      med(startskjerm.querySelector('.tittel'), 'topp');
      med(undertekst, 'topp');
      med(startknapp, 'bunn');
      med(bunntekst, 'bunn');
    } else {
      med(skjermer[synlig].querySelector(synlig === 'klatring' ? '.panel' : `.${synlig}`), 'panel');
    }
    const flate = friFlate(fjellElement.getBoundingClientRect(), dekker);
    if (flate.bredde > 40 && flate.hoyde > 40) fjell.settFriFlate(flate);
  }

  /** Read out politely: cleared first, so the same sentence is announced again. */
  let koe: string[] = [];
  function lesOpp(tekst: string): void {
    if (!koe.length) {
      opplesning.textContent = '';
      setTimeout(() => {
        opplesning.textContent = koe.join(' ');
        koe = [];
      }, 50);
    }
    koe.push(/[.!?…]$/.test(tekst) ? tekst : `${tekst}.`);
  }

  // ---------- Events ----------
  function replikkNokkel(h: Hendelse, s: Tilstand): ReplikkNokkel | undefined {
    switch (h.type) {
      case 'turStartet': return 'start';
      case 'grepValgt': return s.seksjon === 2 ? 'marin' : 'grepValgt';
      case 'riktig': return h.nesten ? 'nesten' : h.friksjon >= 4 ? 'riktigHoy' : 'riktigLav';
      // Gunnvor shows up when somebody keeps missing on the same hold.
      case 'glipp': return (s.logg.at(-1)?.glipp ?? 0) >= 3 ? 'gunnvor' : 'glipp';
      case 'brukt': return 'brukt';
      case 'byttet': return 'byttet';
      case 'pumpeTerskel': return `pumpe${h.niva}`;
      case 'uvaerNaermerSeg': return 'uvaerNaermerSeg';
      case 'uvaerTraff': return 'uvaerTraff';
      // Tante Turid overtakes you on every other ledge.
      case 'hylleNadd': return h.seksjon % 2 ? 'turid' : 'hylle';
      case 'hvilte': return 'hvilte';
      case 'videre': return h.seksjon === 2 ? 'marin' : 'videre';
      case 'ferdig': return h.resultat.utfall;
      default: return undefined;
    }
  }

  function velgLinje(hendelser: readonly Hendelse[], s: Tilstand): string {
    const nokler = hendelser.map((h) => replikkNokkel(h, s));
    const nokkel = PRIORITET.find((n) => nokler.includes(n));
    if (!nokkel || (SMAPRAT.has(nokkel) && (pratetSist || Math.random() < 0.5))) return '';
    return replikkFor(nokkel);
  }

  function behandle(hendelser: readonly Hendelse[]): void {
    const s = tilstand!;
    const linje = velgLinje(hendelser, s);
    const forsteTur = visHint && s.seksjon === 0;
    let hint = '';
    let svarfeil = false;
    let nyFaseGrep = false;

    for (const h of hendelser) {
      switch (h.type) {
        case 'grepVist':
          nyFaseGrep = true;
          if (forsteTur && !s.logg.length) hint = t('hint.velgGrep');
          break;
        case 'grepValgt':
          klatring.tomMelding();
          if (forsteTur && s.logg.length === 1) hint = t('hint.svar');
          break;
        case 'riktig': {
          const tekst = t(h.nesten ? 'svar.nesten' : 'svar.riktig', { svar: h.svar.s });
          klatring.melding(h.nesten ? 'nesten' : 'riktig', tekst, h.friksjon, h.friksjon >= 4 ? t('svar.spenstig') : '');
          klatring.tomSvar();
          lesOpp(tekst);
          lesOpp(t(`friksjon.${h.friksjon}`));
          lesOpp(t('hud.moh', { moh: h.tilMoh }));
          break;
        }
        case 'glipp':
        case 'brukt': {
          const tekst = t(`svar.${h.type}`, { svar: h.tekst });
          klatring.melding(h.type, tekst);
          svarfeil = true;
          lesOpp(tekst);
          break;
        }
        case 'byttet':
          klatring.tomMelding();
          klatring.tomSvar();
          break;
        case 'pumpeTerskel': lesOpp(t('hud.pumpe', { pumpe: h.niva })); break;
        case 'uvaerNaermerSeg': lesOpp(t('hud.uvaerOm', { min: h.minutterIgjen })); break;
        case 'uvaerTraff': lesOpp(t('hud.uvaerHer')); break;
        case 'hylleNadd':
          hylleLinje = linje;
          lesOpp(t('hylle.tittel', { moh: h.moh }));
          lesOpp(t('hylle.snuGir', { snuMoh: snuMoh(h.seksjon) }));
          lesOpp(t('hylle.fallGir', { fallMoh: fallMoh(h.seksjon + 1) }));
          break;
        case 'hvilte':
          hylleLinje = linje;
          lesOpp(t('hud.pumpe', { pumpe: Math.floor(h.pumpe) }));
          break;
        case 'ferdig':
          sluttLinje = linje;
          // While the climber is still falling, the panel says what happened.
          if (h.resultat.utfall === 'falt') klatring.melding('glipp', t('resultat.falt'));
          lesOpp(t(`resultat.${h.resultat.utfall}`));
          lesOpp(t('resultat.moh', { moh: h.resultat.moh }));
          break;
      }
    }

    // A new hold or a new set of holds wipes the old line; otherwise it stays until there is a new one.
    if (hint || linje || hendelser.some((h) => h.type === 'grepValgt' || h.type === 'grepVist')) klatring.si(linje, hint);
    pratetSist = linje !== '';

    tegn();
    for (const h of hendelser) lyttere.hendelse(h, s);

    if (svarfeil && s.fase === 'svarer') klatring.merkSvar();
    // Keep the phone keyboard open between moves; with a keyboard, put focus next to the holds (1, 2, 3 or Tab).
    if (nyFaseGrep && s.fase === 'velgGrep' && !(beroring && document.activeElement === klatring.felt)) fokuser(klatring.rad);
  }

  function utfor(handling: Handling): void {
    if (!motor || !tilstand || pauset) return;
    const forrige = tilstand;
    const steg = motor.reduser(forrige, handling);
    if (steg.tilstand === forrige && !steg.hendelser.length) return;
    tilstand = steg.tilstand;
    if (handling.type === 'TIKK' && !steg.hendelser.length) tegnPumpe();
    else behandle(steg.hendelser);
  }

  function velg(indeks: 0 | 1 | 2): void {
    if (tilstand?.fase !== 'velgGrep' || synlig !== 'klatring') return;
    klatring.tomSvar();
    utfor({ type: 'VELG_GREP', indeks });
    // Synchronous, inside the tap: iOS only opens the keyboard then.
    if ((tilstand.fase as string) === 'svarer') fokuser(klatring.felt);
  }

  function svar(tekst: string): void {
    if (tilstand?.fase !== 'svarer') return;
    if (!tekst.trim()) return fokuser(klatring.felt);
    utfor({ type: 'SVAR', tekst });
  }

  function byttGrep(): void {
    if (tilstand?.fase === 'svarer') utfor({ type: 'BYTT_GREP' });
  }

  function nySeed(): number {
    const fraLenke = params.get('seed') ?? '';
    const tall = Number(fraLenke);
    if (/^\d{1,10}$/.test(fraLenke) && tall <= 0xffffffff) return tall;
    return crypto.getRandomValues(new Uint32Array(1))[0]!;
  }

  function startTur(): void {
    if (!motor) return;
    avbrytUtsatt();
    const steg = motor.start({
      modus: 'fritur', seed: nySeed(), dato: osloDato(Date.now()), figur: FIGUR, sekk: [], roligTempo: false,
    });
    tilstand = steg.tilstand;
    vistMoh = tilstand.moh;
    settTekst(mohTall, String(vistMoh));
    visHint = !lagring.les().hintSett;
    pratetSist = false;
    klatring.tomMelding();
    klatring.tomSvar();
    behandle(steg.hendelser);
  }

  // ---------- Pause ----------
  function settPause(paa: boolean): void {
    pauset = paa;
    settAttr(app, 'data-pause', paa ? 'true' : undefined);
    pause.hidden = !paa;
    skjermer.klatring.inert = paa;
    hud.inert = paa;
    finn('.sporsmal', skjermer.klatring).hidden = paa;
    if (paa) fokuser(fortsett);
    else if (tilstand?.fase === 'svarer') fokuser(klatring.felt);
  }
  fortsett.addEventListener('click', () => settPause(false));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && tilstand?.fase === 'svarer') settPause(true);
  });

  // ---------- Input ----------
  const laasOpp = () => {
    try {
      lyd?.laasOpp();
    } catch (feil) {
      console.warn('lyd feilet', feil);
    }
  };
  app.addEventListener('click', laasOpp, true);
  document.addEventListener('pointerdown', (e) => {
    beroring = e.pointerType === 'touch';
    hoppSelv();
  }, true);
  document.addEventListener('keydown', (e) => {
    laasOpp();
    if (e.key === 'Enter' && e.repeat) return e.preventDefault();
    if ((e.key === 'Escape' || (e.key === 'Enter' && e.target !== klatring.felt)) && hoppSelv()) return;
    if (pauset || synlig !== 'klatring' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (tilstand?.fase === 'velgGrep' && /^[123]$/.test(e.key)) {
      e.preventDefault();
      velg((Number(e.key) - 1) as 0 | 1 | 2);
    } else if (tilstand?.fase === 'svarer' && e.key.length === 1 && e.key !== ' ' && document.activeElement !== klatring.felt) {
      fokuser(klatring.felt);
    }
  });
  resultat.igjen.addEventListener('click', startTur);
  startknapp.addEventListener('click', () => {
    if (startknapp.dataset.handling === 'prov-igjen') void lastInn();
    else startTur();
  });

  // ---------- Loading: silhouette and button, then the questions, then the 3D scene ----------
  async function lastInn(): Promise<void> {
    startknapp.disabled = true;
    startknapp.dataset.handling = 'start';
    settTekst(startknapp, t('start.laster'));
    settTekst(undertekst, t('start.undertekst'));
    let mockTerreng: (() => Promise<Terreng>) | undefined;
    try {
      if (import.meta.env.DEV && params.has('mock')) {
        const mock = await import('../mocks');
        bank = mock.MOCK_BANK;
        motor = mock.lagMockMotor({ bank, balanse });
        mockTerreng = async () => mock.lagMockTerreng();
      } else {
        bank = await lastBank();
        motor = lagMotor({ bank, matcher, normaliser, balanse });
      }
    } catch (feil) {
      console.warn('spørsmålene kunne ikke lastes', feil);
      settTekst(undertekst, t('feil.lasting'));
      settTekst(startknapp, t('feil.provIgjen'));
      startknapp.dataset.handling = 'prov-igjen';
      startknapp.disabled = false;
      return;
    }
    settTekst(startknapp, t('start.klatre'));
    startknapp.disabled = false;
    if (params.get('visning') === '2d') return;
    // Without WebGL the 2D view simply stays; last3d has already said why in the console.
    har3d = await fjell.last3d(mockTerreng);
    if (har3d) malFriFlate();
  }

  fjell.vis2d();
  tegn();
  folgFlate(app, malFriFlate);
  if (typeof ResizeObserver === 'function') {
    const observator = new ResizeObserver(() => malFriFlate());
    for (const element of app.querySelectorAll('.fjell, .hud, .panel, .hylle, .resultat')) observator.observe(element);
  }
  import('../audio/index')
    .then((modul) => {
      lyd = modul.lagLyd();
      lyttere.legg(lyd);
    })
    .catch((feil) => console.warn('lyd er ikke tilgjengelig', feil));
  void lastInn();

  return {
    /** Called by main.ts every animation frame. */
    ramme(dt: number): void {
      if (tilstand?.fase === 'svarer' && !pauset && !document.hidden && dt > 0) utfor({ type: 'TIKK', dt });
      if (tilstand) {
        // The altitude counts up as you climb, and runs down when you fall.
        const maal = tilstand.resultat?.moh ?? tilstand.moh;
        if (vistMoh !== maal) {
          vistMoh += (maal - vistMoh) * (redusert ? 1 : Math.min(1, dt * 8));
          if (Math.abs(maal - vistMoh) < 1) vistMoh = maal;
          settTekst(mohTall, String(Math.round(vistMoh)));
        }
      }
      lyttere.ramme(dt, tilstand);
    },
  };
}
