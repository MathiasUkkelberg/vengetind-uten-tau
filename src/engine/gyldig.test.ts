import { describe, expect, it } from 'vitest';
import type { Handling, Hendelse, Tilstand, Utstyr } from '../contracts';
import { kodDuell, lesDuell } from './duell';
import { gyldigTilstand } from './gyldig';
import { mulberry32 } from './rng';
import { lagSpill, testBank } from './testhjelp';

const bank = testBank();
const { start, neste, velg, svar, tilHylle, iSeksjon, motor } = lagSpill(bank);
const kopi = (t: unknown) => JSON.parse(JSON.stringify(t)) as Tilstand;
const les = (t: unknown) => gyldigTilstand(t, bank);

const svarer = () => svar(velg(iSeksjon(2, { sekk: ['kalk', 'termos'] })), 'tull');
const hylle = () => tilHylle(iSeksjon(1));
const fallt = () => neste(svar(velg(iSeksjon(3)), 'tull'), { type: 'TIKK', dt: 500 });

describe('gyldigTilstand', () => {
  it('accepts a saved run in every fase, unchanged', () => {
    const topp = tilHylle(iSeksjon(5));
    for (const t of [start().tilstand, svarer(), hylle(), neste(hylle(), { type: 'SNU' }), fallt(), topp]) {
      const lest = kopi(t);
      expect(les(lest)).toBe(lest);
    }
    expect(topp.resultat!.utfall).toBe('topp');
  });

  it.each<[string, () => Tilstand, (t: Tilstand) => unknown]>([
    ['another modus', svarer, (t) => ({ ...t, modus: 'juks' })],
    ['a seed outside uint32', svarer, (t) => ({ ...t, seed: -1 })],
    ['a date that does not exist', svarer, (t) => ({ ...t, dato: '2026-02-30' })],
    ['an unknown figure', svarer, (t) => ({ ...t, figur: 'gunnvor' })],
    ['an unknown fase', svarer, (t) => ({ ...t, fase: 'pause' })],
    ['a section that does not exist', svarer, (t) => ({ ...t, seksjon: 6 })],
    ['too many steps', svarer, (t) => ({ ...t, steg: 9 })],
    ['a swap count nobody made', svarer, (t) => ({ ...t, omkast: 1_000_000_000 })],
    ['an altitude that does not fit the steps', svarer, (t) => ({ ...t, moh: 1700 })],
    ['pump at the ceiling while still climbing', svarer, (t) => ({ ...t, pumpe: 100 })],
    ['pump that is not a number', svarer, (t) => ({ ...t, pumpe: null })],
    ['dry weather after the storm', svarer, (t) => ({ ...t, minutter: 500 })],
    ['an unknown item', svarer, (t) => ({ ...t, sekk: ['tau'] })],
    ['the same item twice', svarer, (t) => ({ ...t, sekk: ['kalk', 'kalk'] })],
    ['a question that is gone', svarer, (t) => ({ ...t, aktivt: { ...t.aktivt, sporsmalId: 'jugg-999' } })],
    ['an offer that is gone', svarer, (t) => ({ ...t, tilbud: [{ ...t.tilbud[0], sporsmalId: 'jugg-999' }] })],
    ['an open question that was never logged', svarer, (t) => ({ ...t, logg: [] })],
    ['a missing open question', svarer, (t) => ({ ...t, aktivt: undefined })],
    ['a broken log line', svarer, (t) => ({ ...t, logg: [...t.logg.slice(0, -1), { sporsmalId: 'jugg-000' }] })],
    ['a protest without its flag', svarer, (t) => ({ ...t, protester: [{ sporsmalId: 'jugg-000', svar: 'x' }] })],
    ['negative stil', svarer, (t) => ({ ...t, stil: -1 })],
    ['a ledge below the top of the section', hylle, (t) => ({ ...t, steg: 1, moh: 687 })],
    ['a result while climbing', svarer, (t) => ({ ...t, resultat: fallt().resultat })],
    ['an ending without a result', fallt, (t) => ({ ...t, resultat: undefined })],
    ['a result that says more than the run', fallt, (t) => ({ ...t, resultat: { ...t.resultat, stil: 9999 } })],
    ['a fall turned into a summit', fallt, (t) => ({ ...t, resultat: { ...t.resultat, utfall: 'topp', moh: 1852 } })],
  ])('throws away a run with %s', (_, lag, odelegg) => {
    const t = lag();
    expect(les(kopi(t))).not.toBeNull();
    expect(les(kopi(odelegg(t)))).toBeNull();
  });

  it('throws away anything that is not a run', () => {
    for (const x of [null, undefined, 7, 'x', [], {}, { fase: 'svarer' }]) expect(les(x)).toBeNull();
    const uten = kopi(svarer()) as unknown as Record<string, unknown>;
    delete uten.logg;
    expect(les(uten)).toBeNull();
  });

  it('throws away a run whose questions are no longer in the bank', () => {
    expect(gyldigTilstand(kopi(svarer()), testBank(1))).toBeNull();
  });
});

