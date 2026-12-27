// The ledge: what you bank, what you risk, how long to the weather, and three choices.
import { SEKSJONER, START_KLOKKE_MIN, fallMoh, snuMoh, type Balanse, type Tilstand } from '../contracts';
import { finn, knapp, lag, settTekst } from './dom';
import { t } from './tekst';

export const klokke = (minutter: number): string => {
  const m = START_KLOKKE_MIN + minutter;
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export const vaerTekst = (s: Tilstand): string =>
  s.vatt ? t('hud.uvaerHer') : t('hud.uvaerOm', { min: Math.max(0, Math.ceil(s.uvaerMin - s.minutter)) });

/** Taps are ignored this long, so a double tap on "Svar" can't turn the run around by accident. */
const VERN_MS = 350;

export interface HylleValg {
  hvil(): void;
  videre(): void;
  snu(): void;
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
  rad.replaceChildren(hvil, videre, snu);
  let vernet = false;
  let vern: ReturnType<typeof setTimeout> | undefined;
  const vedKlikk = (k: HTMLButtonElement, kjor: () => void) =>
    k.addEventListener('click', (e) => {
      // detail is 0 for Enter and Space: a keyboard can't double tap, so it is never held back.
      if (!vernet || e.detail === 0) kjor();
    });
  vedKlikk(hvil, valg.hvil);
  vedKlikk(videre, valg.videre);
  vedKlikk(snu, valg.snu);
  /** aria-disabled, not disabled: the buttons stay in the tab order. */
  const visVern = () => {
    for (const k of [hvil, videre, snu]) {
      if (vernet) k.setAttribute('aria-disabled', 'true');
      else k.removeAttribute('aria-disabled');
    }
  };

  return {
    tittel,
    vis(s: Tilstand, linje: string, hintTekst: string): void {
      const verdier = {
        navn: SEKSJONER[s.seksjon]!.navn,
        moh: s.moh,
        snuMoh: snuMoh(s.seksjon),
        fallMoh: fallMoh(s.seksjon + 1),
        min: balanse.hvil.minutter,
      };
      const neste = SEKSJONER[s.seksjon + 1];
      settTekst(tittel, t('hylle.tittel', verdier));
      settTekst(replikk, linje);
      settTekst(hint, hintTekst);
      innsats.replaceChildren(
        lag('span', {}, t('hylle.snuGir', verdier)),
        lag('span', {}, t('hylle.fallGir', verdier)),
        lag('span', {}, `${t('hud.klokke', { klokke: klokke(s.minutter) })} · ${vaerTekst(s)}`),
        ...(neste ? [lag('span', {}, t('hylle.neste', { navn: neste.navn }))] : []),
      );
      hvil.disabled = s.harHvilt;
      settTekst(hvil, s.harHvilt ? t('hylle.harHvilt') : t('hylle.hvil', verdier));
    },
    vern(): void {
      clearTimeout(vern);
      vernet = true;
      visVern();
      vern = setTimeout(() => {
        vernet = false;
        visVern();
      }, VERN_MS);
    },
  };
}
