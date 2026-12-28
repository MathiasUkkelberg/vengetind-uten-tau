// The ledge: what you bank, what you risk, what you can win, how long to the weather, and the choices.
import {
  SEKSJONER, START_KLOKKE_MIN, landingMoh, snuMoh,
  type Balanse, type Replikk, type Tilstand, type Utstyr,
} from '../contracts';
import { finn, klikk, knapp, lag, settAttr, settTekst, vern } from './dom';
import { kanBrukes, sekkKnapp } from './sekk';
import { t, visReplikk } from './tekst';

export const klokke = (minutter: number): string => {
  const m = START_KLOKKE_MIN + minutter;
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export const vaerTekst = (s: Tilstand): string =>
  s.vatt ? t('hud.uvaerHer') : t('hud.uvaerOm', { min: Math.max(0, Math.ceil(s.uvaerMin - s.minutter)) });

export interface Innsats {
  snu: string;
  fall: string;
  neste: string;
  info: string[];
}

/** What is at stake on the ledge after `s.seksjon`. */
export function innsatsFor(s: Tilstand, balanse: Balanse): Innsats {
  const neste = SEKSJONER[s.seksjon + 1];
  const info = [`${t('hud.klokke', { klokke: klokke(s.minutter) })} · ${vaerTekst(s)}`];
  const faktor = neste ? (balanse.seksjonPumpFaktor?.[neste.id] ?? 1) : 1;
  if (faktor > 1) info.push(t('hylle.bratt', { prosent: Math.round((faktor - 1) * 100) }));
  if (s.vatt) info.push(t('hylle.vatt'));
  return {
    snu: t('hylle.snuGir', { snuMoh: snuMoh(s.seksjon) }),
    fall: t('hylle.fallGir', { fallMoh: landingMoh(s.seksjon + 1, balanse.fallHyller ?? 1) }),
    neste: neste
      ? t(neste.id === SEKSJONER.length - 1 ? 'hylle.toppenGir' : 'hylle.nesteGir', {
          navn: neste.navn,
          nesteMoh: neste.tilMoh,
        })
      : '',
    info: info.filter(Boolean),
  };
}

export interface HylleValg {
  hvil(): void;
  videre(): void;
  snu(): void;
  bruk(utstyr: Utstyr): void;
}

export function lagHylleSkjerm(skjerm: HTMLElement, balanse: Balanse, valg: HylleValg) {
  const tittel = finn<HTMLHeadingElement>('h2', skjerm);
  const replikk = finn('.replikk', skjerm);
  const innsats = finn('.hylle-innsats', skjerm);
  const rad = finn('.hylle-valg', skjerm);
  const hint = finn('.hint', skjerm);
  tittel.tabIndex = -1;

  const hvil = knapp('hvil', 'sekundar', '');
  const videre = knapp('videre', 'primar', t('hylle.videre'));
  const snu = knapp('snu', 'sekundar', t('hylle.snu'));
  const termos = sekkKnapp('termos', valg.bruk);
  // A row of its own on the ledge: icon and words.
  termos.append(t('hylle.termos'));
  termos.removeAttribute('aria-label');
  rad.replaceChildren(hvil, videre, snu);
  klikk(hvil, valg.hvil);
  klikk(videre, valg.videre);
  klikk(snu, valg.snu);

  return {
    tittel,
    vis(s: Tilstand, linje: Replikk | undefined, hintTekst: string): void {
      const i = innsatsFor(s, balanse);
      settTekst(tittel, t('hylle.tittel', { moh: s.moh, navn: SEKSJONER[s.seksjon]!.navn }));
      visReplikk(replikk, linje);
      settTekst(hint, hintTekst);
      innsats.replaceChildren(
        lag('span', { class: 'innsats-snu' }, i.snu),
        lag('span', { class: 'innsats-fall' }, i.fall),
        lag('span', { class: 'innsats-neste' }, i.neste),
        lag('span', { class: 'innsats-info' }, i.info.join('\n')),
      );
      hvil.disabled = s.harHvilt;
      settTekst(hvil, s.harHvilt ? t('hylle.harHvilt') : t('hylle.hvil', { min: balanse.hvil.minutter }));
      if (s.sekk.includes('termos')) {
        if (!termos.parentElement) rad.append(termos);
        settAttr(termos, 'aria-disabled', kanBrukes('termos', s) ? undefined : 'true');
      } else termos.remove();
    },
    vern: () => vern([hvil, videre, snu]),
  };
}