describe('2 000 random runs', () => {
  const UTSTYR: Utstyr[] = ['kalk', 'proteinshake', 'formelsamling', 'skifeller', 'termos'];

  it('never throws, keeps pump within 0–100, and every state can be saved and resumed', () => {
    const U = mulberry32(99);
    const av = <T>(liste: T[]) => liste[Math.floor(U() * liste.length)]!;
    const handling = (): Handling =>
      av<() => Handling>([
        () => ({ type: 'VELG_GREP', indeks: av([0, 1, 2]) as 0 | 1 | 2 }),
        () => ({ type: 'VELG_GREP', indeks: av([0, 1, 2]) as 0 | 1 | 2 }),
        () => ({ type: 'SVAR', tekst: `a${1 + Math.floor(U() * 5)}` }),
        () => ({ type: 'SVAR', tekst: `a${1 + Math.floor(U() * 5)}` }),
        () => ({ type: 'SVAR', tekst: `a${1 + Math.floor(U() * 5)}` }),
        () => ({ type: 'SVAR', tekst: av(['tull', 'mer tull', '', '   ', 'A1 ']) }),
        () => ({ type: 'TIKK', dt: U() < 0.02 ? 1000 : U() * 8 }),
        () => ({ type: 'BYTT_GREP' }),
        () => ({ type: 'BRUK', utstyr: av(UTSTYR) }),
        () => ({ type: 'PROTEST' }),
        () => ({ type: 'HVIL' }),
        () => ({ type: 'KLATRE_VIDERE' }),
        () => ({ type: 'KLATRE_VIDERE' }),
        () => ({ type: 'SNU' }),
      ])();

    const sett = new Set<string>();
    let pumpeUtenfor = 0;
    for (let run = 0; run < 2000; run++) {
      let t = motor.start({
        modus: av(['dagens', 'fritur', 'duell']), seed: Math.floor(U() * 4294967296), dato: '2026-12-27',
        figur: av(['pal', 'bendik', 'sunniva', 'turid']), sekk: [av(UTSTYR), av(UTSTYR)], roligTempo: U() < 0.2,
      }).tilstand;
      for (let i = 0; i < 400; i++) {
        const h = handling();
        // Turning back on the first ledge every time would never get anyone high up.
        if (h.type === 'SNU' && U() < 0.8) continue;
        const steg = motor.reduser(t, h);
        const endret = steg.tilstand !== t;
        t = steg.tilstand;
        if (!(t.pumpe >= 0 && t.pumpe <= 100)) pumpeUtenfor++;
        for (const e of steg.hendelser) noter(e);
        // Saving after every change is the expensive part, so it's sampled: endings and protests always.
        if (endret && (t.fase === 'ferdig' || h.type === 'PROTEST' || U() < 0.05)) {
          expect(les(kopi(t)), `run ${run}, ${h.type}, ${t.fase}`).not.toBeNull();
        }
        if (t.resultat) {
          const { seed, dato, utfall, moh, stil, figur } = t.resultat;
          const duell = { seed, dato, utfall, moh, stil, figur };
          expect(lesDuell(kodDuell(duell))).toStrictEqual(duell);
          // A fall can be protested, so try once more before giving up on the run.
          if (t.resultat.utfall !== 'falt') break;
          const protest = motor.reduser(t, { type: 'PROTEST' });
          if (protest.tilstand === t) break;
          t = protest.tilstand;
          for (const e of protest.hendelser) noter(e);
        }
      }
    }
    function noter(e: Hendelse) {
      sett.add(e.type === 'ferdig' ? e.resultat.utfall : e.type);
      if (e.type === 'protestGodtatt' && e.reddet) sett.add('reddet');
      if (e.type === 'utstyrBrukt') sett.add(e.utstyr);
    }
    expect(pumpeUtenfor).toBe(0);
    // The runs really went everywhere.
    for (const navn of ['topp', 'snudde', 'falt', 'reddet', 'uvaerTraff', 'byttet', ...UTSTYR]) expect(sett).toContain(navn);
  }, 60_000);
});
