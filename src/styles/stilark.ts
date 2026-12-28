// Style sheet for review, never published (Vite only builds index.html). Owner: design.
// /src/styles/stilark.html           every state, each in its own 375x667 and 375x330 frame
// /src/styles/stilark.html?s=glipp   one state, full window
// The markup is the skeleton from ops/specs/phase-1.md; the copy here is only sample text.
import './index.css';
import tekster from '../data/tekster.json';
import { SEKSJONER, landingMoh, type Resultat, type Tilstand } from '../contracts';
import { t as tx } from '../ui/tekst';
import { lagDelebilde } from './delebilde';
import { lagSilhuett } from '../scene/silhuett';
import { SKYLINE } from '../terrain/skyline';
import { friFlate } from '../ui/flate';

type Skjerm = 'start' | 'klatring' | 'hylle' | 'resultat';
interface Tilfelle {
  skjerm: Skjerm;
  attr?: Record<string, string>;
  pumpe?: number;
  uvaer?: number;
  klokke?: string;
  melding?: [type: string, tekst: string, friksjon?: number];
  replikk?: string;
  hint?: string;
  svar?: string;
  glipp?: boolean;
  pause?: boolean;
  moh?: string;
  hvem?: string;
  igjen?: number;
  protest?: boolean;
  sekk?: string[];
  sporsmal?: string;
  startTur?: string;
  dempet?: boolean;
  dialog?: 'oppsett' | 'statistikk' | 'innstillinger' | 'om';
  duell?: string;
  nytt?: string[];
  vatt?: boolean;
  termos?: boolean;
  spenstig?: boolean;
}

const SVARER = { 'data-fase': 'svarer' };
const VELG = { 'data-fase': 'velgGrep' };
const HYLLE = { 'data-fase': 'hylle' };
const FERDIG = { 'data-fase': 'ferdig' };
const START = { 'data-fase': 'start' };
const SEKK = ['kalk', 'proteinshake'];
/** The longest question the content rules allow is 70 characters. */
const LANGT = 'Nevn noe du må ha kontroll på før du går ut på en bre om vinteren her';

