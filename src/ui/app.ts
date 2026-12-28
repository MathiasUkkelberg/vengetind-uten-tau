// Connects the engine to the screens, the input and the listeners (scene, figures, fx, sound).
// DOM first, listeners after: feedback is on screen in the same task as the key press.
import balanseFil from '../data/balance.json';
import { LANSERINGSDATO } from '../data/lansering';
import { lastBank } from '../data/lastbank';
import {
  dagensSeed, gyldigTilstand, lagMotor, lesDuell, lesFremgang, oppdaterFremgang, osloDato, turNummer,
} from '../engine/index';
import { matcher, normaliser } from '../matching/index';
import {
  VARIGHET, landingMoh, snuMoh, turidPaaHylle,
  type Balanse, type Bank, type DialogNavn, type Fremgang, type Handling, type Hendelse, type Lyd, type Modus,
  type Motor, type Replikk, type ReplikkNokkel, type SkjermNavn, type Terreng, type Tilstand, type Utstyr,
} from '../contracts';
import { lagDialoger, type ValgtModus } from './dialoger';
import { finn, fokuser, klikk, knapp, lag, settAttr, settTekst, vern } from './dom';
import { lagFjell } from './fjell';
import { folgFlate, friFlate } from './flate';
import { lagHylleSkjerm, vaerTekst } from './hylle';
import { holdFokus, lagKlatreSkjerm } from './klatring';
import { lagLagring, type Lagret, type Plass } from './lagring';
import { lagLyttere } from './lyttere';
import { lesSeed, modusFor, velgStart, type Duell, type StartValg } from './modus';
import { lagResultatSkjerm } from './resultat';
import { kanBrukes, utstyrNavn } from './sekk';
import { etikett, lagReplikkvelger, t, tekster, uten } from './tekst';

const balanse = balanseFil as Balanse;
/** The climber pops up out of the snow about 2.8 s after the fall starts, a little after VARIGHET.fall. */
const FALL_FOR_RESULTAT = VARIGHET.fall + 700;
/** A long wrong answer is cut in the message, so the panel keeps its height. The field has all of it. */
const MAKS_I_MELDING = 24;
const DOBBELTTRYKK_MS = 500;
/** A longer answer leaves no room for "Spenstig!": the message would take a third line on a narrow phone. */
const MAKS_MED_SKRYT = 18;

/** When one action gives several events, the first of these that applies gets the spoken line. */
const PRIORITET: readonly ReplikkNokkel[] = [
  'topp', 'snudde', 'falt', 'turid', 'hylle', 'uvaerTraff', 'pumpe95', 'uvaerNaermerSeg', 'pumpe80', 'hvilte', 'pumpe50',
  'brukt', 'gunnvor', 'glipp', 'byttet', 'nesten', 'marin', 'riktigHoy', 'videre', 'start', 'riktigLav', 'grepValgt',
];
/** Small talk: only now and then, so there is never a joke on every move. */
const SMAPRAT: ReadonlySet<ReplikkNokkel> = new Set(['riktigLav', 'grepValgt']);

