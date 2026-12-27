// Style sheet for review, never published (Vite only builds index.html). Owner: design.
// /src/styles/stilark.html           every state, each in its own 375x667 and 375x330 frame
// /src/styles/stilark.html?s=glipp   one state, full window
// The markup is the skeleton from ops/specs/phase-1.md; the copy here is only sample text.
import './index.css';
import type { Tilstand } from '../contracts';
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
}

const SVARER = { 'data-fase': 'svarer' };
const VELG = { 'data-fase': 'velgGrep' };
const HYLLE = { 'data-fase': 'hylle' };
const FERDIG = { 'data-fase': 'ferdig' };

const TILFELLER: Record<string, Tilfelle> = {
  start: { skjerm: 'start', attr: { 'data-fase': 'start' } },
  velgGrep: {
    skjerm: 'klatring', attr: VELG, pumpe: 0, moh: '526',
    hint: 'Velg et grep. Stort grep er trygt, lite grep går fortere.',
  },
  riktig: {
    skjerm: 'klatring', attr: { ...VELG, 'data-seksjon': '1' }, pumpe: 0.24, moh: '718',
    melding: ['riktig', 'Riktig: kalksten', 4], replikk: 'Trygve: Den hadde jeg ikke kommet på. Ikke si det til noen.',
  },
  nesten: {
    skjerm: 'klatring', attr: { ...VELG, 'data-seksjon': '1' }, pumpe: 0.31, moh: '760',
    melding: ['nesten', 'Nesten riktig skrevet: Åndalsnes', 2], replikk: 'Turid: Nært nok på fjellet.',
  },
  svarer: { skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '1' }, pumpe: 0.38, moh: '804' },
  glipp: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '2' }, pumpe: 0.56, moh: '942', glipp: true, svar: 'flyndrefisk',
    melding: ['glipp', 'Glipp. «flyndrefisk» holdt ikke. +12 pump'], replikk: 'Gunnvor ser en annen vei.',
  },
  brukt: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '2' }, pumpe: 0.5, moh: '942', svar: 'torsk',
    melding: ['brukt', 'Den har du brukt. Finn et annet.'],
  },
  pumpe80: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '3' }, pumpe: 0.83, moh: '1 307', uvaer: 0.45,
    replikk: 'Trygve: Du rister. Det er lov.',
  },
  pumpe95: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '4' }, pumpe: 0.96, moh: '1 560', uvaer: 0.7,
    melding: ['glipp', 'Glipp. +12 pump'], glipp: true,
  },
  uvaer: {
    skjerm: 'klatring', attr: { ...SVARER, 'data-seksjon': '4', 'data-vatt': 'true' }, pumpe: 0.64, moh: '1 602', uvaer: 1,
    klokke: 'Uværet er her', replikk: 'Turid: Nå er det vått. Alt blir ett hakk glattere.',
  },
  hylle: {
    skjerm: 'hylle', attr: { ...HYLLE, 'data-seksjon': '2' }, pumpe: 0.62, moh: '1 223', uvaer: 0.4,
    replikk: 'Trygve: Fin hylle. Verre over.',
  },
  topp: { skjerm: 'resultat', attr: { ...FERDIG, 'data-utfall': 'topp', 'data-seksjon': '5' }, moh: '1 852' },
  snudde: { skjerm: 'resultat', attr: { ...FERDIG, 'data-utfall': 'snudde', 'data-seksjon': '2' }, moh: '1 223' },
  falt: { skjerm: 'resultat', attr: { ...FERDIG, 'data-utfall': 'falt', 'data-seksjon': '3' }, moh: '883' },
  pause: { skjerm: 'klatring', attr: SVARER, pumpe: 0.38, moh: '804', pause: true },
};

const hold = (grep: string, indeks: number, navn: string, steg: string, kategori: string, ekstra = '') => `
  <button class="grep" data-grep="${grep}" data-indeks="${indeks}" data-handling="velg-grep" ${ekstra}>
    <span class="grep-form"></span><span class="grep-navn">${navn}</span><span class="grep-steg">${steg}</span><span class="grep-kategori">${kategori}</span></button>`;