const TILFELLER: Record<string, Tilfelle> = {
  start: { skjerm: 'start', attr: START, startTur: tx('start.dagens', { turNr: 12 }) },
  startDuell: { skjerm: 'start', attr: START, startTur: tx('start.duell', { moh: 1488 }), dempet: true },
  startFerdig: { skjerm: 'start', attr: START, startTur: tx('start.dagensFerdig', { moh: 1852 }) },
  velgGrep: {
    skjerm: 'klatring', attr: VELG, pumpe: 0, moh: '526', sekk: SEKK, igjen: 1,
    hint: tx('hint.velgGrep'),
  },
  riktig: {
    skjerm: 'klatring', attr: { ...VELG, 'data-seksjon': '1' }, pumpe: 0.24, moh: '718', sekk: SEKK, igjen: 3,
    melding: ['riktig', 'Kalksten sitter.', 4], replikk: 'Den hadde jeg ikke kommet på. Ikke si det til noen.', hvem: 'trygve',
    hint: tx('hint.riktig'),
  },
  nesten: {
    skjerm: 'klatring', attr: { ...VELG, 'data-seksjon': '1' }, pumpe: 0.31, moh: '760', sekk: SEKK, igjen: 2,
    melding: ['nesten', 'Godkjent. Det skrives Åndalsnes.', 2], replikk: 'Nært nok på fjellet, vennen.', hvem: 'turid',
  },
  verstVelg: {
    skjerm: 'klatring', attr: { ...VELG, 'data-seksjon': '1' }, pumpe: 0.55, moh: '838', sekk: SEKK, igjen: 2,
    melding: ['nesten', tx('svar.nesten', { svar: 'Trollveggen i Romsdal' }), 4], spenstig: true, hint: tx('hint.sekk'),
    replikk: 'Den hadde jeg ikke kommet på.', hvem: 'trygve',
  },
  svarer: { skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '1' }, pumpe: 0.38, moh: '804', sekk: SEKK },
  glipp: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '2' }, pumpe: 0.56, moh: '942', glipp: true, svar: 'flyndrefisk',
    melding: ['glipp', tx('svar.glipp', { svar: 'flyndrefisk' })], protest: true, sekk: SEKK,
    replikk: 'Gunnvor ser en annen vei.', hvem: 'gunnvor',
  },
  verst: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '3' }, pumpe: 0.66, moh: '1402', glipp: true,
    svar: 'vinterbrevandrerutstyr', sporsmal: LANGT, protest: true, sekk: SEKK, hint: tx('hint.sekk'),
    melding: ['glipp', tx('svar.glipp', { svar: 'vinterbrevandrerutstyr' })],
  },
  brukt: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '2' }, pumpe: 0.5, moh: '942', svar: 'torsk',
    melding: ['brukt', tx('svar.brukt', { svar: 'torsk' })], sekk: ['formelsamling', 'skifeller'],
  },
  marin80: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '2' }, pumpe: 0.86, moh: '1104', sekk: SEKK,
    replikk: 'Kavitasjon i underarmene.', hvem: 'klatrer',
  },
  pumpe80: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '3' }, pumpe: 0.83, moh: '1307', uvaer: 0.45,
    replikk: 'Du rister. Det er lov.', hvem: 'trygve',
  },
  pumpe95: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '4' }, pumpe: 0.96, moh: '1560', uvaer: 0.7,
    melding: ['glipp', tx('svar.glipp', { svar: 'sno' })], glipp: true,
  },
  uvaer: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '4', 'data-vatt': 'true' }, pumpe: 0.64, moh: '1602', uvaer: 1,
    klokke: tx('hud.uvaerHer'), replikk: 'Nå er det vått. Alt blir ett hakk glattere.', hvem: 'turid',
  },
  hylle: {
    skjerm: 'hylle', attr: { ...HYLLE, 'data-seksjon': '3' }, pumpe: 0.3, moh: '1488', uvaer: 0.6,
    replikk: 'Fin hylle. Verre over.', hvem: 'trygve', hint: tx('hint.hylle'),
  },
  hylleVatt: {
    skjerm: 'hylle', attr: { ...HYLLE, 'data-seksjon': '4', 'data-vatt': 'true', 'data-pumpe': '80' }, pumpe: 0.82,
    moh: '1662', uvaer: 1, vatt: true, termos: true, replikk: 'Kakao?', hvem: 'turid',
  },
  topp: {
    skjerm: 'resultat', attr: { ...FERDIG, 'data-utfall': 'topp', 'data-seksjon': '5' }, moh: '1852',
    duell: tx('duell.vant', { moh: 1488 }),
    nytt: [tx('resultat.rekord'), tx('resultat.nyPrestasjon', { navn: 'Første topp' })],
  },
  snudde: { skjerm: 'resultat', attr: { ...FERDIG, 'data-utfall': 'snudde', 'data-seksjon': '2' }, moh: '1223' },
  falt: {
    skjerm: 'resultat', attr: { ...FERDIG, 'data-utfall': 'falt', 'data-seksjon': '3' }, moh: '622',
    duell: tx('duell.tapte', { moh: 1488 }), protest: true,
  },
  pause: { skjerm: 'klatring', attr: SVARER, pumpe: 0.38, moh: '804', pause: true },
  oppsett: { skjerm: 'start', attr: START, dialog: 'oppsett' },
  statistikk: { skjerm: 'start', attr: START, dialog: 'statistikk' },
  innstillinger: { skjerm: 'start', attr: START, dialog: 'innstillinger' },
  om: { skjerm: 'start', attr: START, dialog: 'om' },
};

