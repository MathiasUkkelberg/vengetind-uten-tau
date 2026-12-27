// All words come from tekster.json. The helpers accept templates with or without {placeholders}.
import fil from '../data/tekster.json';
import type { Figur, ReplikkNokkel, TekstNokkel, Tekster } from '../contracts';

const tekster = fil as unknown as Tekster;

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
 * Lines meant for another climber are dropped. '' when there is none.
 */
export function lagReplikkvelger(figur: Figur, tilfeldig: () => number = Math.random) {
  const forrige = new Map<ReplikkNokkel, string>();
  return (nokkel: ReplikkNokkel): string => {
    const alle = (tekster.replikker[nokkel] ?? []).filter((r) => !r.figur || r.figur === figur);
    const nye = alle.filter((r) => r.tekst !== forrige.get(nokkel));
    const valg = nye.length ? nye : alle;
    const valgt = valg[Math.floor(tilfeldig() * valg.length)];
    if (!valgt) return '';
    forrige.set(nokkel, valgt.tekst);
    return valgt.tekst;
  };
}
