// The result screen: altitude, what's new, sharing, the buttons and the answer review.
import type { Bank, Friksjon, Replikk, Resultat } from '../contracts';
import { lagDeling, protestLenke } from './deling';
import { finn, klikk, knapp, lag, settTekst, vern } from './dom';
import { gjennomgang } from './gjennomgang';
import { etikett, medVerdi, t, visReplikk, type Verdier } from './tekst';

export const friksjonMerke = (f: Friksjon): HTMLSpanElement =>
  lag('span', { class: 'friksjon', 'data-f': String(f) }, t(`friksjon.${f}`));

export interface ResultatValg {
  igjen(): void;
  protest(): void;
  tilStart(): void;
  lesOpp(tekst: string): void;
}

export interface Ekstra {
  linje: Replikk | undefined;
  /** How the duel went, '' when this was not a duel. */
  duell: string;
  /** Record, new achievements and days in a row. */
  nytt: string[];
  /** The run can be saved by a protest. */
  protest: boolean;
}

export function lagResultatSkjerm(skjerm: HTMLElement, valg: ResultatValg) {
  const tittel = finn<HTMLHeadingElement>('h2', skjerm);
  const moh = finn('.resultat-moh', skjerm);
  const replikk = finn('.replikk', skjerm);
  const tall = finn('.resultat-tall', skjerm);
  const duell = finn('.resultat-duell', skjerm);
  const nytt = finn('.resultat-nytt', skjerm);
  const igjen = finn<HTMLButtonElement>('[data-handling="igjen"]', skjerm);
  const tilStart = finn<HTMLButtonElement>('[data-handling="til-start"]', skjerm);
  const liste = finn<HTMLOListElement>('.resultat-liste', skjerm);
  const deling = lagDeling(finn('.resultat-deling', skjerm), valg.lesOpp);
  tittel.tabIndex = -1;
  settTekst(tilStart, t('resultat.tilStart'));
  liste.setAttribute('aria-label', etikett('resultat.gjennomgang'));

  const protest = knapp('protest', 'sekundar', t('protest.heng'));
  const forklaring = lag('p', {}, t('protest.forklaring'));
  klikk(protest, valg.protest);
  klikk(igjen, valg.igjen);
  klikk(tilStart, valg.tilStart);

  return {
    tittel,
    vis(r: Resultat, bank: Bank, ekstra: Ekstra): void {
      const verdier: Verdier = { moh: r.moh, stil: r.stil, tak: r.tak, glipp: r.glipp };
      settTekst(tittel, t(`resultat.${r.utfall}`, verdier));
      settTekst(moh, t('resultat.moh', verdier));
      visReplikk(replikk, ekstra.linje);
      tall.replaceChildren(
        ...(['stil', 'tak', 'glipp'] as const).map((navn) =>
          lag('div', {}, lag('dt', {}, etikett(`resultat.${navn}`)), lag('dd', {}, String(r[navn]))),
        ),
      );
      settTekst(duell, ekstra.duell);
      duell.hidden = !ekstra.duell;
      nytt.replaceChildren(...ekstra.nytt.map((tekst) => lag('li', {}, tekst)));
      nytt.hidden = !ekstra.nytt.length;
      settTekst(igjen, t(r.modus === 'fritur' ? 'resultat.igjen' : 'resultat.fritur'));
      if (ekstra.protest) igjen.after(protest, forklaring);
      else {
        protest.remove();
        forklaring.remove();
      }
      deling.vis(r);

      const rader = gjennomgang(r.logg, bank).map((rad) => {
        const ditt = lag('p');
        if (rad.svar !== undefined && rad.friksjon !== undefined) {
          ditt.append(medVerdi('resultat.dittSvar', 'svar', rad.svar), ' ', friksjonMerke(rad.friksjon));
        } else {
          ditt.append(t('resultat.ingenSvar'));
        }
        const li = lag('li', { class: 'resultat-rad' }, lag('p', {}, rad.sporsmal), ditt);
        if (rad.andre.length) {
          const nokkel = rad.urfjell ? 'resultat.urfjell' : 'resultat.sjeldnere';
          li.append(lag('p', {}, medVerdi(nokkel, 'svar', rad.andre.join(', '))));
        }
        return { id: rad.id, sporsmal: rad.sporsmal, li };
      });
      // A contested answer is listed with its question, with a ready-made issue the player may send.
      for (const p of r.protester) {
        const rad = [...rader].reverse().find((x) => x.id === p.sporsmalId);
        rad?.li.append(
          lag('p', {}, `«${p.svar}» · `, lag('a', {
            'data-handling': 'meld-fra',
            href: protestLenke(p.sporsmalId, rad.sporsmal, p.svar),
            target: '_blank',
            rel: 'noopener noreferrer',
          }, t('protest.meld'))),
        );
      }
      liste.replaceChildren(...rader.map((x) => x.li));
      vern([igjen, protest, tilStart, ...deling.knapper]);
      skjerm.scrollTop = 0;
    },
  };
}
