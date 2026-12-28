// The pack: one 44 px button per item, on the mountain while climbing and on the ledge for the thermos.
import type { Tilstand, Utstyr } from '../contracts';
import { klikk, lag } from './dom';
import { t, tekster } from './tekst';

export const utstyrNavn = (u: Utstyr): string => tekster.utstyr?.[u]?.navn ?? '';

/** The engine decides; this only greys out what would do nothing. */
export function kanBrukes(u: Utstyr, s: Tilstand): boolean {
  if (!s.sekk.includes(u)) return false;
  switch (u) {
    case 'kalk': return (s.fase === 'velgGrep' || s.fase === 'svarer') && s.pumpe > 0;
    case 'proteinshake': return s.fase !== 'ferdig';
    case 'formelsamling': return s.fase === 'svarer' && !s.hint;
    case 'skifeller': return s.fase === 'svarer';
    case 'termos': return s.fase === 'hylle' && s.pumpe > 0;
  }
}

export function sekkKnapp(u: Utstyr, bruk: (u: Utstyr) => void): HTMLButtonElement {
  const k = lag(
    'button',
    { class: 'sekk-ting', type: 'button', 'data-handling': 'bruk', 'data-utstyr': u },
    lag('span', { class: 'utstyr-ikon', 'aria-hidden': 'true' }),
  );
  k.setAttribute('aria-label', t('sekk.bruk', { navn: utstyrNavn(u) }));
  k.title = tekster.utstyr?.[u]?.beskrivelse ?? '';
  klikk(k, () => bruk(u));
  return k;
}