const friksjon = (f?: number) => `<span class="friksjon"${f ? ` data-f="${f}"` : ''}>${f ? `Friksjon ${f}` : ''}</span>`;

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
  const tittel = { topp: 'På toppen av Store Venjetinden', snudde: 'Du snudde i tide', falt: 'Du datt i en snøfonn' };
  return `
<div class="app" ${Object.entries(attr).map(([k, v]) => `${k}="${v}"`).join(' ')}
     style="--pumpe:${t.pumpe ?? 0};--uvaer:${t.uvaer ?? 0.1}">
  <div class="fjell" aria-hidden="true"></div>
  <header class="hud" ${t.skjerm === 'klatring' || t.skjerm === 'hylle' ? '' : 'hidden'}>
    <p class="hud-moh"><span>${t.moh ?? '526'}</span> moh</p>
    <div class="hud-pumpe" role="meter" aria-label="Pump" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><span class="hud-pumpe-fyll"></span></div>
    <p class="hud-uvaer">${t.klokke ?? '09:40 · uvær om 85 min'}</p>
  </header>
  <section class="skjerm" data-skjerm="start" ${vis('start')}>
    <h1 class="tittel">VENGETIND <span>UTEN TAU</span></h1><p class="undertekst">Store Venjetinden, 1852 moh. Dagens tur nr. 1.</p>
    <button class="knapp" data-variant="primar" data-handling="start">Klatre</button>
    <footer class="bunntekst"><p>Spill, ikke førerbok. Ikke klatre uten tau på ordentlig.</p><p>Terrengdata © Kartverket (CC BY 4.0)</p></footer>
  </section>
  <section class="skjerm" data-skjerm="klatring" ${vis('klatring')}>
    <div class="panel">
      <p class="melding" ${type ? `data-type="${type}"` : ''}>${tekst ?? ''}${friksjon(f)}</p>
      <p class="replikk">${t.replikk ?? ''}</p><p class="hint">${t.hint ?? ''}</p>
      <div class="grep-rad">
        ${hold('jugg', 0, 'Jugg', '1 steg', 'Trening')}
        ${hold('list', 1, 'List', '2 steg', 'Marinteknikk')}
        ${hold('mikro', 2, 'Mikro', '3 steg', 'Klatring')}
      </div>
      <p class="sporsmal" id="sporsmal" data-sporsmal-id="marin-001">Nevn en fisk det fiskes kommersielt på utenfor norskekysten</p>
      <form class="svarskjema" onsubmit="return false">
        <input class="svarfelt" aria-labelledby="sporsmal" maxlength="60" enterkeyhint="go" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" value="${t.svar ?? ''}" ${t.glipp ? 'data-type="glipp"' : ''}>
        <button class="knapp" data-variant="primar" data-handling="svar">Svar</button>
        <button class="knapp" data-variant="stille" type="button" data-handling="bytt-grep">Bytt grep</button>
      </form>
    </div>
  </section>
  <section class="skjerm" data-skjerm="hylle" ${vis('hylle')}>
    <div class="hylle"><h2>Hylla under Skulderpressen</h2><p class="replikk">${t.replikk ?? ''}</p>
      <p class="hylle-innsats"><span>Snur du nå: 1 223 moh</span><span>Faller du senere: 883 moh</span><span>09:40 · uvær om 85 min</span><span>Neste: Skulderpressen</span></p><p class="hint">${t.hint ?? ''}</p>
      <div class="hylle-valg">
        <button class="knapp" data-variant="sekundar" data-handling="hvil">Hvil 15 min</button>
        <button class="knapp" data-variant="primar" data-handling="videre">Klatre videre</button>
        <button class="knapp" data-variant="sekundar" data-handling="snu">Snu i tide</button>
      </div></div>
  </section>
  <section class="skjerm" data-skjerm="resultat" ${vis('resultat')}>
    <div class="resultat"><h2>${tittel[(attr['data-utfall'] as keyof typeof tittel) ?? 'topp']}</h2><p class="resultat-moh">${t.moh ?? ''} moh</p><p class="replikk">Trygve: Jeg sa jo at det gikk. Sa jeg ikke det?</p>
      <dl class="resultat-tall"><div><dt>Stil</dt><dd>1340</dd></div><div><dt>Tak</dt><dd>17</dd></div><div><dt>Glipp</dt><dd>3</dd></div></dl>
      <button class="knapp" data-variant="primar" data-handling="igjen">Prøv igjen</button>
      <ol class="resultat-liste">
        ${rad('Nevn en fisk det fiskes kommersielt på utenfor norskekysten', 'torsk', 1, 'brosme, lysing')}
        ${rad('Nevn en knute du bruker i en båt', 'flaggstikk', 4, 'trompetstikk, apenevestikk')}
        ${rad('Nevn et fjell i Romsdalen', 'Kalskråtinden', 5, 'Juratinden, Olaskarstind')}
      </ol></div>
  </section>
  <div class="pause" ${t.pause ? '' : 'hidden'}><p>Pause</p><button class="knapp" data-variant="primar" data-handling="fortsett">Fortsett</button></div>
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
    ...med('[data-handling="start"]', 'bunn'), ...med('.bunntekst', 'bunn'),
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
  </div>
  <div>
    ${[0.2, 0.55, 0.83, 0.97]
      .map(
        (p) =>
          `<figure class="app-pumpe" data-pumpe="${p > 0.95 ? '95' : p > 0.8 ? '80' : p > 0.5 ? '50' : 'rolig'}" style="--pumpe:${p}"><span class="vis-pumpe"><span class="hud-pumpe" aria-hidden="true" aria-valuenow="${Math.round(p * 100)}"><span class="hud-pumpe-fyll"></span></span></span></figure>`,
      )
      .join('')}
    <p>Samiske og norske tegn: Áá Čč Đđ Ŋŋ Šš Ŧŧ Žž Ńń Ææ Øø Åå</p>
  </div>
</main>`;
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
} else if (valg && TILFELLER[valg]) {
  document.body.innerHTML = app(TILFELLER[valg]);
  void document.fonts.ready.then(() => tegnFjell(TILFELLER[valg]!));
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
<div>${Object.keys(TILFELLER).map((s) => ramme(s, 667)).join('')}</div>
<div>${Object.keys(TILFELLER).map((s) => ramme(s, 330)).join('')}</div>`;
}
