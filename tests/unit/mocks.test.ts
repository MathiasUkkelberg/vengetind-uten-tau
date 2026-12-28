// The development mocks and Phase 0 stubs that ten agents build against.
import { afterEach, describe, expect, it, vi } from 'vitest';
import balanseFil from '../../src/data/balance.json';
import { SEKSJONER, type Hendelse, type Oppsett, type Tilstand } from '../../src/contracts';
import { MOCK_BANK, lagMockMotor, lagMockTerreng, spillAv, type AvspillingsValg } from '../../src/mocks';

const oppsett: Oppsett = { modus: 'fritur', seed: 1, dato: '2026-12-27', figur: 'pal', sekk: [], roligTempo: false };
const motor = lagMockMotor();
const riktig = (t: Tilstand) => MOCK_BANK.hent(t.aktivt!.sporsmalId)!.svar[0]!.s;
const velg = (t: Tilstand) => motor.reduser(t, { type: 'VELG_GREP', indeks: 0 }).tilstand;
const svar = (t: Tilstand, tekst: string) => motor.reduser(t, { type: 'SVAR', tekst }).tilstand;

/** Correct Jugg answers until the next ledge or the end. */
function tilHylle(t: Tilstand): Tilstand {
  while (t.fase === 'velgGrep') t = svar(velg(t), riktig(velg(t)));
  return t;
}

describe('lagMockMotor', () => {
  it('offers one of each size', () =>
    expect(motor.start(oppsett).tilstand.tilbud.map((t) => t.grep)).toEqual(['jugg', 'list', 'mikro']));

  it('reaches the summit', () => {
    let t = tilHylle(motor.start(oppsett).tilstand);
    while (t.fase === 'hylle') t = tilHylle(motor.reduser(t, { type: 'KLATRE_VIDERE' }).tilstand);
    expect(t.resultat).toMatchObject({ utfall: 'topp', moh: 1852 });
    expect(t.stil).toBe(t.resultat!.stil - 500); // the bonus exists in resultat only
  });

  it('turns back with the altitude of the ledge', () => {
    const t = tilHylle(motor.start(oppsett).tilstand);
    expect(motor.reduser(t, { type: 'SNU' }).tilstand.resultat).toMatchObject({ utfall: 'snudde', moh: 622 });
  });

  it('falls after enough different wrong answers, not in Anmarsjen', () => {
    let t = velg(motor.start(oppsett).tilstand);
    for (let i = 0; i < 20; i++) t = svar(t, `feil ${i}`);
    expect(t).toMatchObject({ fase: 'svarer', pumpe: 40 });
    t = tilHylle(motor.start(oppsett).tilstand);
    t = velg(motor.reduser(t, { type: 'KLATRE_VIDERE' }).tilstand);
    const moh = t.moh;
    for (let i = 0; i < 12 && t.fase !== 'ferdig'; i++) t = svar(t, `feil ${i}`);
    expect(t.resultat).toMatchObject({ utfall: 'falt', moh: SEKSJONER[0]!.fraMoh });
    expect(t.moh).toBe(moh);
  });

  it('pumps on TIKK and takes the same wrong text for free', () => {
    let t = velg(motor.start(oppsett).tilstand);
    t = motor.reduser(t, { type: 'TIKK', dt: 5 }).tilstand;
    expect(t.pumpe).toBe(5);
    t = svar(t, 'Tull');
    const igjen = motor.reduser(t, { type: 'SVAR', tekst: ' tull ' });
    expect(igjen.tilstand).toBe(t);
    expect(igjen.hendelser[0]!.type).toBe('brukt');
  });

  const bratt = lagMockMotor({ balanse: { ...balanseFil, seksjonPumpFaktor: [1, 0.8, 0.9, 1, 1.2, 1.6], fallHyller: 2 } });

  it('lands two ledges down after a fall', () => {
    let t = tilHylle(motor.start(oppsett).tilstand);
    for (let i = 0; i < 3; i++) t = tilHylle(bratt.reduser(t, { type: 'KLATRE_VIDERE' }).tilstand);
    t = bratt.reduser(bratt.reduser(t, { type: 'KLATRE_VIDERE' }).tilstand, { type: 'VELG_GREP', indeks: 0 }).tilstand;
    t = bratt.reduser(t, { type: 'TIKK', dt: 1000 }).tilstand;
    expect(t.resultat).toMatchObject({ utfall: 'falt', seksjon: 4, moh: 883 });
  });

  it('pumps faster on the steep sections and slower on the easy one', () => {
    let t = tilHylle(motor.start(oppsett).tilstand);
    t = velg(bratt.reduser(t, { type: 'KLATRE_VIDERE' }).tilstand);
    expect(bratt.reduser(t, { type: 'TIKK', dt: 10 }).tilstand.pumpe).toBeCloseTo(t.pumpe + 8);
  });

  it('lets the storm arrive during a rest', () => {
    const t = { ...tilHylle(motor.start(oppsett).tilstand), minutter: 100, uvaerMin: 105, vatt: false };
    const hvil = motor.reduser(t, { type: 'HVIL' });
    expect(hvil.tilstand).toMatchObject({ minutter: 115, vatt: true });
    expect(hvil.hendelser.map((h) => h.type)).toEqual(['uvaerTraff', 'hvilte']);
  });

  it('ignores actions that are not valid now', () => {
    const t = motor.start(oppsett).tilstand;
    for (const h of [{ type: 'SNU' }, { type: 'HVIL' }, { type: 'TIKK', dt: 1 }] as const) {
      expect(motor.reduser(t, h).tilstand).toBe(t);
    }
  });
});

describe('lagMockTerreng', () => {
  const terreng = lagMockTerreng();

  it('has its route on the surface, from 526 to 1852 moh', () => {
    expect(terreng.punkter).toHaveLength(301);
    for (const i of [0, 71, 181, 300]) {
      const p = terreng.punkter[i]!;
      expect(Math.abs(terreng.hoyde(p.x, p.y) - p.moh)).toBeLessThan(5);
    }
    expect(terreng.punkter[0]!.moh).toBe(526);
    expect(terreng.posisjon(5, 1).moh).toBe(1852);
  });

  it('has the shoulder east of the summit (left, seen from the north)', () =>
    expect(terreng.hoyde(450, 350)).toBeGreaterThan(terreng.hoyde(-450, 350) + 150));

  it('has triangles that face up', () => {
    const { posisjoner: p, indekser } = terreng.nett('lav')[0]!;
    for (let k = 0; k < indekser.length; k += 3) {
      const [a, b, c] = [indekser[k]! * 3, indekser[k + 1]! * 3, indekser[k + 2]! * 3];
      // y component of (b - a) x (c - a)
      const y = (p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!);
      expect(y).toBeGreaterThan(0);
    }
  });
});

describe('spillAv', () => {
  afterEach(() => void vi.useRealTimers());

  it.each(['topp', 'snudde', 'falt'] as const)('plays a run that ends in %s', (slutt: AvspillingsValg['slutt']) => {
    vi.useFakeTimers();
    const sett: Hendelse[] = [];
    const stopp = spillAv([{ hendelse: (h) => void sett.push(h) }], { sekunderPerSteg: 0.1, slutt });
    vi.advanceTimersByTime(60_000);
    stopp();
    expect(sett.find((h) => h.type === 'ferdig')).toMatchObject({ resultat: { utfall: slutt } });
  });
});