const kort = (tekst: string): string => {
  const tegn = Array.from(tekst);
  return tegn.length > MAKS_I_MELDING ? `${tegn.slice(0, MAKS_I_MELDING - 1).join('')}…` : tekst;
};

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
  const lydknapp = finn<HTMLButtonElement>('.lydknapp', app);

  // ---------- Static text ----------
  const mohTall = finn('span', hudMoh);
  const [forMoh = '', etterMoh = ''] = t('hud.moh').split('{moh}');
  hudMoh.replaceChildren(forMoh, mohTall, etterMoh);
  lydknapp.setAttribute('aria-label', t('lyd.knapp'));

  const startskjerm = skjermer.start;
  const undertekst = finn('.undertekst', startskjerm);
  const startTur = finn('.start-tur', startskjerm);
  const startknapp = finn<HTMLButtonElement>('[data-handling="start"]', startskjerm);
  const startmeny = finn('.start-meny', startskjerm);
  const bunntekst = finn('.bunntekst', startskjerm);
  bunntekst.replaceChildren(lag('p', {}, t('start.advarsel')), lag('p', {}, t('start.terrengdata')));

  const fortsettKnapp = knapp('fortsett', 'primar', t('pause.fortsett'));
  pause.replaceChildren(lag('p', {}, t('pause.tittel')), fortsettKnapp);
  pause.setAttribute('role', 'dialog');
  pause.setAttribute('aria-modal', 'true');
  pause.setAttribute('aria-label', etikett('pause.tittel'));

  // ---------- State ----------
  const lyttere = lagLyttere();
  const fjell = lagFjell(app, fjellElement, lyttere, redusert);
  const lagring = lagLagring(undefined, balanse.sekk.antall);
  const seed = lesSeed(params.get('seed'));
  let replikkFor = lagReplikkvelger('pal');
  let motor: Motor | undefined;
  let bank: Bank | undefined;
  let tilstand: Tilstand | null = null;
  let synlig: SkjermNavn = 'start';
  let pauset = false;
  let beroring = false;
  let visHint = false;
  const hintVist = new Set<string>();
  let pratetSist = false;
  let hylleLinje: Replikk | undefined;
  let sluttLinje: Replikk | undefined;
  let vistMoh = 0;
  let utsatt: { timer: ReturnType<typeof setTimeout>; kjor: () => void; tidligst: number } | undefined;
  let lyd: Lyd | undefined;
  let har3d = false;
  /** The duel link waiting on the start screen, and the one the current run is played against. */
  let ventende: Duell | undefined;
  let ugyldigDuell = false;
  let duell: Duell | undefined;
  /** Progress from before the ending, put back if a protest saves the run. */
  let fremgangFor: Fremgang | undefined;
  let nytt: string[] = [];

  const klatring = lagKlatreSkjerm(skjermer.klatring, balanse, { velg, svar, byttGrep, bruk, protest });
  const hylle = lagHylleSkjerm(skjermer.hylle, balanse, {
    hvil: () => utfor({ type: 'HVIL' }),
    videre: () => utfor({ type: 'KLATRE_VIDERE' }),
    snu: () => utfor({ type: 'SNU' }),
    bruk,
  });
  const resultat = lagResultatSkjerm(skjermer.resultat, { igjen, protest, tilStart, lesOpp });

  // ---------- Drawing ----------
  function tegnPumpe(): void {
    const pumpe = tilstand?.pumpe ?? 0;
    app.style.setProperty('--pumpe', (pumpe / 100).toFixed(3));
    settAttr(app, 'data-pumpe', pumpe >= 95 ? '95' : pumpe >= 80 ? '80' : pumpe >= 50 ? '50' : 'rolig');
    const heltall = String(Math.floor(pumpe));
    // In Marinpartiet the forearm is a pressure gauge.
    const tekst = t(tilstand?.seksjon === 2 ? 'hud.trykk' : 'hud.pumpe', { pumpe: heltall });
    if (hudPumpe.getAttribute('aria-valuetext') !== tekst) {
      hudPumpe.setAttribute('aria-valuenow', heltall);
      hudPumpe.setAttribute('aria-valuetext', tekst);
      hudPumpe.setAttribute('aria-label', uten(tekst.replace(/\d+|%|\bbar\b/g, '')));
    }
  }

  const kanProtestere = (s: Tilstand): boolean =>
    !!motor && !!s.sisteGlipp && !s.harProtestert && motor.reduser(s, { type: 'PROTEST' }).tilstand !== s;

  function tegn(): void {
    const s = tilstand;
    settAttr(app, 'data-fase', s?.fase ?? 'start');
    settAttr(app, 'data-seksjon', String(s?.seksjon ?? 0));
    settAttr(app, 'data-vatt', s?.vatt ? 'true' : undefined);
    settAttr(app, 'data-utfall', s?.resultat?.utfall);
    app.style.setProperty('--uvaer', s ? (s.vatt ? 1 : Math.min(1, s.minutter / s.uvaerMin)).toFixed(3) : '0');
    tegnPumpe();
    if (!s) return;
    settAttr(app, 'data-modus', s.modus);
    settTekst(hudUvaer, vaerTekst(s));
    const q = s.fase === 'svarer' && s.aktivt ? bank?.hent(s.aktivt.sporsmalId) : undefined;
    klatring.tegn(s, q, kanProtestere(s));
    if (s.fase === 'velgGrep' || s.fase === 'svarer') {
      avbrytUtsatt();
      visSkjerm('klatring');
    } else if (s.fase === 'hylle') {
      if (synlig === 'hylle') tegnHylle(s);
      else senere(VARIGHET.flytt, () => visSkjerm('hylle'));
    } else {
      const utfall = s.resultat!.utfall;
      const ms = utfall === 'snudde' ? 0 : !har3d ? 1200 : utfall === 'falt' ? FALL_FOR_RESULTAT : VARIGHET.topp;
      // The fall is never cut short: the climber has to get out of the snow before the result covers the mountain.
      senere(ms, () => visSkjerm('resultat'), utfall === 'falt' ? Infinity : 1000);
    }
  }

  const tegnHylle = (s: Tilstand) =>
    hylle.vis(s, hylleLinje, visHint && s.seksjon === 0 ? t('hint.hylle') : '');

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
    if (navn === 'klatring') klatring.vernGrep();
    if (navn === 'hylle' && tilstand) {
      hylle.taMelding(klatring.meldingElement);
      hylle.vern();
      tegnHylle(tilstand);
      fokuser(hylle.tittel);
      // The hints have done their job once somebody has reached the second ledge.
      if (tilstand.seksjon >= 1) lagring.skriv({ hintSett: true });
    } else if (navn === 'resultat' && tilstand?.resultat && bank) {
      const r = tilstand.resultat;
      let duellTekst = '';
      if (duell && r.modus === 'duell') {
        const forskjell = r.moh - duell.data.moh || r.stil - duell.data.stil;
        const nokkel = forskjell > 0 ? 'duell.vant' : forskjell < 0 ? 'duell.tapte' : 'duell.likt';
        duellTekst = t(nokkel, { moh: duell.data.moh, stil: duell.data.stil });
      }
      resultat.vis(r, bank, { linje: sluttLinje, duell: duellTekst, nytt, protest: kanProtestere(tilstand) });
      for (const tekst of [duellTekst, ...nytt]) if (tekst) lesOpp(tekst);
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
      if (startTur.textContent) med(startTur, 'topp');
      med(startknapp, 'bunn');
      med(startmeny, 'bunn');
      med(bunntekst, 'bunn');
    } else {
      med(skjermer[synlig].querySelector(synlig === 'klatring' ? '.panel' : `.${synlig}`), 'panel');
      if (synlig === 'klatring') med(skjermer.klatring.querySelector('.sekk'), app.dataset.tastatur === 'oppe' ? 'panel' : 'bunn');
    }
    const flate = friFlate(fjellElement.getBoundingClientRect(), dekker);
    if (flate.bredde > 40 && flate.hoyde > 40) fjell.settFriFlate(flate);
  }

  /** Read out politely: cleared first, so the same sentence is announced again. */
  let koe: string[] = [];
  function lesOpp(tekst: string): void {
    if (!tekst) return;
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
      case 'hylleNadd': return turidPaaHylle(h.seksjon, s.figur) ? 'turid' : 'hylle';
      case 'hvilte': return 'hvilte';
      case 'videre': return h.seksjon === 2 ? 'marin' : 'videre';
      case 'ferdig': return h.resultat.utfall;
      default: return undefined;
    }
  }

  function velgLinje(hendelser: readonly Hendelse[], s: Tilstand): Replikk | undefined {
    const nokler = hendelser.map((h) => replikkNokkel(h, s));
    const nokkel = PRIORITET.find((n) => nokler.includes(n));
    if (!nokkel || (SMAPRAT.has(nokkel) && (pratetSist || Math.random() < 0.5))) return undefined;
    return replikkFor(nokkel);
  }

  /** Each hint once per run, and only until the player has seen them all (hintSett). */
  function hintFor(hendelser: readonly Hendelse[], s: Tilstand): string {
    if (!visHint) return '';
    const en = (nokkel: 'hint.velgGrep' | 'hint.svar' | 'hint.riktig' | 'hint.sekk'): string => {
      if (hintVist.has(nokkel)) return '';
      hintVist.add(nokkel);
      return t(nokkel);
    };
    let hint = '';
    for (const h of hendelser) {
      if (h.type === 'grepVist' && s.seksjon === 0 && !s.logg.length) hint = en('hint.velgGrep');
      else if (h.type === 'grepVist' && s.seksjon === 1 && s.steg === 0) hint = en('hint.riktig');
      else if (h.type === 'grepValgt' && s.seksjon === 0 && s.logg.length === 1) hint = en('hint.svar');
    }
    const klatrer = s.fase === 'velgGrep' || s.fase === 'svarer';
    if (!hint && klatrer && s.pumpe >= 50 && s.sekk.some((u) => u !== 'termos' && kanBrukes(u, s))) {
      hint = en('hint.sekk');
    }
    return hint;
  }

  function behandle(hendelser: readonly Hendelse[]): void {
    const s = tilstand!;
    const linje = velgLinje(hendelser, s);
    const hint = hintFor(hendelser, s);
    const lagres: Partial<Lagret> = {};
    let svarfeil = false;
    let nyFaseGrep = false;
    let tingMelding = '';
    let reddet = false;

    for (const h of hendelser) {
      switch (h.type) {
        case 'grepVist':
          nyFaseGrep = true;
          break;
        case 'grepValgt':
          klatring.tomMelding();
          break;
        case 'riktig': {
          const tekst = t(h.nesten ? 'svar.nesten' : 'svar.riktig', { svar: h.svar.s });
          klatring.melding(h.nesten ? 'nesten' : 'riktig', tekst, h.friksjon, h.friksjon >= 4 && h.svar.s.length <= MAKS_MED_SKRYT ? t('svar.spenstig') : '');
          klatring.tomSvar();
          lesOpp(tekst);
          lesOpp(t(`friksjon.${h.friksjon}`));
          lesOpp(t('hud.moh', { moh: h.tilMoh }));
          break;
        }
        case 'glipp':
        case 'brukt':
          klatring.melding(h.type, t(`svar.${h.type}`, { svar: kort(h.tekst) }));
          svarfeil = true;
          lesOpp(t(`svar.${h.type}`, { svar: h.tekst }));
          break;
        case 'byttet':
          klatring.tomMelding();
          klatring.tomSvar();
          break;
        case 'videre':
          klatring.tomMelding();
          hylle.tomMelding();
          break;
        case 'utstyrBrukt': {
          const tekst = t(`sekk.brukt.${h.utstyr}`, {
            navn: utstyrNavn(h.utstyr), pump: balanse.sekk.kalkPump, hint: h.hint ?? '',
          });
          // The letter from Formelsamling has its own line, which stays as long as the question does.
          if (h.utstyr !== 'formelsamling') tingMelding = tekst;
          lesOpp(tekst);
          break;
        }
        case 'protestGodtatt': {
          reddet = h.reddet;
          const tekst = t(h.reddet ? 'protest.reddet' : 'protest.godtatt', { svar: kort(h.tekst) });
          klatring.melding('nesten', tekst);
          klatring.tomSvar();
          lesOpp(tekst);
          if (h.reddet && fremgangFor) {
            // The fall never happened, so neither did its statistics.
            lagres.fremgang = fremgangFor;
            fremgangFor = undefined;
          }
          break;
        }
        case 'pumpeTerskel':
          lesOpp(t(s.seksjon === 2 ? 'hud.trykk' : 'hud.pumpe', { pumpe: h.niva }));
          break;
        case 'uvaerNaermerSeg': lesOpp(t('hud.uvaerOm', { min: h.minutterIgjen })); break;
        case 'uvaerTraff': lesOpp(t('hud.uvaerHer')); break;
        case 'hylleNadd':
          hylleLinje = linje;
          lesOpp(t('hylle.tittel', { moh: h.moh }));
          lesOpp(t('hylle.snuGir', { snuMoh: snuMoh(h.seksjon) }));
          lesOpp(t('hylle.fallGir', { fallMoh: landingMoh(h.seksjon + 1, balanse.fallHyller ?? 1) }));
          break;
        case 'hvilte':
          hylleLinje = linje;
          lesOpp(t('hud.pumpe', { pumpe: Math.floor(h.pumpe) }));
          break;
        case 'ferdig': {
          sluttLinje = linje;
          fremgangFor = lesFremgang(lagring.les().fremgang);
          const ny = oppdaterFremgang(fremgangFor, h.resultat);
          lagres.fremgang = ny.fremgang;
          lagres.hintSett = true;
          nytt = [
            ...(ny.rekord ? [t('resultat.rekord', { moh: h.resultat.moh })] : []),
            ...ny.nye.map((id) =>
              t('resultat.nyPrestasjon', { navn: tekster.prestasjoner?.find((p) => p.id === id)?.navn ?? id }),
            ),
            // Only for a trip that was counted: a result dated on or before the last one changes nothing.
            ...(h.resultat.modus === 'dagens' && h.resultat.dato > (fremgangFor.sisteDagens?.dato ?? '') &&
            ny.fremgang.rekke > 1
              ? [t('resultat.rekke', { dager: ny.fremgang.rekke })]
              : []),
          ];
          // While the climber is still falling, the panel says what happened.
          if (h.resultat.utfall === 'falt') klatring.melding('glipp', t('resultat.falt'));
          lesOpp(t(`resultat.${h.resultat.utfall}`));
          lesOpp(t('resultat.moh', { moh: h.resultat.moh }));
          break;
        }
      }
    }
    // Using an item never hides a slip that can still be protested.
    if (tingMelding && s.fase === 'hylle') hylle.meld(tingMelding);
    else if (tingMelding && !(klatring.meldingType() === 'glipp' && kanProtestere(s))) klatring.melding('brukt', tingMelding);

    // A new hold or a new set of holds wipes the old line; otherwise it stays until there is a new one.
    // A line for the ledge or the result is said there, not in the panel first.
    if (s.fase === 'hylle' || s.fase === 'ferdig') klatring.si(undefined, '');
    else if (hint || linje || hendelser.some((h) => h.type === 'grepValgt' || h.type === 'grepVist')) {
      klatring.si(linje, hint);
    }
    pratetSist = linje !== undefined;

    tegn();
    lagreTur(lagres);
    for (const h of hendelser) lyttere.hendelse(h, s);

    if (reddet) klatring.vernBytt();
    if (svarfeil && s.fase === 'svarer') klatring.merkSvar();
    // Keep the phone keyboard open between moves; with a keyboard, put focus next to the holds (1, 2, 3 or Tab).
    if (nyFaseGrep && s.fase === 'velgGrep' && !(beroring && document.activeElement === klatring.felt)) {
      fokuser(klatring.rad);
    }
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

  function bruk(utstyr: Utstyr): void {
    if (synlig === 'klatring' || synlig === 'hylle') utfor({ type: 'BRUK', utstyr });
  }

  let holdFeltTil = 0;
  function protest(): void {
    utfor({ type: 'PROTEST' });
    // Back on the wall (also from the result screen): the keyboard comes up inside the same tap.
    if (tilstand?.fase === 'svarer') {
      fokuser(klatring.felt);
      holdFeltTil = performance.now() + DOBBELTTRYKK_MS;
    }
  }

  // ---------- Saved runs ----------
  const plassFor = (modus: Modus): Plass => (modus === 'dagens' ? 'dagens' : 'annen');
  const idag = () => osloDato(Date.now());
  const fremgang = () => lesFremgang(lagring.les().fremgang);
  /** Also when the clock has gone backwards: the engine counts no trip dated on or before the last one. */
  const dagensFerdig = () => (fremgang().sisteDagens?.dato ?? '') >= idag();

  /** After every action, and when the page is hidden. A finished run leaves its slot. */
  function lagreTur(ekstra: Partial<Lagret> = {}): void {
    if (!tilstand) return;
    const plass = plassFor(tilstand.modus);
    const tur =
      tilstand.fase === 'ferdig' ? undefined : { tilstand, ...(duell && plass === 'annen' ? { duell: duell.kode } : {}) };
    lagring.skriv({ ...ekstra, [plass]: tur, ...(tur ? { sist: plass } : {}) });
  }

  /** An unfinished run that can still be played. An old Dagens tur is gone when its date is over. */
  function lagretTur(plass: Plass): { tilstand: Tilstand; duell: Duell | undefined } | undefined {
    const tur = lagring.les()[plass];
    if (!tur || !bank) return undefined;
    const s = gyldigTilstand(tur.tilstand, bank);
    // Corrupt, outdated, or a Dagens tur whose date is over: thrown away.
    if (!s || s.fase === 'ferdig' || plassFor(s.modus) !== plass || (plass === 'dagens' && s.dato !== idag())) {
      lagring.skriv({ [plass]: undefined });
      return undefined;
    }
    return { tilstand: s, duell: s.modus === 'duell' && tur.duell ? lesKode(tur.duell) : undefined };
  }

  // ---------- Start screen ----------
  function lesKode(kode: string): Duell | undefined {
    const data = lesDuell(kode);
    return data ? { kode, data } : undefined;
  }
  /** The link is untrusted: lesDuell or nothing. */
  function lesHash(): void {
    const treff = /^#duell=(.*)$/s.exec(location.hash);
    if (!treff) return;
    let kode = '';
    try {
      kode = decodeURIComponent(treff[1]!);
    } catch {
      // Broken escapes: invalid like any other rubbish.
    }
    ventende = lesKode(kode);
    ugyldigDuell = !ventende;
  }

  const startValg = (): StartValg =>
    velgStart({
      seed,
      duell: ventende,
      dagens: lagretTur('dagens')?.tilstand,
      annen: lagretTur('annen')?.tilstand,
      sist: lagring.les().sist,
      dagensFerdig: dagensFerdig(),
    });

  function visStart(): void {
    if (!motor || tilstand) return;
    const v = startValg();
    const modus = modusFor(v);
    const turNr = (dato: string) => turNummer(dato, LANSERINGSDATO);
    let tekst = '';
    let merke = t('start.klatreFritur');
    if (v.hva === 'duell') {
      tekst = t('start.duell', { moh: v.duell.data.moh });
      merke = t('start.taDuell');
    } else if (v.hva === 'fortsett') {
      const s = v.tilstand;
      tekst = s.modus === 'dagens' ? t('start.dagens', { turNr: s.turNr ?? turNr(s.dato) }) : t(`del.tur.${s.modus}`);
      merke = t('start.fortsett');
    } else if (v.hva === 'dagens') {
      tekst = t('start.dagens', { turNr: turNr(idag()) });
      merke = t('start.klatre');
    } else if (v.hva === 'fritur' && dagensFerdig()) {
      tekst = t('start.dagensFerdig', { moh: fremgang().sisteDagens!.moh });
    }
    if (ugyldigDuell && v.hva !== 'duell') tekst = t('start.duellUgyldig');
    settTekst(startTur, tekst);
    settTekst(startknapp, merke);
    settAttr(app, 'data-modus', modus);
  }

  // ---------- Starting, resuming, leaving ----------
  function forbered(s: Tilstand): void {
    avbrytUtsatt();
    tilstand = s;
    vistMoh = s.moh;
    settTekst(mohTall, String(vistMoh));
    visHint = !lagring.les().hintSett;
    hintVist.clear();
    pratetSist = false;
    hylleLinje = sluttLinje = undefined;
    fremgangFor = undefined;
    nytt = [];
    replikkFor = lagReplikkvelger(s.figur);
    klatring.nySekk(s.proteinshakeAktiv ? [...s.sekk, 'proteinshake'] : s.sekk);
    klatring.tomMelding();
    hylle.tomMelding();
    klatring.tomSvar();
    klatring.si(undefined, '');
  }

  function nyTur(modus: Modus): void {
    if (!motor) return;
    const mot = modus === 'duell' ? ventende : undefined;
    if (modus === 'duell' && !mot) return;
    const dato = mot?.data.dato ?? idag();
    const l = lagring.les();
    const steg = motor.start({
      modus,
      seed: mot ? mot.data.seed
        : modus === 'dagens' ? dagensSeed(dato)
        : (seed ?? crypto.getRandomValues(new Uint32Array(1))[0]!),
      dato,
      ...(modus === 'dagens' ? { turNr: turNummer(dato, LANSERINGSDATO) } : {}),
      figur: l.figur === 'turid' && !fremgang().topper ? 'pal' : l.figur,
      sekk: l.sekk,
      roligTempo: l.rolig,
    });
    duell = mot;
    if (mot) {
      ventende = undefined;
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    ugyldigDuell = false;
    forbered(steg.tilstand);
    behandle(steg.hendelser);
  }

  /** Reloading is not thinking time: the question only comes back with the tap, and pump goes on from where it was. */
  function fortsettTur(plass: Plass): void {
    const tur = lagretTur(plass);
    if (!tur) return visStart();
    const s = tur.tilstand;
    duell = tur.duell;
    forbered(s);
    if (s.fase === 'hylle') {
      hylleLinje = replikkFor('hylle');
      visSkjerm('hylle');
    }
    if (s.sisteGlipp) klatring.melding('glipp', t('svar.glipp', { svar: kort(s.sisteGlipp.tekst) }));
    behandle([{ type: 'turStartet', figur: s.figur }]);
    if (s.fase === 'svarer') fokuser(klatring.felt);
    else if (s.fase === 'velgGrep') fokuser(klatring.rad);
  }

  function startValgt(): void {
    const v = startValg();
    if (v.hva === 'fortsett') fortsettTur(v.plass);
    else nyTur(modusFor(v));
  }

  function startFraOppsett(modus: ValgtModus): void {
    if (ventende) nyTur('duell');
    else if (modus === 'fritur') nyTur('fritur');
    else if (lagretTur('dagens')) fortsettTur('dagens');
    else nyTur(dagensFerdig() ? 'fritur' : 'dagens');
  }

  /** "Prøv igjen" / "Ta en fritur". An unfinished Fritur from before is picked up again, not thrown away. */
  function igjen(): void {
    if (seed === undefined && lagretTur('annen')) fortsettTur('annen');
    else nyTur('fritur');
  }

  function tilStart(): void {
    tilstand = null;
    duell = undefined;
    tegn();
    visSkjerm('start');
    visStart();
    vern([startknapp]);
    fokuser(startknapp);
  }

  // ---------- Menu, dialogs and sound ----------
  function lydEndret(): void {
    const l = lagring.les();
    lydknapp.setAttribute('aria-pressed', String(l.lyd));
    settAttr(app, 'data-dempet', l.lyd ? undefined : 'true');
    try {
      lyd?.settDempet(!l.lyd);
      lyd?.settVolum('effekter', l.effekter / 10);
      lyd?.settVolum('musikk', l.musikk / 10);
    } catch (feil) {
      console.warn('lyd feilet', feil);
    }
  }
  holdFokus(lydknapp);
  klikk(lydknapp, () => {
    lagring.skriv({ lyd: !lagring.les().lyd });
    lydEndret();
  });

  const dialoger = lagDialoger(app, {
    les: lagring.les,
    skriv: lagring.skriv,
    fremgang,
    antall: balanse.sekk.antall,
    klar: () => !!motor,
    oppsett: () => ({ dagensFerdig: dagensFerdig(), duell: !!ventende, dagensPaabegynt: !!lagretTur('dagens') }),
    start: startFraOppsett,
    lydEndret,
  });
  startmeny.replaceChildren(
    ...(['oppsett', 'statistikk', 'innstillinger', 'om'] satisfies DialogNavn[]).map((navn) => {
      const k = knapp(navn, 'stille', t(`start.${navn}`));
      klikk(k, () => dialoger.aapne(navn));
      return k;
    }),
  );

  // ---------- Pause ----------
  function settPause(paa: boolean): void {
    pauset = paa;
    settAttr(app, 'data-pause', paa ? 'true' : undefined);
    pause.hidden = !paa;
    skjermer.klatring.inert = paa;
    hud.inert = paa;
    finn('.sporsmal', skjermer.klatring).hidden = paa;
    if (paa) fokuser(fortsettKnapp);
    else if (tilstand?.fase === 'svarer') fokuser(klatring.felt);
  }
  fortsettKnapp.addEventListener('click', () => settPause(false));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return visStart(); // The date may have changed.
    if (tilstand?.fase === 'svarer') settPause(true);
    if (tilstand && tilstand.fase !== 'ferdig') lagreTur();
  });
  window.addEventListener('pagehide', () => {
    if (tilstand && tilstand.fase !== 'ferdig') lagreTur();
  });
  // Never interrupts a run: the link waits for the start screen.
  window.addEventListener('hashchange', () => {
    lesHash();
    visStart();
    malFriFlate();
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
  // The second half of a double tap on "Protester" lands wherever the new screen put something: the field keeps focus.
  for (const type of ['pointerdown', 'mousedown']) {
    document.addEventListener(type, (e) => {
      if (performance.now() < holdFeltTil && e.target !== klatring.felt) e.preventDefault();
    }, true);
  }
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
  klikk(startknapp, () => {
    if (startknapp.dataset.handling === 'prov-igjen') void lastInn();
    else startValgt();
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
    visStart();
    startknapp.disabled = false;
    malFriFlate();
    if (params.get('visning') === '2d') return;
    // Without WebGL the 2D view simply stays; last3d has already said why in the console.
    har3d = await fjell.last3d(mockTerreng);
    if (har3d) malFriFlate();
  }

  lesHash();
  fjell.vis2d();
  tegn();
  lydEndret();
  folgFlate(app, () => {
    // Not from the ResizeObserver below: changing the slab inside its own callback is reported as an error.
    if (synlig === 'hylle') hylle.tilpass();
    malFriFlate();
  });
  if (typeof ResizeObserver === 'function') {
    const observator = new ResizeObserver(() => malFriFlate());
    for (const element of app.querySelectorAll('.fjell, .hud, .panel, .hylle, .resultat')) observator.observe(element);
  }
  import('../audio/index')
    .then((modul) => {
      lyd = modul.lagLyd();
      lyttere.legg(lyd);
      lydEndret();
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
