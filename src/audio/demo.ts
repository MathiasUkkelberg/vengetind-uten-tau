// Dev page for listening and measuring: /vengetind-uten-tau/src/audio/demo.html. Not part of the build.
import { SEKSJONER, type Hendelse, type Tilstand } from '../contracts';
import { lagBakgrunn } from './bakgrunn';
import { lagGraf } from './graf';
import { lagLyd } from './index';
import * as l from './lyder';

const lyd = lagLyd();
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const felt = (id: string) => el<HTMLInputElement>(id);

function tilstand(o: Partial<Tilstand> = {}): Tilstand {
  const seksjon = Number(felt('seksjon').value);
  const vatt = felt('vatt').checked;
  return {
    fase: 'svarer', seksjon, moh: SEKSJONER[seksjon]!.tilMoh, pumpe: Number(felt('pumpe').value),
    minutter: vatt ? 240 : 0, uvaerMin: 230, vatt, logg: [], ...o,
  } as Tilstand;
}

const knapp = (navn: string, h: object) => {
  const k = document.createElement('button');
  k.textContent = navn;
  k.addEventListener('click', () => {
    lyd.laasOpp();
    lyd.hendelse(h as Hendelse, tilstand());
  });
  el('lyder').append(k);
};

knapp('Start', { type: 'turStartet' });
knapp('Velg grep', { type: 'grepValgt' });
for (let f = 1; f <= 5; f++) knapp(`Riktig ${f}`, { type: 'riktig', friksjon: f });
knapp('Glipp', { type: 'glipp', kostnad: 10 });
knapp('Gratis glipp', { type: 'glipp', kostnad: 0 });
knapp('Brukt', { type: 'brukt' });
knapp('Bytt grep', { type: 'byttet' });
for (const u of ['kalk', 'proteinshake', 'formelsamling', 'skifeller', 'termos']) knapp(u, { type: 'utstyrBrukt', utstyr: u });
knapp('Protest (stopper fall)', { type: 'protestGodtatt', reddet: true });
knapp('Seksjonsbonus', { type: 'seksjonBonus' });
knapp('Uvær nærmer seg', { type: 'uvaerNaermerSeg' });
knapp('Uværet treffer', { type: 'uvaerTraff' });
knapp('Hylle', { type: 'hylleNadd' });
knapp('Hvil', { type: 'hvilte', termos: false });
knapp('Videre', { type: 'videre' });
knapp('Toppen', { type: 'ferdig', resultat: { utfall: 'topp' } });
knapp('Snudde', { type: 'ferdig', resultat: { utfall: 'snudde' } });
knapp('Fall og fump', { type: 'ferdig', resultat: { utfall: 'falt' } });

const geit = document.createElement('button');
geit.textContent = 'Gunnvor';
geit.addEventListener('click', () => {
  lyd.laasOpp();
  lyd.hendelse({ type: 'glipp', kostnad: 0 } as Hendelse, tilstand({ logg: [{ glipp: 3 }] as Tilstand['logg'] }));
});
el('lyder').append(geit);

document.addEventListener('pointerdown', () => lyd.laasOpp());
felt('dempet').addEventListener('change', () => lyd.settDempet(felt('dempet').checked));
for (const hva of ['effekter', 'musikk'] as const) {
  felt(hva).addEventListener('input', () => lyd.settVolum(hva, Number(felt(hva).value) / 10));
}

let forrige = 0;
const ramme = (ms: number) => {
  lyd.ramme!((ms - forrige) / 1000, tilstand());
  forrige = ms;
  requestAnimationFrame(ramme);
};
requestAnimationFrame(ramme);

/** Renders wind, storm, rain, full pump, every music layer and every effect at full volume. Returns peak in dBFS. */
async function maal(): Promise<{ topp: number; bidrag: number }> {
  const sekunder = 24;
  const Offline = window.OfflineAudioContext;
  const ctx = new Offline(1, sekunder * 44100, 44100);
  const g = lagGraf(ctx);
  const t = { fase: 'svarer', seksjon: 5, moh: 1852, pumpe: 100, minutter: 240, uvaerMin: 230, vatt: true, logg: [] };
  const bakgrunn = lagBakgrunn(g);
  bakgrunn.oppdater(t as unknown as Tilstand, 0, sekunder);
  // All at once, three times over, each time on top of the background.
  for (const start of [1, 8, 16]) {
    l.riktig(g, start, 5);
    l.glipp(g, start);
    l.kalk(g, start, 0.45);
    l.torden(g, start);
    l.topp(g, start);
    l.fall(g, start - 0.5, 0.5, g.effekter);
    l.geit(g, start);
    l.hylle(g, start);
    l.proteinshake(g, start);
    l.termos(g, start);
    l.bonus(g, start);
  }
  const data = (await ctx.startRendering()).getChannelData(0);
  let topp = 0;
  let sum = 0;
  for (const x of data) {
    topp = Math.max(topp, Math.abs(x));
    sum += x * x;
  }
  return { topp: 20 * Math.log10(topp), bidrag: 10 * Math.log10(sum / data.length) };
}

el('maal').addEventListener('click', async () => {
  const r = await maal();
  el('topp').textContent = `topp ${r.topp.toFixed(2)} dBFS, snitt ${r.bidrag.toFixed(1)} dBFS`;
});
el('status').textContent = 'Lyden starter ved første trykk.';
(window as unknown as { maal: typeof maal }).maal = maal;
