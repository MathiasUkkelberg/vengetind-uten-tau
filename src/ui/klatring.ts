// The climbing screen: the pack, feedback, the three holds, the question and the one persistent input.
import type { Balanse, Friksjon, GrepTilbud, Replikk, Sporsmal, Tilstand, Utstyr } from '../contracts';
import { finn, fokuser, klikk, lag, settAttr, settTekst, vern } from './dom';
import { friksjonMerke } from './resultat';
import { kanBrukes, sekkKnapp } from './sekk';
import { t, visReplikk } from './tekst';

export type MeldingType = 'riktig' | 'nesten' | 'glipp' | 'brukt';

export interface KlatringValg {
  velg(indeks: 0 | 1 | 2): void;
  svar(tekst: string): void;
  byttGrep(): void;
  bruk(utstyr: Utstyr): void;
  protest(): void;
}

/**
 * Taps on anything but the field must not move focus, or the phone keyboard closes between moves.
 * Focus moves on mousedown; iOS also honours preventDefault on pointerdown. Click still fires.
 */
export function holdFokus(element: HTMLElement, unntak?: HTMLElement): void {
  const hold = (e: Event) => {
    if (e.target !== unntak) e.preventDefault();
  };
  element.addEventListener('mousedown', hold);
  element.addEventListener('pointerdown', hold);
}

export function lagKlatreSkjerm(skjerm: HTMLElement, balanse: Balanse, valg: KlatringValg) {
  const sekk = finn('.sekk', skjerm);
  const panel = finn('.panel', skjerm);
  const melding = finn('.melding', skjerm);
  const replikk = finn('.replikk', skjerm);
  const hint = finn('.hint', skjerm);
  const igjen = finn('.steg-igjen', skjerm);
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

  holdFokus(panel, felt);
  holdFokus(sekk);

  grep.forEach((k, i) => klikk(k, () => valg.velg(i as 0 | 1 | 2)));
  klikk(bytt, () => valg.byttGrep());
  skjema.addEventListener('submit', (e) => {
    e.preventDefault();
    valg.svar(felt.value);
  });
  felt.addEventListener('input', () => felt.removeAttribute('data-type'));

  const protest = lag('button', { class: 'protest', type: 'button', 'data-handling': 'protest' }, t('protest.knapp'));
  protest.title = t('protest.forklaring');
  klikk(protest, () => valg.protest());

  let linje: Replikk | undefined;
  let laerdom = '';
  let bokstav = '';
  /** One of the two, never both: the panel has no room for more at 330 px. */
  const visTale = () => {
    const tekst = bokstav ? t('sekk.brukt.formelsamling', { hint: bokstav }) : laerdom;
    settTekst(hint, tekst);
    visReplikk(replikk, tekst ? undefined : linje);
  };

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
    meldingElement: melding,
    /** A new or resumed run: one button per item, and each keeps its place so a double tap can't use the next one. */
    nySekk(ting: readonly Utstyr[]): void {
      // The thermos is for the ledge only.
      sekk.replaceChildren(...ting.filter((u) => u !== 'termos').map((u) => sekkKnapp(u, valg.bruk)));
      sekk.hidden = !sekk.childElementCount;
    },
    /** `q` is the open question, only while the fase is 'svarer'. */
    tegn(s: Tilstand, q: Sporsmal | undefined, kanProtestere: boolean): void {
      rad.hidden = s.fase !== 'velgGrep';
      if (s.fase === 'velgGrep') visTilbud(s.tilbud);
      const antall = balanse.seksjonSteg[s.seksjon]! - s.steg;
      igjen.hidden = s.fase !== 'velgGrep';
      settAttr(igjen, 'data-igjen', String(antall));
      settTekst(igjen, t(s.seksjon === 5 ? 'steg.tilToppen' : 'steg.tilHylla', { steg: antall }));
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
      for (const k of sekk.querySelectorAll<HTMLButtonElement>('.sekk-ting')) {
        const u = k.dataset.utstyr as Utstyr;
        // A shake that is drunk stays, marked, until the slip it pays for.
        const virker = u === 'proteinshake' && s.proteinshakeAktiv;
        k.style.visibility = !forbi && (s.sekk.includes(u) || virker) ? '' : 'hidden';
        settAttr(k, 'aria-pressed', virker ? 'true' : undefined);
        settAttr(k, 'aria-disabled', virker || kanBrukes(u, s) ? undefined : 'true');
      }
      const type = melding.dataset.type;
      if (kanProtestere && !lukket && (type === 'glipp' || type === 'brukt')) {
        if (protest.parentElement !== melding) melding.append(' ', protest);
      } else protest.remove();
      bokstav = s.hint ?? '';
      visTale();
    },
    melding(type: MeldingType, tekst: string, friksjon?: Friksjon, ekstra = ''): void {
      melding.dataset.type = type;
      const barn: (Node | string)[] = [tekst];
      if (friksjon) barn.push(' ', friksjonMerke(friksjon));
      if (ekstra) barn.push(' ', lag('span', {}, ekstra));
      melding.replaceChildren(...barn);
    },
    meldingType: (): string | undefined => melding.dataset.type,
    tomMelding,
    si(replikken: Replikk | undefined, hintTekst: string): void {
      linje = replikken;
      laerdom = hintTekst;
      visTale();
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
    /** After a protest saved the run: the second half of a double tap must not land on "Bytt grep". */
    vernBytt: () => vern([bytt]),
    /** The holds appear under the finger that tapped "Klatre" or "Videre". */
    vernGrep: () => vern(grep),
  };
}
