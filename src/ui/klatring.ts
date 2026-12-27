// The panel: feedback, the three holds, the question and the one persistent input.
import type { Balanse, Friksjon, GrepTilbud, Sporsmal, Tilstand } from '../contracts';
import { finn, fokuser, lag, settAttr, settTekst } from './dom';
import { friksjonMerke } from './resultat';
import { t } from './tekst';

export type MeldingType = 'riktig' | 'nesten' | 'glipp' | 'brukt';

export interface KlatringValg {
  velg(indeks: 0 | 1 | 2): void;
  svar(tekst: string): void;
  byttGrep(): void;
}

export function lagKlatreSkjerm(skjerm: HTMLElement, balanse: Balanse, valg: KlatringValg) {
  const panel = finn('.panel', skjerm);
  const melding = finn('.melding', skjerm);
  const replikk = finn('.replikk', skjerm);
  const hint = finn('.hint', skjerm);
  const rad = finn('.grep-rad', skjerm);
  const sporsmal = finn('.sporsmal', skjerm);
  const skjema = finn<HTMLFormElement>('.svarskjema', skjerm);
  const felt = finn<HTMLInputElement>('.svarfelt', skjerm);
  const send = finn<HTMLButtonElement>('[data-handling="svar"]', skjerm);
  const bytt = finn<HTMLButtonElement>('[data-handling="bytt-grep"]', skjerm);
  const grep = [...rad.querySelectorAll<HTMLButtonElement>('.grep')];
  rad.tabIndex = -1;
  felt.placeholder = t('svar.etikett');
  settTekst(send, t('svar.send'));
  settTekst(bytt, t('svar.byttGrep'));

  // Taps in the panel must not move focus, or the phone keyboard closes between moves.
  // Focus moves on mousedown; iOS also honours preventDefault on pointerdown. Click still fires.
  const holdFokus = (e: Event) => {
    if (e.target !== felt) e.preventDefault();
  };
  panel.addEventListener('mousedown', holdFokus);
  for (const k of [...grep, send, bytt]) k.addEventListener('pointerdown', holdFokus);

  grep.forEach((k, i) => k.addEventListener('click', () => valg.velg(i as 0 | 1 | 2)));
  bytt.addEventListener('click', () => valg.byttGrep());
  skjema.addEventListener('submit', (e) => {
    e.preventDefault();
    valg.svar(felt.value);
  });
  felt.addEventListener('input', () => felt.removeAttribute('data-type'));

  function visTilbud(tilbud: readonly GrepTilbud[]): void {
    for (const k of grep) {
      const g = tilbud[Number(k.dataset.indeks)];
      if (!g) continue;
      settTekst(finn('.grep-navn', k), t(`grep.${g.grep}`));
      const steg = balanse.grep[g.grep].steg as 1 | 2 | 3;
      settTekst(finn('.grep-steg', k), t(`grep.steg.${steg}`));
      settTekst(finn('.grep-kategori', k), t(`kategori.${g.kategori}`));
    }
  }

  const tomMelding = () => {
    melding.removeAttribute('data-type');
    melding.replaceChildren();
  };

  return {
    felt,
    rad,
    /** `q` is the open question, only while the fase is 'svarer'. */
    tegn(s: Tilstand, q: Sporsmal | undefined): void {
      rad.hidden = s.fase !== 'velgGrep';
      if (s.fase === 'velgGrep') visTilbud(s.tilbud);
      settTekst(sporsmal, q?.tekst ?? '');
      settAttr(sporsmal, 'data-sporsmal-id', q?.id ?? '');
      const lukket = s.fase !== 'svarer';
      // On a ledge and after the run the panel only lingers while the climber arrives or falls: no field, no keyboard.
      const forbi = s.fase === 'hylle' || s.fase === 'ferdig';
      skjema.style.visibility = forbi ? 'hidden' : '';
      if (forbi) felt.blur();
      // Never disabled or hidden: focus() inside the tap must work. Out of the tab order while there is no question.
      felt.tabIndex = lukket ? -1 : 0;
      send.tabIndex = lukket ? -1 : 0;
      bytt.tabIndex = lukket ? -1 : 0;
    },
    melding(type: MeldingType, tekst: string, friksjon?: Friksjon, ekstra = ''): void {
      melding.dataset.type = type;
      const barn: (Node | string)[] = [tekst];
      if (friksjon) barn.push(' ', friksjonMerke(friksjon));
      if (ekstra) barn.push(' ', lag('span', {}, ekstra));
      melding.replaceChildren(...barn);
    },
    tomMelding,
    /** One of the two, never both: the panel has no room for more at 330 px. */
    si(linje: string, hintTekst: string): void {
      settTekst(hint, hintTekst);
      settTekst(replikk, hintTekst ? '' : linje);
    },
    tomSvar(): void {
      felt.value = '';
      felt.removeAttribute('data-type');
    },
    /** A wrong answer stays in the field, selected, so typing overwrites it. */
    merkSvar(): void {
      felt.dataset.type = 'glipp';
      fokuser(felt);
      felt.setSelectionRange(0, felt.value.length);
    },
  };
}
