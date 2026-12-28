// All words come from tekster.json. The helpers accept templates with or without {placeholders}.
import fil from '../data/tekster.json';
import type { Figur, Replikk, ReplikkNokkel, TekstNokkel, Tekster } from '../contracts';
import { lag } from './dom';

export const tekster = fil as unknown as Tekster;

export type Verdier = Record<string, string | number>;

export const fyll = (mal: string, verdier: Verdier = {}): string =>
  mal.replace(/\{(\w+)\}/g, (hel, navn: string) => (navn in verdier ? String(verdier[navn]) : hel));

export const t = (nokkel: TekstNokkel, verdier?: Verdier): string => fyll(tekster.ui[nokkel] ?? '', verdier);

/** The template without its placeholders: "Stil {stil}" → "Stil". For labels next to a value. */
export const uten = (mal: string): string =>
  mal
    .replace(/\{\w+\}/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:·]+|[\s:·]+$/g, '');

export const etikett = (nokkel: TekstNokkel): string => uten(tekster.ui[nokkel] ?? '');

/** Fills {navn} if the template has it, otherwise appends the value after a colon. */
export const flett = (mal: string, navn: string, verdi: string | number): string =>
  mal.includes(`{${navn}}`) ? fyll(mal, { [navn]: verdi }) : `${mal}: ${verdi}`;

export const medVerdi = (nokkel: TekstNokkel, navn: string, verdi: string | number): string =>
  flett(tekster.ui[nokkel] ?? '', navn, verdi);

/**
 * Picks a spoken line for this climber, never the same one twice in a row for the same event.
 * Lines meant for another climber are dropped, and Turid doesn't talk to herself.
 */
export function lagReplikkvelger(figur: Figur, tilfeldig: () => number = Math.random) {
  const forrige = new Map<ReplikkNokkel, string>();
  return (nokkel: ReplikkNokkel): Replikk | undefined => {
    const alle = (tekster.replikker[nokkel] ?? []).filter(
      (r) => (!r.figur || r.figur === figur) && !(figur === 'turid' && r.hvem === 'turid'),
    );
    const nye = alle.filter((r) => r.tekst !== forrige.get(nokkel));
    const valg = nye.length ? nye : alle;
    const valgt = valg[Math.floor(tilfeldig() * valg.length)];
    if (valgt) forrige.set(nokkel, valgt.tekst);
    return valgt;
  };
}

/** Trygve and Turid are named; Gunnvor's lines are stage directions and the climber is you. */
export function visReplikk(element: HTMLElement, r: Replikk | undefined): void {
  if (!r) {
    element.replaceChildren();
    element.removeAttribute('data-hvem');
    return;
  }
  element.dataset.hvem = r.hvem;
  const navn = r.hvem === 'trygve' ? t('navn.trygve') : r.hvem === 'turid' ? t('navn.turid') : '';
  element.replaceChildren(...(navn ? [lag('b', { class: 'replikk-hvem' }, navn), ' '] : []), r.tekst);
}
