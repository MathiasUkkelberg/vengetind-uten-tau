import { describe, expect, it } from 'vitest';
import { PRESTASJONER, type Fremgang, type Resultat, type TakLogg } from '../contracts';
import { gradIndeks, lesFremgang, oppdaterFremgang } from './fremgang';

const tom = lesFremgang(null);

const tak = (seksjon: number, endring: Partial<TakLogg> = {}): TakLogg => ({
  sporsmalId: 'x', seksjon, grep: 'jugg', kategori: 'natur', svar: 'a', friksjon: 3, glipp: 0, avvist: [], byttet: false,
  ...endring,
});

const resultat = (endring: Partial<Resultat> = {}): Resultat => ({
  utfall: 'snudde', moh: 883, stil: 200, seksjon: 1, tak: 1, glipp: 0, seed: 1, dato: '2026-12-27', modus: 'fritur',
  figur: 'pal', roligTempo: false, vatt: false, logg: [], protester: [], ...endring,
});

const topp = (endring: Partial<Resultat> = {}) => resultat({ utfall: 'topp', moh: 1852, seksjon: 5, ...endring });
const nye = (r: Resultat, f: Fremgang = tom) => oppdaterFremgang(f, r).nye;

describe('counting', () => {
  it('counts endings, keeps the best of each and never mutates', () => {
    let f = oppdaterFremgang(tom, resultat({ moh: 1223, stil: 300 })).fremgang;
    const frosset = JSON.stringify(f);
    f = oppdaterFremgang(Object.freeze(f), resultat({ utfall: 'falt', moh: 526, stil: 900 })).fremgang;
    expect(JSON.parse(frosset).turer).toBe(1);
    f = oppdaterFremgang(f, topp({ stil: 100 })).fremgang;
    expect(f).toMatchObject({ turer: 3, topper: 1, fall: 1, snudd: 1, snuddPaaRad: 0, besteMoh: 1852, besteStil: 900, rekke: 0 });
    expect(f.sisteDagens).toBeUndefined();
  });

  it('announces a record for higher up, or as high with more stil, but not on the first trip', () => {
    const forste = oppdaterFremgang(tom, resultat());
    expect(forste.rekord).toBe(false);
    const rekord = (r: Partial<Resultat>) => oppdaterFremgang(forste.fremgang, resultat(r)).rekord;
    expect([rekord({ moh: 1223, stil: 1 }), rekord({ stil: 201 }), rekord({}), rekord({ moh: 622, stil: 999 })])
      .toEqual([true, true, false, false]);
  });

  it('counts a daily trip once per date', () => {
    const forste = oppdaterFremgang(tom, resultat({ modus: 'dagens', turNr: 3 })).fremgang;
    expect(forste.sisteDagens).toEqual({ dato: '2026-12-27', turNr: 3, utfall: 'snudde', moh: 883, stil: 200 });
    for (const dato of ['2026-12-27', '2026-12-26']) {
      const igjen = oppdaterFremgang(forste, topp({ modus: 'dagens', dato }));
      expect(igjen).toEqual({ fremgang: forste, nye: [], rekord: false });
    }
  });

  it('keeps the streak over one missed day, not two', () => {
    const etter = (...datoer: string[]) =>
      datoer.reduce((f, dato) => oppdaterFremgang(f, resultat({ modus: 'dagens', dato })).fremgang, tom).rekke;
    expect(etter('2026-12-27')).toBe(1);
    expect(etter('2026-12-30', '2026-12-31', '2027-01-01')).toBe(3);
    expect(etter('2026-12-27', '2026-12-29')).toBe(2);
    expect(etter('2026-12-27', '2026-12-30')).toBe(1);
    // Over the night the clocks change.
    expect(etter('2027-03-27', '2027-03-28', '2027-03-29')).toBe(3);
  });
});

