import type { Bank, Friksjon, Resultat } from '../contracts';
import { finn, lag, settTekst } from './dom';
import { gjennomgang } from './gjennomgang';
import { etikett, medVerdi, t, type Verdier } from './tekst';

export const friksjonMerke = (f: Friksjon): HTMLSpanElement =>
  lag('span', { class: 'friksjon', 'data-f': String(f) }, t(`friksjon.${f}`));

export function lagResultatSkjerm(skjerm: HTMLElement) {
  const tittel = finn<HTMLHeadingElement>('h2', skjerm);
  const moh = finn('.resultat-moh', skjerm);
  const replikk = finn('.replikk', skjerm);
  const tall = finn('.resultat-tall', skjerm);
  const igjen = finn<HTMLButtonElement>('[data-handling="igjen"]', skjerm);
  const liste = finn<HTMLOListElement>('.resultat-liste', skjerm);
  tittel.tabIndex = -1;
  settTekst(igjen, t('resultat.igjen'));
  liste.setAttribute('aria-label', etikett('resultat.gjennomgang'));

  return {
    tittel,
    igjen,
    vis(r: Resultat, bank: Bank, linje: string): void {
      const verdier: Verdier = { moh: r.moh, stil: r.stil, tak: r.tak, glipp: r.glipp };
      settTekst(tittel, t(`resultat.${r.utfall}`, verdier));
      settTekst(moh, t('resultat.moh', verdier));
      settTekst(replikk, linje);
      tall.replaceChildren(
        ...(['stil', 'tak', 'glipp'] as const).map((navn) =>
          lag('div', {}, lag('dt', {}, etikett(`resultat.${navn}`)), lag('dd', {}, String(r[navn]))),
        ),
      );
      liste.replaceChildren(
        ...gjennomgang(r.logg, bank).map((rad) => {
          const ditt = lag('p');
          if (rad.svar !== undefined && rad.friksjon !== undefined) {
            ditt.append(medVerdi('resultat.dittSvar', 'svar', rad.svar), ' ', friksjonMerke(rad.friksjon));
          } else {
            ditt.append(t('resultat.ingenSvar'));
          }
          const li = lag('li', { class: 'resultat-rad' }, lag('p', {}, rad.sporsmal), ditt);
          if (rad.andre.length) li.append(lag('p', {}, medVerdi('resultat.urfjell', 'svar', rad.andre.join(', '))));
          return li;
        }),
      );
      skjerm.scrollTop = 0;
    },
  };
}
