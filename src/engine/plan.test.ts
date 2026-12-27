// Drawing questions, the bank they come from, and the calendar behind the daily trip.
import { describe, expect, it } from 'vitest';
import type { GrepType } from '../contracts';
import { lagBank } from '../data/bank';
import { dagensSeed, osloDato, turNummer } from './dato';
import { erstattApnet, lagPlan, lagPool } from './plan';
import { balanse, lagSpill, lagSporsmal, testBank } from './testhjelp';

const bank = testBank();
const pool = lagPool(bank.sporsmal, '2026-12-27');
/** Question ids of all 24 spots for one pass. */
const runde = (plan: ReturnType<typeof lagPlan>, omkast: number) =>
  balanse.seksjonSteg.flatMap((n, s) =>
    Array.from({ length: n }, (_, i) => plan.hent(s, i, omkast).map((q) => q!.id)),
  );

describe('plan', () => {
  it('does not depend on the order of the files', () => {
    const snudd = lagPool([...bank.sporsmal].reverse(), '2026-12-27');
    expect(runde(lagPlan(snudd, 5, balanse), 0)).toEqual(runde(lagPlan(pool, 5, balanse), 0));
  });

  it('gives the same pass whatever order it is asked for', () => {
    const forst = lagPlan(pool, 9, balanse);
    const sist = lagPlan(pool, 9, balanse);
    const omkast3 = runde(forst, 3);
    runde(sist, 0);
    expect(runde(sist, 3)).toEqual(omkast3);
  });

  it('uses no question twice until a size is used up', () => {
    const alle = runde(lagPlan(pool, 11, balanse), 0).flat();
    expect(alle).toHaveLength(72);
    expect(new Set(alle).size).toBe(72);
  });

  it('fills every spot also when the bank is small', () => {
    const liten = lagPlan(lagPool(testBank(3).sporsmal, '2026-12-27'), 2, balanse);
    expect(runde(liten, 0).flat()).toHaveLength(72);
    expect(runde(liten, 4).flat()).toHaveLength(72);
  });

  it('leans Marinpartiet towards marine questions', () => {
    let marin = 0;
    for (let seed = 0; seed < 50; seed++) {
      const plan = lagPlan(pool, seed, balanse);
      for (let i = 0; i < 5; i++) marin += plan.hent(2, i, 0).filter((q) => q!.kategori === 'marin').length;
    }
    expect(marin / (50 * 15)).toBeGreaterThan(0.6);
  });

  it('draws only questions that are live on the date', () => {
    const q = [
      lagSporsmal('jugg', 1), lagSporsmal('jugg', 2, { fra: '2027-01-02' }), lagSporsmal('jugg', 3, { til: '2026-12-31' }),
    ];
    const ider = (dato: string) => lagPool(q, dato).jugg.map((x) => x.id);
    expect(ider('2026-12-31')).toEqual(['jugg-001', 'jugg-003']);
    expect(ider('2027-01-02')).toEqual(['jugg-001', 'jugg-002']);
  });

  it('keeps old trips unchanged when a question is added from tomorrow', () => {
    const med = lagPool([...bank.sporsmal, lagSporsmal('jugg', 99, { fra: '2026-12-28' })], '2026-12-27');
    expect(runde(lagPlan(med, 3, balanse), 0)).toEqual(runde(lagPlan(pool, 3, balanse), 0));
  });
});