describe('achievements', () => {
  it('voksen: turned back three times in a row, any mode', () => {
    let f = tom;
    const snu = (endring: Partial<Resultat> = {}) => {
      const svar = oppdaterFremgang(f, resultat(endring));
      f = svar.fremgang;
      return svar.nye;
    };
    snu();
    snu({ modus: 'duell' });
    snu({ utfall: 'falt' });
    expect([snu(), snu(), snu()]).toEqual([[], [], ['voksen']]);
  });

  it('forste-topp, torrskodd, gode-klar and uten-glipp need the summit', () => {
    expect(nye(topp({ glipp: 1 }))).toEqual(['forste-topp', 'torrskodd']);
    expect(nye(topp({ glipp: 0, vatt: true }))).toEqual(['forste-topp', 'gode-klar', 'uten-glipp']);
    expect(nye(topp({ glipp: 1, vatt: undefined }))).toEqual(['forste-topp']);
    expect(nye(resultat())).toEqual([]);
  });

  it('awards each only once, and keeps them in order', () => {
    const f = oppdaterFremgang(tom, topp({ glipp: 1 })).fremgang;
    const igjen = oppdaterFremgang(f, topp({ glipp: 0, vatt: true }));
    expect(igjen.nye).toEqual(['gode-klar', 'uten-glipp']);
    expect(igjen.fremgang.prestasjoner).toEqual(['forste-topp', 'torrskodd', 'gode-klar', 'uten-glipp']);
  });

  it('mikro-linja: a finished section with only Mikro on the correct holds, never Anmarsjen', () => {
    const mikro = tak(1, { grep: 'mikro' });
    const har = (r: Partial<Resultat>) => nye(resultat(r)).includes('mikro-linja');
    expect(har({ seksjon: 1, logg: [mikro, tak(1, { svar: undefined, grep: 'jugg' })] })).toBe(true);
    expect(har({ seksjon: 1, logg: [mikro, tak(1)] })).toBe(false);
    expect(har({ seksjon: 1, logg: [tak(0, { grep: 'mikro' })] })).toBe(false);
    expect(har({ seksjon: 1, utfall: 'falt', logg: [mikro] })).toBe(false);
    expect(har({ seksjon: 2, utfall: 'falt', logg: [mikro] })).toBe(true);
    expect(har({ seksjon: 1, logg: [tak(1, { grep: 'mikro', svar: undefined })] })).toBe(false);
  });

  it('urfjell: five answers with friksjon 5 in one run', () => {
    const fem = Array.from({ length: 5 }, () => tak(1, { friksjon: 5 }));
    expect(nye(resultat({ logg: fem }))).toContain('urfjell');
    expect(nye(resultat({ logg: fem.slice(1) }))).not.toContain('urfjell');
  });

  it('snoengel: three falls in all', () => {
    let f = tom;
    const fall = () => {
      const svar = oppdaterFremgang(f, resultat({ utfall: 'falt', moh: 526 }));
      f = svar.fremgang;
      return svar.nye;
    };
    expect([fall(), fall(), fall()]).toEqual([[], [], ['snoengel']]);
  });

  it('sjobein: Marinpartiet finished without a slip', () => {
    const har = (r: Partial<Resultat>) => nye(resultat({ logg: [tak(2)], ...r })).includes('sjobein');
    expect(har({ seksjon: 2 })).toBe(true);
    expect(har({ seksjon: 3, utfall: 'falt' })).toBe(true);
    expect(har({ seksjon: 2, utfall: 'falt' })).toBe(false);
    expect(har({ seksjon: 1 })).toBe(false);
    expect(har({ seksjon: 2, logg: [tak(2), tak(2, { glipp: 1, svar: undefined, byttet: true })] })).toBe(false);
  });

  it('inventar: seven daily trips in a row, with a rest day allowed', () => {
    let f = tom;
    const dager = ['01', '02', '03', '05', '06', '07', '08'].map((d) => {
      const svar = oppdaterFremgang(f, resultat({ modus: 'dagens', dato: `2027-01-${d}`, utfall: 'falt', moh: 526 }));
      f = svar.fremgang;
      return svar.nye.includes('inventar');
    });
    expect(dager).toEqual([false, false, false, false, false, false, true]);
  });

  it('uses the ids of the contract', () => {
    const alt = { ...tom, prestasjoner: [...PRESTASJONER] };
    expect(lesFremgang(alt).prestasjoner).toEqual([...PRESTASJONER]);
  });
});

describe('grade', () => {
  it.each([
    [0, 0, 0], [622, 0, 0], [883, 0, 1], [1223, 0, 1], [1488, 0, 2], [1662, 0, 2], [1852, 1, 3], [1852, 4, 3],
    [1852, 5, 4], [1852, 14, 4], [1852, 15, 5],
  ])('best %i moh and %i summits is grade %i', (besteMoh, topper, grad) => {
    expect(gradIndeks({ ...tom, besteMoh, topper })).toBe(grad);
  });
});

describe('reading stored progress', () => {
  const full = oppdaterFremgang(tom, topp({ modus: 'dagens', turNr: 1 })).fremgang;

  it('reads back what it wrote', () => {
    expect(lesFremgang(JSON.parse(JSON.stringify(full)))).toStrictEqual(full);
  });

  it('gives a fresh empty record for anything malformed', () => {
    const odelagte: unknown[] = [
      undefined, null, 7, 'x', [], {}, { ...full, turer: -1 }, { ...full, topper: '1' }, { ...full, rekke: 1.5 },
      { ...full, besteMoh: NaN }, { ...full, prestasjoner: 'voksen' }, { ...full, prestasjoner: ['juks'] },
      { ...full, sisteDagens: null }, { ...full, sisteDagens: { ...full.sisteDagens, dato: 'i går' } },
      { ...full, sisteDagens: { ...full.sisteDagens, utfall: 'fløy' } },
    ];
    for (const raa of odelagte) expect(lesFremgang(raa)).toStrictEqual(tom);
    lesFremgang(null).prestasjoner.push('voksen');
    expect(lesFremgang(null).prestasjoner).toEqual([]);
  });
});