/** The dialogs as ui builds them, from the markup in ops/specs/phase-2.md. */
function dialog(navn: NonNullable<Tilfelle['dialog']>): string {
  const lukk = `<button class="knapp" type="button" data-variant="stille" data-handling="lukk">${tx('dialog.lukk')}</button>`;
  const valg = (type: string, gruppe: string, data: string, bilde: string, tekst: string, ekstra = '') =>
    `<label class="valg"><input type="${type}" name="${gruppe}" ${data} ${ekstra}>${bilde}<span class="valg-tekst">${tekst}</span></label>`;
  const innhold = {
    oppsett: () => `<h2 id="oppsett-tittel">${tx('oppsett.tittel')}</h2>
      <fieldset data-valg="modus"><legend>${tx('oppsett.tur')}</legend>
        ${valg('radio', 'modus', 'data-handling="velg-modus" data-modus="dagens"', '', tx('modus.dagens'), 'checked')}
        ${valg('radio', 'modus', 'data-handling="velg-modus" data-modus="fritur"', '', tx('modus.fritur'))}</fieldset>
      <fieldset data-valg="figur"><legend>${tx('oppsett.klatrer')}</legend>
        ${Object.entries(tekster.figurer).map(([id, f]) => valg('radio', 'figur', `data-handling="velg-figur" data-figur="${id}"`,
          '<span class="figur-bilde"></span>',
          `${f.navn}\n${id === 'turid' ? tx('oppsett.laast') : f.beskrivelse}`,
          id === 'pal' ? 'checked' : id === 'turid' ? 'disabled' : '')).join('')}</fieldset>
      <fieldset data-valg="sekk"><legend>${tx('oppsett.sekk', { antall: 2 })}</legend>
        ${Object.entries(tekster.utstyr).map(([id, u]) => valg('checkbox', 'sekk', `data-handling="velg-utstyr" data-utstyr="${id}"`,
          '<span class="utstyr-ikon"></span>', `${u.navn}\n${u.beskrivelse}`, SEKK.includes(id) ? 'checked' : '')).join('')}</fieldset>
      <button class="knapp" type="button" data-variant="primar" data-handling="start">${tx('start.klatre')}</button>${lukk}`,
    statistikk: () => `<h2 id="statistikk-tittel">${tx('statistikk.tittel')}</h2>
      <dl class="stat-tall">${[['grad', 'Hyllekandidat'], ['hoyest', '1662'], ['stil', '2290'], ['turer', '14'], ['topper', '0'], ['rekke', '5']]
        .map(([k, v]) => `<div><dt>${tx(`statistikk.${k}` as 'statistikk.grad')}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <h3>${tx('statistikk.prestasjoner')}</h3><ul class="prestasjoner">${tekster.prestasjoner.map((p, i) =>
        `<li class="prestasjon" data-tatt="${i < 2}">${p.navn}\n${p.beskrivelse}</li>`).join('')}</ul>${lukk}`,
    innstillinger: () => `<h2 id="innstillinger-tittel">${tx('innstillinger.tittel')}</h2>
      <label class="bryter"><input type="checkbox" role="switch" data-handling="lyd" checked><span>${tx('innstillinger.lyd')}</span></label>
      <label class="skyver"><span>${tx('innstillinger.effekter')}</span><input type="range" min="0" max="10" value="8"></label>
      <label class="skyver"><span>${tx('innstillinger.musikk')}</span><input type="range" min="0" max="10" value="4"></label>
      <label class="bryter"><input type="checkbox" role="switch" data-handling="sett-rolig"><span>${tx('innstillinger.rolig')}</span></label>
      <p>${tx('innstillinger.roligForklaring')}</p>${lukk}`,
    om: () => `<h2 id="om-tittel">${tx('om.tittel')}</h2>${tekster.om.map((p) => `<p>${p}</p>`).join('')}
      <p><a href="#">${tx('om.kildekode')}</a> <a href="#">${tx('om.lisenser')}</a></p>${lukk}`,
  };
  return `<dialog class="dialog" data-dialog="${navn}" aria-labelledby="${navn}-tittel"><div class="dialog-innhold">${innhold[navn]()}</div></dialog>`;
}

const hold = (grep: string, indeks: number, navn: string, steg: string, kategori: string, ekstra = '') => `
  <button class="grep" data-grep="${grep}" data-indeks="${indeks}" data-handling="velg-grep" ${ekstra}>
    <span class="grep-form"></span><span class="grep-navn">${navn}</span><span class="grep-steg">${steg}</span><span class="grep-kategori">${kategori}</span></button>`;

const friksjon = (f?: number) =>
  `<span class="friksjon"${f ? ` data-f="${f}"` : ''}>${f ? tx(`friksjon.${f}` as 'friksjon.4') : ''}</span>`;

const rad = (sporsmal: string, ditt: string, f: number | undefined, andre: string) =>
  `<li class="resultat-rad"><p>${sporsmal}</p><p>Du svarte: ${ditt} ${friksjon(f)}</p><p>Seigere svar: ${andre}</p></li>`;

function app(t: Tilfelle): string {
  const vis = (s: Skjerm) => (s === t.skjerm ? '' : 'hidden');
  const p = Math.round((t.pumpe ?? 0) * 100);
  const attr: Record<string, string> = {
    'data-fase': 'start',
    'data-pumpe': p >= 95 ? '95' : p >= 80 ? '80' : p >= 50 ? '50' : 'rolig',
    'data-tastatur': 'nede',
    'data-visning': '2d',
    ...t.attr,
  };
  const [type, tekst, f] = t.melding ?? [];
  const utfall = (attr['data-utfall'] ?? 'topp') as 'topp' | 'snudde' | 'falt';
  const ting = (u: string) =>
    `<button class="sekk-ting" type="button" data-handling="bruk" data-utstyr="${u}" aria-label="Bruk ${u}"><span class="utstyr-ikon"></span></button>`;
  const hvem = t.hvem ?? '';
  const navn = hvem === 'trygve' || hvem === 'turid' ? `<b class="replikk-hvem">${tx(`navn.${hvem}`)}</b> ` : '';
  const replikk = `<p class="replikk" ${hvem ? `data-hvem="${hvem}"` : ''}>${t.replikk ? navn + t.replikk : ''}</p>`;
  const protest = t.protest
    ? `<button class="protest" type="button" data-handling="protest">${tx('protest.knapp')}</button>`
    : '';
  const info = [
    `${tx('hud.klokke', { klokke: '09:40' })} · ${t.klokke ?? tx('hud.uvaerOm', { min: 40 })}`,
    t.vatt ? tx('hylle.vatt') : tx('hylle.bratt', { prosent: 33 }),
  ].join('\n');
  return `
<div class="app" ${Object.entries(attr).map(([k, v]) => `${k}="${v}"`).join(' ')}
     style="--pumpe:${t.pumpe ?? 0};--uvaer:${t.uvaer ?? 0.1}">
  <div class="fjell" aria-hidden="true"></div>
  <button class="lydknapp" type="button" data-handling="lyd" aria-pressed="${!t.dempet}" aria-label="${tx('lyd.knapp')}"></button>
  <header class="hud" ${t.skjerm === 'klatring' || t.skjerm === 'hylle' ? '' : 'hidden'}>
    <p class="hud-moh"><span>${t.moh ?? '526'}</span> moh</p>
    <div class="hud-pumpe" role="meter" aria-label="Pump" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><span class="hud-pumpe-fyll"></span></div>
    <p class="hud-uvaer">${t.klokke ?? '09:40 · uvær om 85 min'}</p>
  </header>
  <section class="skjerm" data-skjerm="start" ${vis('start')}>
    <h1 class="tittel">VENGETIND <span>UTEN TAU</span></h1><p class="undertekst">${tx('start.undertekst')}</p>
    <p class="start-tur">${t.startTur ?? ''}</p>
    <button class="knapp" data-variant="primar" data-handling="start">${tx('start.klatre')}</button>
    <nav class="start-meny">${(['oppsett', 'statistikk', 'innstillinger', 'om'] as const)
      .map((h) => `<button class="knapp" type="button" data-variant="stille" data-handling="${h}">${tx(`start.${h}`)}</button>`)
      .join('')}</nav>
    <footer class="bunntekst"><p>Spill, ikke førerbok. Ikke klatre uten tau på ordentlig.</p><p>Terrengdata © Kartverket (CC BY 4.0)</p></footer>
  </section>
  <section class="skjerm" data-skjerm="klatring" ${vis('klatring')}>
    <div class="sekk" role="group" aria-label="Sekk">${(t.sekk ?? []).map(ting).join('')}</div>
    <div class="panel">
      <p class="melding" ${type ? `data-type="${type}"` : ''}>${tekst ?? ''} ${friksjon(f)}${t.spenstig ? ` <span>${tx('svar.spenstig')}</span>` : ''}${protest}</p>
      ${replikk}<p class="hint">${t.hint ?? ''}</p>
      <p class="steg-igjen" data-igjen="${t.igjen ?? ''}">${t.igjen ? tx('steg.tilHylla', { steg: t.igjen }) : ''}</p>
      <div class="grep-rad">
        ${hold('jugg', 0, 'Jugg', '1 steg', 'Trening')}
        ${hold('list', 1, 'List', '2 steg', 'Marinteknikk')}
        ${hold('mikro', 2, 'Mikro', '3 steg', 'Klatring')}
      </div>
      <p class="sporsmal" id="sporsmal" data-sporsmal-id="marin-001">${t.sporsmal ?? 'Nevn en fisk det fiskes kommersielt på utenfor norskekysten'}</p>
      <form class="svarskjema" onsubmit="return false">
        <input class="svarfelt" aria-labelledby="sporsmal" maxlength="60" enterkeyhint="go" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" value="${t.svar ?? ''}" ${t.glipp ? 'data-type="glipp"' : ''}>
        <button class="knapp" data-variant="primar" data-handling="svar">Svar</button>
        <button class="knapp" data-variant="stille" type="button" data-handling="bytt-grep">Bytt grep</button>
      </form>
    </div>
  </section>
  <section class="skjerm" data-skjerm="hylle" ${vis('hylle')}>
    <div class="hylle"><h2>${tx('hylle.tittel', { moh: t.moh ?? '' })}</h2>${replikk}
      <p class="hylle-innsats"><span class="innsats-snu">${tx('hylle.snuGir', { snuMoh: 1488 })}</span><span class="innsats-fall">${tx('hylle.fallGir', { fallMoh: 622 })}</span><span class="innsats-neste">${tx('hylle.nesteGir', { navn: 'Eggen', nesteMoh: 1662 })}</span><span class="innsats-info">${info}</span></p><p class="hint">${t.hint ?? ''}</p>
      <div class="hylle-valg">
        <button class="knapp" data-variant="sekundar" data-handling="hvil">${tx('hylle.hvil', { min: 15 })}</button>
        <button class="knapp" data-variant="primar" data-handling="videre">${tx('hylle.videre')}</button>
        <button class="knapp" data-variant="sekundar" data-handling="snu">${tx('hylle.snu')}</button>
        ${t.termos ? `<button class="sekk-ting" type="button" data-handling="bruk" data-utstyr="termos"><span class="utstyr-ikon"></span>${tx('hylle.termos')}</button>` : ''}
      </div></div>
  </section>
  <section class="skjerm" data-skjerm="resultat" ${vis('resultat')}>
    <div class="resultat"><h2>${tx(`resultat.${utfall}`)}</h2><p class="resultat-moh">${t.moh ?? ''} moh</p><p class="replikk" data-hvem="trygve"><b class="replikk-hvem">Trygve</b> Jeg sa jo at det gikk. Sa jeg ikke det?</p>
      <dl class="resultat-tall"><div><dt>Stil</dt><dd>1340</dd></div><div><dt>Tak</dt><dd>17</dd></div><div><dt>Glipp</dt><dd>3</dd></div></dl>
      <p class="resultat-duell">${t.duell ?? ''}</p><ul class="resultat-nytt">${(t.nytt ?? []).map((n) => `<li>${n}</li>`).join('')}</ul>
      <div class="resultat-deling">
        <button class="knapp" type="button" data-variant="sekundar" data-handling="del">${tx('del.knapp')}</button>
        <button class="knapp" type="button" data-variant="sekundar" data-handling="kopier">${tx('del.kopier')}</button>
        <button class="knapp" type="button" data-variant="sekundar" data-handling="lagre-bilde">${tx('del.lagreBilde')}</button>
        <button class="knapp" type="button" data-variant="sekundar" data-handling="utfordre">${tx('duell.utfordre')}</button>
      </div>
      <button class="knapp" data-variant="primar" data-handling="igjen">${tx('resultat.fritur')}</button>
      ${t.protest ? `<button class="knapp" type="button" data-variant="sekundar" data-handling="protest">${tx('protest.heng')}</button><p>${tx('protest.forklaring')}</p>` : ''}
      <button class="knapp" type="button" data-variant="stille" data-handling="til-start">${tx('resultat.tilStart')}</button>
      <ol class="resultat-liste">
        ${rad('Nevn en fisk det fiskes kommersielt på utenfor norskekysten', 'torsk', 1, 'brosme, lysing')}
        ${rad('Nevn en knute du bruker i en båt', 'flaggstikk', 4, 'trompetstikk, apenevestikk')}
        ${rad('Nevn et fjell i Romsdalen', 'Kalskråtinden', 5, 'Juratinden, Olaskarstind')}
      </ol></div>
  </section>
  <div class="pause" ${t.pause ? '' : 'hidden'}><p>Pause</p><button class="knapp" data-variant="primar" data-handling="fortsett">Fortsett</button></div>
  ${t.dialog ? dialog(t.dialog) : ''}
  <p class="kun-skjermleser" aria-live="polite"></p>
</div>`;
}

/** Draws the real 2D mountain and centres it in the uncovered area, the way ui does. */
function tegnFjell(t: Tilfelle): void {
  const appen = document.querySelector<HTMLElement>('.app')!;
  const element = appen.querySelector<HTMLElement>('.fjell')!;
  const visning = lagSilhuett({ element, skyline: SKYLINE, redusertBevegelse: true });
  const moh = Number((t.moh ?? '526').replace(/\s/g, ''));
  if (t.skjerm !== 'start') {
    const seksjon = Number(t.attr?.['data-seksjon'] ?? 0);
    visning.ramme(1, {
      fase: 'svarer', seksjon, steg: 0, moh, minutter: 100 * (t.uvaer ?? 0.1), uvaerMin: 100,
      vatt: t.attr?.['data-vatt'] === 'true',
    } as unknown as Tilstand);
  }
  const med = (q: string, side: 'topp' | 'bunn' | 'panel') => {
    const e = appen.querySelector(q);
    return e?.getClientRects().length ? [{ boks: e.getBoundingClientRect(), side }] : [];
  };
  visning.settFriFlate(friFlate(element.getBoundingClientRect(), [
    ...med('.hud', 'topp'), ...med('.tittel', 'topp'), ...med('.undertekst', 'topp'),
    ...med('.skjerm[data-skjerm="start"] > .start-tur', 'bunn'), ...med('.skjerm > [data-handling="start"]', 'bunn'),
    ...med('.start-meny', 'bunn'), ...med('.bunntekst', 'bunn'), ...med('.sekk', 'panel'),
    ...med('.panel', 'panel'), ...med('.hylle', 'panel'), ...med('.resultat', 'panel'),
  ]));
}

/** Copies every :active and :focus-visible rule to a class, so the sheet can show those states standing still. */
function fastfrysTilstander(): void {
  const kopier: string[] = [];
  const gaa = (regler: CSSRuleList) => {
    for (const r of regler) {
      if (r instanceof CSSStyleRule && /:active|:focus-visible/.test(r.selectorText)) {
        kopier.push(r.cssText.replaceAll(':active', '.er-trykket').replaceAll(':focus-visible', '.er-fokus'));
      } else if (r instanceof CSSImportRule && r.styleSheet) gaa(r.styleSheet.cssRules);
    }
  };
  for (const ark of document.styleSheets) gaa(ark.cssRules);
  const stil = document.createElement('style');
  stil.textContent = kopier.join('\n');
  document.head.append(stil);
}

function komponenter(): string {
  const knapp = (variant: string, tekst: string) =>
    ['', 'er-trykket', 'er-fokus', 'disabled']
      .map(
        (s) =>
          `<figure><button class="knapp ${s === 'disabled' ? '' : s}" data-variant="${variant}" ${s === 'disabled' ? 'disabled' : ''}>${tekst}</button><figcaption>${variant} ${s || 'normal'}</figcaption></figure>`,
      )
      .join('');
  const holdRad = (navn: string, ekstra: string) => `
    <p>${navn}</p><div class="grep-rad">
      ${hold('jugg', 0, 'Jugg', '1 steg', 'Trening', ekstra)}
      ${hold('list', 1, 'List', '2 steg', 'Marin', ekstra)}
      ${hold('mikro', 2, 'Mikro', '3 steg', 'Fjell', ekstra)}
    </div>`;
  return `
<style>
  body { overflow: auto; }
  main { padding: 12px; display: grid; gap: 12px; max-width: 700px; }
  figure { display: inline-grid; gap: 4px; margin: 0 8px 8px 0; font-size: 12px; }
  .mork { background: var(--gneis); color: var(--sno); padding: 12px; display: grid; gap: 8px; }
  .vis-pumpe { position: relative; display: inline-block; width: 190px; height: 34px; }
  .vis-pumpe .hud-pumpe { position: absolute; right: 0; }
  .ikoner { display: flex; flex-wrap: wrap; align-items: flex-start; }
  .ikoner figure { justify-items: center; }
  .lydknapp.fri { position: static; }
</style>
<main>
  <div class="mork">
    <div>${knapp('primar', 'Klatre videre')}</div>
    <div>${knapp('sekundar', 'Snu i tide')}</div>
    <div>${knapp('stille', 'Bytt grep')}</div>
    ${holdRad('normal', '')}${holdRad('valgt / trykket', 'aria-pressed="true"')}${holdRad('disabled', 'disabled')}
    <input class="svarfelt" aria-label="Svar" value="riktig felt i ro">
    <input class="svarfelt er-fokus" aria-label="Svar glipp" data-type="glipp" value="glipp">
    <p>${[1, 2, 3, 4, 5].map((f) => friksjon(f)).join(' ')}</p>
    <p class="melding" data-type="riktig">Riktig: brosme ${friksjon(5)}</p>
    <p class="melding" data-type="nesten">Nesten: Trollveggen ${friksjon(3)}</p>
    <p class="melding" data-type="glipp">Glipp. +12 pump</p>
    <p class="melding" data-type="brukt">Den har du brukt.</p>
    <p class="hint">Hint: svaret begynner på B.</p>
    <div class="ikoner">${['kalk', 'proteinshake', 'formelsamling', 'skifeller', 'termos']
      .map((u) => `<figure><button class="sekk-ting" data-utstyr="${u}" aria-label="Bruk ${u}"><span class="utstyr-ikon"></span></button><figcaption>${u}</figcaption></figure>`)
      .join('')}
      <figure><button class="sekk-ting er-trykket" data-utstyr="kalk" aria-label="trykket"><span class="utstyr-ikon"></span></button><figcaption>trykket</figcaption></figure>
      <figure><button class="sekk-ting er-fokus" data-utstyr="kalk" aria-label="fokus"><span class="utstyr-ikon"></span></button><figcaption>fokus</figcaption></figure>
      <figure><button class="sekk-ting" data-utstyr="kalk" aria-label="av" disabled><span class="utstyr-ikon"></span></button><figcaption>disabled</figcaption></figure>
      <figure><button class="sekk-ting" data-utstyr="proteinshake" aria-pressed="true" aria-label="aktiv"><span class="utstyr-ikon"></span></button><figcaption>aktiv</figcaption></figure>
    </div>
    <div class="ikoner">${['pal', 'bendik', 'sunniva', 'turid']
      .map((f) => `<figure><span class="figur-bilde" data-figur="${f}"></span><figcaption>${f}</figcaption></figure>`)
      .join('')}
      <figure><button class="lydknapp fri" aria-pressed="true" aria-label="Lyd på"></button><figcaption>lyd på</figcaption></figure>
      <figure><button class="lydknapp fri" aria-pressed="false" aria-label="Lyd av"></button><figcaption>lyd av</figcaption></figure>
    </div>
    <p class="melding" data-type="glipp">Glipp! «laks» holdt ikke.<button class="protest" type="button">Protester</button></p>
    <p class="melding" data-type="glipp">Glipp! «laks» holdt ikke.<button class="protest er-fokus" type="button">Protester</button></p>
  </div>
  <div>
    ${[0.2, 0.55, 0.83, 0.97]
      .map(
        (p) =>
          `<figure class="app-pumpe" data-pumpe="${p > 0.95 ? '95' : p > 0.8 ? '80' : p > 0.5 ? '50' : 'rolig'}" style="--pumpe:${p}"><span class="vis-pumpe"><span class="hud-pumpe" aria-hidden="true" aria-valuenow="${Math.round(p * 100)}"><span class="hud-pumpe-fyll"></span></span></span></figure>`,
      )
      .join('')}
    <div data-seksjon="2">${[0, 0.55, 0.83, 0.97]
      .map(
        (p) =>
          `<figure class="app-pumpe" data-pumpe="${p > 0.95 ? '95' : p > 0.8 ? '80' : p > 0.5 ? '50' : 'rolig'}" style="--pumpe:${p}"><span class="vis-pumpe"><span class="hud-pumpe" aria-hidden="true" aria-valuenow="${Math.round(p * 100)}"><span class="hud-pumpe-fyll"></span></span></span></figure>`,
      )
      .join('')}</div>
    <p>Samiske og norske tegn: Áá Čč Đđ Ŋŋ Šš Ŧŧ Žž Ńń Ææ Øø Åå</p>
  </div>
</main>`;
}

/** One finished run for each ending, and a fall in the storm. */
function eksempel(utfall: Resultat['utfall'], vatt = false, sek?: number, riktige = 2): Resultat {
  const seksjon = sek ?? (utfall === 'topp' ? 5 : utfall === 'snudde' ? 3 : 4);
  const tak = (grep: 'jugg' | 'list' | 'mikro') =>
    ({ sporsmalId: 'fjell-001', seksjon, grep, kategori: 'fjell' as const, svar: 'x', friksjon: 3 as const, glipp: 0, avvist: [], byttet: false });
  return {
    utfall, vatt, seksjon,
    moh: utfall === 'topp' ? 1852 : utfall === 'snudde' ? SEKSJONER[seksjon]!.tilMoh : landingMoh(seksjon, 2),
    stil: utfall === 'topp' ? 2290 : utfall === 'snudde' ? 1410 : 540,
    tak: utfall === 'topp' ? 31 : 19, glipp: utfall === 'topp' ? 1 : 6,
    seed: 1, dato: '2026-12-27', modus: utfall === 'falt' ? 'fritur' : 'dagens', turNr: utfall === 'falt' ? undefined : 12,
    figur: 'pal', roligTempo: vatt, logg: [tak('list'), tak('jugg')].slice(0, riktige), protester: [],
  };
}

async function visDelebilder(): Promise<void> {
  document.body.innerHTML = '<style>body{overflow:auto;background:#8d949f;display:flex;flex-wrap:wrap;gap:16px;padding:16px}img{width:360px;height:450px;display:block}</style>';
  // The three endings, the storm, then the cases that sit lowest or furthest from the middle of the picture.
  const saker = [
    ['topp'], ['snudde'], ['falt'], ['falt', true],
    ['falt', false, 1, 0], ['falt', false, 2], ['falt', false, 3], ['falt', false, 5], ['snudde', false, 1], ['falt', false, 1],
  ] as const;
  for (const [utfall, vatt, seksjon, riktige] of saker) {
    const r = eksempel(utfall, vatt, seksjon, riktige);
    const bilde = document.createElement('img');
    bilde.alt = `${utfall} seksjon ${r.seksjon}${vatt ? ' i uvær' : ''}`;
    bilde.src = URL.createObjectURL(await lagDelebilde(r, SKYLINE));
    document.body.append(bilde);
  }
}

const valg = new URLSearchParams(location.search).get('s');

if (valg === 'komponenter') {
  document.body.innerHTML = komponenter();
  // The pump colours are keyed on .app; point them at the figures on this sheet.
  for (const f of document.querySelectorAll<HTMLElement>('.app-pumpe')) {
    const niva = f.dataset.pumpe;
    const farge = niva === '50' ? 'var(--sva)' : niva === 'rolig' ? 'var(--fjord)' : 'var(--pumpa)';
    f.querySelector<HTMLElement>('.hud-pumpe')!.style.setProperty('--pumpefarge', farge);
  }
  fastfrysTilstander();
} else if (valg === 'delebilder') {
  void visDelebilder();
} else if (valg && TILFELLER[valg]) {
  document.body.innerHTML = app(TILFELLER[valg]);
  void document.fonts.ready.then(() => tegnFjell(TILFELLER[valg]!));
  document.querySelector<HTMLDialogElement>('dialog')?.showModal();
} else {
  const ramme = (s: string, h: number) =>
    `<figure><iframe src="?s=${s}" title="${s} ${h}" width="375" height="${h}"></iframe><figcaption>${s}, 375×${h}</figcaption></figure>`;
  document.body.innerHTML = `
<style>
  body { overflow: auto; background: #8d949f; padding: 16px; }
  div { display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start; margin-bottom: 24px; }
  iframe { border: 0; display: block; }
  figcaption { font-size: 13px; font-weight: 700; padding-top: 4px; }
  h1 { font-size: 20px; margin-bottom: 12px; }
</style>
<h1>Stilark</h1>
<div><figure><iframe src="?s=komponenter" title="komponenter" width="766" height="900"></iframe><figcaption>komponenter</figcaption></figure></div>
<div><figure><iframe src="?s=delebilder" title="delebilder" width="1144" height="1400"></iframe><figcaption>delebilder, 1080×1350</figcaption></figure></div>
<div>${Object.keys(TILFELLER).map((s) => ramme(s, 667)).join('')}</div>
<div>${Object.keys(TILFELLER).map((s) => ramme(s, 330)).join('')}</div>`;
}