describe('repeats', () => {
  const liste = [0, 1, 2, 3].map((i) => lagSporsmal('jugg', i, { kategori: i % 2 ? 'ski' : 'fjell' }));
  const apnet = (...i: number[]) => new Map(i.map((n, rekke) => [liste[n]!.id, rekke]));

  it('takes the next unopened question, same category first', () => {
    expect(erstattApnet(liste[1]!, liste, apnet())).toBe(liste[1]);
    expect(erstattApnet(liste[1]!, liste, apnet(1))).toBe(liste[3]);
    expect(erstattApnet(liste[1]!, liste, apnet(1, 3))).toBe(liste[2]);
  });

  it('takes the one opened longest ago when all are opened', () => {
    expect(erstattApnet(liste[0]!, liste, apnet(2, 0, 3, 1))).toBe(liste[2]);
    expect(erstattApnet(liste[0]!, liste, apnet(2, 0, 3, 1, 2))).toBe(liste[0]);
  });

  it('shows no question twice in a run while there are unopened ones', () => {
    const { iSeksjon, velg, neste, svar } = lagSpill(testBank(14));
    let t = iSeksjon(1);
    const sett = t.logg.map((l) => l.sporsmalId);
    while (sett.length < 14) {
      t = velg(t);
      sett.push(t.aktivt!.sporsmalId);
      t = neste(t, { type: 'BYTT_GREP' });
      t = { ...t, pumpe: 0 };
    }
    expect(new Set(sett).size).toBe(14);
    // All opened: the one from Anmarsjen comes back, and the answer used there no longer counts.
    const igjen = velg(t);
    expect(igjen.aktivt!.sporsmalId).toBe(sett[0]);
    expect(svar(igjen, 'a3').steg).toBe(0);
    expect(svar(igjen, 'a2').steg).toBe(1);
  });
});

describe('bank', () => {
  const god = lagSporsmal('jugg', 1);

  it('drops everything that is not a usable question, without throwing', () => {
    const soppel = [
      null, 3, 'x', [], {}, { id: 'a' }, { ...god, id: '' }, { ...god, id: 'b', grep: 'fot' },
      { ...god, id: 'c', kategori: 'data' }, { ...god, id: 'd', svar: [] }, { ...god, id: 'e', svar: [{ s: 'x', f: 6 }] },
      { ...god, id: 'f', svar: [{ s: '', f: 1 }] }, { ...god, id: 'g', fra: 'i går' }, { ...god, id: 'h', feil: [1] },
      { ...god, id: 'i', svar: [{ s: 'x', f: 1, a: 'y' }] },
    ];
    expect(lagBank([...soppel, god]).sporsmal).toEqual([god]);
    expect(lagBank([]).sporsmal).toEqual([]);
  });

  it('sorts by id, keeps the first of duplicates and finds by id', () => {
    const to = lagSporsmal('jugg', 2);
    const b = lagBank([to, god, { ...god, tekst: 'kopi' }]);
    expect(b.sporsmal.map((q) => q.id)).toEqual(['jugg-001', 'jugg-002']);
    expect(b.hent('jugg-001')).toBe(god);
    expect(b.hent('finnes-ikke')).toBeUndefined();
  });

  it('versions on ids, fra and til only', () => {
    const v = (...q: unknown[]) => lagBank(q).versjon;
    expect(v(god)).toBe(v({ ...god, tekst: 'ny tekst' }));
    expect(v(god)).not.toBe(v({ ...god, til: '2027-01-01' }));
    expect(v(god)).not.toBe(v(god, lagSporsmal('jugg', 2)));
  });

  it('lets the engine survive a bank that lacks a size', () => {
    const kunJugg = lagBank((['jugg'] as GrepType[]).map((g) => lagSporsmal(g, 1)));
    const { start, velg } = lagSpill(kunJugg);
    const t = start().tilstand;
    expect(t.tilbud.map((x) => x.grep)).toEqual(['jugg']);
    expect(velg(t, 2)).toBe(t);
  });
});

describe('daily trip', () => {
  it('uses the date in Oslo, in winter and summer time', () => {
    expect(osloDato(Date.UTC(2026, 11, 31, 22, 59))).toBe('2026-12-31');
    expect(osloDato(Date.UTC(2026, 11, 31, 23, 0))).toBe('2027-01-01');
    expect(osloDato(Date.UTC(2027, 5, 30, 22, 0))).toBe('2027-07-01');
  });

  it('gives one stable uint32 seed per date', () => {
    const a = dagensSeed('2026-12-27');
    expect(a).toBe(dagensSeed('2026-12-27'));
    expect(a).not.toBe(dagensSeed('2026-12-28'));
    expect(Number.isInteger(a) && a >= 0 && a <= 0xffffffff).toBe(true);
  });

  it('numbers trips from launch day, never below 1', () => {
    expect(turNummer('2026-12-27', '2026-12-27')).toBe(1);
    expect(turNummer('2027-03-29', '2027-03-27')).toBe(3);
    expect(turNummer('2026-01-01', '2026-12-27')).toBe(1);
  });
});
