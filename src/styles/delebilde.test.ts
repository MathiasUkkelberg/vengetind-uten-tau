import { describe, expect, it } from 'vitest';
import { SEKSJONER, type Resultat, type TakLogg } from '../contracts';
import { hoyestePunkt, landingsIndeks } from './delebilde';

const tak = (seksjon: number, grep: TakLogg['grep'], svar?: string): TakLogg => ({
  sporsmalId: 'fjell-001', seksjon, grep, kategori: 'fjell', svar, glipp: 0, avvist: [], byttet: false,
});
const run = (utfall: Resultat['utfall'], seksjon: number, moh: number, logg: TakLogg[] = []): Resultat => ({
  utfall, seksjon, moh, logg, stil: 0, tak: 0, glipp: 0, seed: 1, dato: '2026-12-27', modus: 'fritur',
  figur: 'pal', roligTempo: false, protester: [],
});

describe('share image: the point reached', () => {
  it('is the summit after a topped run', () => {
    expect(hoyestePunkt(run('topp', 5, 1852))).toEqual({ indeks: 300, moh: 1852 });
  });

  it('is the ledge after turning back', () => {
    expect(hoyestePunkt(run('snudde', 3, 1488))).toEqual({ indeks: SEKSJONER[3]!.tilI, moh: 1488 });
  });

  it('is where the climber hung when falling, not where they landed', () => {
    const r = run('falt', 4, 883, [tak(3, 'mikro', 'x'), tak(4, 'list', 'x'), tak(4, 'mikro')]);
    const h = hoyestePunkt(r);
    expect(h.moh).toBeGreaterThan(SEKSJONER[4]!.fraMoh);
    expect(h.moh).toBeLessThan(SEKSJONER[4]!.tilMoh);
    expect(h.indeks).toBeGreaterThan(SEKSJONER[4]!.fraI);
    expect(landingsIndeks(r)).toBe(SEKSJONER[2]!.fraI);
  });

  it('starts at the bottom of the section without a correct answer there, and never passes its top', () => {
    expect(hoyestePunkt(run('falt', 2, 526, [tak(2, 'mikro')]))).toEqual({ indeks: SEKSJONER[2]!.fraI, moh: 883 });
    const mange = Array.from({ length: 40 }, () => tak(2, 'mikro', 'x'));
    expect(hoyestePunkt(run('falt', 2, 526, mange)).moh).toBe(SEKSJONER[2]!.tilMoh);
  });
});
