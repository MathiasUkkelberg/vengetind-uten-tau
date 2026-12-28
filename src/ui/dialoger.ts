// Setup, statistics, settings and Om: native <dialog>s, filled when opened and emptied when closed.
import { PRESTASJONER, type DialogNavn, type Figur, type Fremgang, type Utstyr } from '../contracts';
import { gradIndeks } from '../engine/index';
import { REPO } from './deling';
import { finn, klikk, knapp, lag, settTekst } from './dom';
import { FIGURER, UTSTYR, type Lagret } from './lagring';
import { etikett, t, tekster } from './tekst';

export type ValgtModus = 'dagens' | 'fritur';

export interface OppsettInfo {
  dagensFerdig: boolean;
  duell: boolean;
  /** An unfinished Dagens tur is waiting. */
  dagensPaabegynt: boolean;
}

export interface DialogKilde {
  les(): Lagret;
  skriv(nytt: Partial<Lagret>): void;
  fremgang(): Fremgang;
  antall: number;
  klar(): boolean;
  oppsett(): OppsettInfo;
  start(modus: ValgtModus): void;
  lydEndret(): void;
}

export function lagDialoger(app: HTMLElement, kilde: DialogKilde) {
  const dialog = (navn: DialogNavn) => finn<HTMLDialogElement>(`[data-dialog="${navn}"]`, app);

  const lukkKnapp = (d: HTMLDialogElement) => {
    const k = knapp('lukk', 'stille', t('dialog.lukk'));
    klikk(k, () => d.close());
    return k;
  };
  const overskrift = (navn: DialogNavn, tekst: string) => lag('h2', { id: `${navn}-tittel`, tabindex: '-1' }, tekst);

  const valg = (
    attributter: Record<string, string>, navn: string, beskrivelse: string, bilde?: string,
  ): { rot: HTMLLabelElement; input: HTMLInputElement } => {
    const input = lag('input', attributter);
    const rot = lag('label', { class: 'valg' }, input);
    if (bilde) rot.append(lag('span', { class: bilde, 'aria-hidden': 'true' }));
    // design.css sets the first line as the name (white-space: pre-line).
    rot.append(lag('span', { class: 'valg-tekst' }, beskrivelse ? `${navn}\n${beskrivelse}` : navn));
    return { rot, input };
  };

  function oppsett(): (Node | string)[] {
    const info = kilde.oppsett();
    let modus: ValgtModus = info.dagensFerdig ? 'fritur' : 'dagens';
    const startKnapp = knapp('start', 'primar', '');
    const visStart = () =>
      settTekst(
        startKnapp,
        info.duell ? t('start.taDuell') : modus === 'dagens' && info.dagensPaabegynt ? t('start.fortsett') : t('start.klatre'),
      );

    const moduser = lag('fieldset', { 'data-valg': 'modus' }, lag('legend', {}, etikett('oppsett.tur')));
    for (const m of ['dagens', 'fritur'] as const) {
      const v = valg(
        { type: 'radio', name: 'modus', 'data-handling': 'velg-modus', 'data-modus': m },
        t(`modus.${m}`), '',
      );
      v.input.checked = m === modus;
      v.input.disabled = m === 'dagens' && info.dagensFerdig;
      v.input.addEventListener('change', () => {
        modus = m;
        visStart();
      });
      moduser.append(v.rot);
    }
    // A duel is always the mountain from the link; only the climber and the pack are yours to choose.
    moduser.hidden = info.duell;

    const figurer = lag('fieldset', { 'data-valg': 'figur' }, lag('legend', {}, etikett('oppsett.klatrer')));
    const aapen = (f: Figur) => f !== 'turid' || kilde.fremgang().topper > 0;
    const valgtFigur = aapen(kilde.les().figur) ? kilde.les().figur : 'pal';
    for (const f of FIGURER) {
      const info2 = tekster.figurer?.[f];
      const v = valg(
        { type: 'radio', name: 'figur', 'data-handling': 'velg-figur', 'data-figur': f },
        info2?.navn ?? '', aapen(f) ? (info2?.beskrivelse ?? '') : t('oppsett.laast'), 'figur-bilde',
      );
      v.input.checked = f === valgtFigur;
      v.input.disabled = !aapen(f);
      v.input.addEventListener('change', () => kilde.skriv({ figur: f }));
      figurer.append(v.rot);
    }

    const forklaring = lag('legend', {}, t('oppsett.sekk', { antall: kilde.antall }));
    const teller = lag('p', { 'aria-live': 'polite' });
    const sekk = lag('fieldset', { 'data-valg': 'sekk' }, forklaring);
    const bokser: [Utstyr, HTMLInputElement][] = [];
    const visSekk = () => {
      const valgt = kilde.les().sekk;
      for (const [u, boks] of bokser) {
        boks.checked = valgt.includes(u);
        boks.disabled = !boks.checked && valgt.length >= kilde.antall;
      }
      settTekst(teller, t('oppsett.valgt', { valgt: valgt.length, antall: kilde.antall }));
    };
    for (const u of UTSTYR) {
      const v = valg(
        { type: 'checkbox', 'data-handling': 'velg-utstyr', 'data-utstyr': u },
        tekster.utstyr?.[u]?.navn ?? '', tekster.utstyr?.[u]?.beskrivelse ?? '', 'utstyr-ikon',
      );
      bokser.push([u, v.input]);
      v.input.addEventListener('change', () => {
        const uten = kilde.les().sekk.filter((x) => x !== u);
        kilde.skriv({ sekk: v.input.checked ? [...uten, u].slice(-kilde.antall) : uten });
        visSekk();
      });
      sekk.append(v.rot);
    }
    sekk.append(teller);
    visSekk();
    visStart();

    startKnapp.disabled = !kilde.klar();
    const d = dialog('oppsett');
    klikk(startKnapp, () => {
      d.close();
      kilde.start(modus);
    });
    return [overskrift('oppsett', t('oppsett.tittel')), moduser, figurer, sekk, startKnapp, lukkKnapp(d)];
  }

  function statistikk(): (Node | string)[] {
    const f = kilde.fremgang();
    const tall: [string, string][] = [
      [etikett('statistikk.grad'), tekster.grader?.[gradIndeks(f)] ?? ''],
      [etikett('statistikk.hoyest'), String(f.besteMoh)],
      [etikett('statistikk.stil'), String(f.besteStil)],
      [etikett('statistikk.turer'), String(f.turer)],
      [etikett('statistikk.topper'), String(f.topper)],
      [etikett('statistikk.rekke'), String(f.rekke)],
    ];
    const prestasjoner = lag('ul', { class: 'prestasjoner' });
    for (const id of PRESTASJONER) {
      const p = tekster.prestasjoner?.find((x) => x.id === id);
      const tatt = f.prestasjoner.includes(id);
      prestasjoner.append(
        lag(
          'li', { class: 'prestasjon', 'data-tatt': String(tatt) },
          `${p?.navn ?? ''}\n${p?.beskrivelse ?? ''}`,
          // The mark shows it; a screen reader is told.
          ...(tatt ? [] : [lag('span', { class: 'kun-skjermleser' }, ` ${t('statistikk.laast')}`)]),
        ),
      );
    }
    return [
      overskrift('statistikk', t('statistikk.tittel')),
      ...(f.turer ? [] : [lag('p', {}, t('statistikk.tomt'))]),
      lag('dl', { class: 'stat-tall' }, ...tall.map(([dt, dd]) => lag('div', {}, lag('dt', {}, dt), lag('dd', {}, dd)))),
      lag('h3', {}, etikett('statistikk.prestasjoner')),
      prestasjoner,
      lukkKnapp(dialog('statistikk')),
    ];
  }

  function innstillinger(): (Node | string)[] {
    const l = kilde.les();
    const bryter = (handling: string, tekst: string, paa: boolean, endre: (paa: boolean) => void) => {
      const input = lag('input', { type: 'checkbox', role: 'switch', 'data-handling': handling });
      input.checked = paa;
      input.addEventListener('change', () => endre(input.checked));
      return lag('label', { class: 'bryter' }, input, lag('span', {}, tekst));
    };
    const skyver = (hva: 'effekter' | 'musikk') => {
      const input = lag('input', { type: 'range', min: '0', max: '10', step: '1', 'data-handling': `sett-${hva}` });
      input.value = String(l[hva]);
      input.addEventListener('input', () => {
        kilde.skriv({ [hva]: Number(input.value) });
        kilde.lydEndret();
      });
      return lag('label', { class: 'skyver' }, lag('span', {}, t(`innstillinger.${hva}`)), input);
    };
    return [
      overskrift('innstillinger', t('innstillinger.tittel')),
      bryter('lyd', t('innstillinger.lyd'), l.lyd, (lyd) => {
        kilde.skriv({ lyd });
        kilde.lydEndret();
      }),
      skyver('effekter'),
      skyver('musikk'),
      bryter('sett-rolig', t('innstillinger.rolig'), l.rolig, (rolig) => kilde.skriv({ rolig })),
      lag('p', {}, t('innstillinger.roligForklaring')),
      lukkKnapp(dialog('innstillinger')),
    ];
  }

  function om(): (Node | string)[] {
    const lenke = (href: string, tekst: string) =>
      lag('p', {}, lag('a', { href, target: '_blank', rel: 'noopener noreferrer' }, tekst));
    return [
      overskrift('om', t('om.tittel')),
      ...(tekster.om ?? []).map((avsnitt) => lag('p', {}, avsnitt)),
      lenke(REPO, t('om.kildekode')),
      lenke(`${REPO}/blob/main/CREDITS.md`, t('om.lisenser')),
      lukkKnapp(dialog('om')),
    ];
  }

  const innhold = { oppsett, statistikk, innstillinger, om };
  for (const navn of Object.keys(innhold) as DialogNavn[]) {
    const d = dialog(navn);
    // The close event is queued, so a dialog opened again at once must not be emptied.
    d.addEventListener('close', () => {
      if (!d.open) finn('.dialog-innhold', d).replaceChildren();
    });
  }

  return {
    aapne(navn: DialogNavn): void {
      const d = dialog(navn);
      if (d.open) return;
      finn('.dialog-innhold', d).replaceChildren(...innhold[navn]());
      d.showModal();
      finn('h2', d).focus();
    },
  };
}
