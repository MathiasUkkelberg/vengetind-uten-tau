// The player model on the real engine must agree with ops/specs/phase-2-balanse.c.
import { describe, expect, it } from 'vitest';
import { simuler, simulerSnu, snuAndeler, type Tur } from './bot';

const rader = simuler(2000);
const topp = (profile: string, strategy: string) =>
  rader.find((r) => r.profile === profile && r.strategy === strategy)!.summitRate * 100;

describe('simuler', () => {
  it('reports all strategies for middels and mixed play for the rest', () => {
    expect(rader.map((r) => `${r.profile}/${r.strategy}`)).toEqual([
      'nybegynner/taktisk', 'middels/bareJugg', 'middels/bareList', 'middels/bareMikro', 'middels/taktisk',
      'god/taktisk', 'ekspert/taktisk',
    ]);
    expect(rader.every((r) => r.runs === 2000)).toBe(true);
  });

  // 2 000 runs have about 1 point of noise; check:balance compares 20 000 runs against ±3.
  it.each([
    ['nybegynner', 'taktisk', 2.7],
    ['middels', 'bareJugg', 5.0],
    ['middels', 'bareList', 30.2],
    ['middels', 'bareMikro', 9.4],
    ['middels', 'taktisk', 38.5],
    ['god', 'taktisk', 79.8],
    ['ekspert', 'taktisk', 94.3],
  ])('matches the reference for %s %s', (profile, strategy, referanse) => {
    expect(Math.abs(topp(profile, strategy) - referanse)).toBeLessThan(4);
  });
});

describe('simulerSnu', () => {
  const tur = (moh: number, pumpe: number, vatt = false): Tur => ({ topp: false, moh, besok: [{ seksjon: 4, pumpe, vatt }] });

  it('turns back where a group of visits ends lower on average than the ledge', () => {
    // Fresh and dry: average above 1662. Tired or wet: below.
    const turer = [tur(1852, 0), tur(1662, 0), tur(1223, 30), tur(1852, 30), tur(1223, 30), tur(1223, 0, true)];
    expect(snuAndeler(turer).at(-1)).toEqual({ seksjon: 4, snuBest: 4 / 6, besok: 6 });
  });

  it('lets the lower ledges know what was decided higher up', () => {
    // Turning back at 1662 lifts the mean from 3 below the 1488 ledge to 1 above it.
    const besok = [3, 4].map((seksjon) => ({ seksjon, pumpe: 30, vatt: false }));
    const opp: Tur = { topp: true, moh: 1852, besok };
    const ned: Tur = { topp: false, moh: 1223, besok };
    expect(snuAndeler([opp, ned, ned]).map((r) => [r.seksjon, r.snuBest])).toEqual([[1, 0], [2, 0], [3, 0], [4, 1]]);
  });

  const rader = simulerSnu(5000);
  const snu = (profile: string, seksjon: number) => rader.find((r) => r.profile === profile && r.seksjon === seksjon)!;

  it('makes the upper ledges a real choice for an average player, and the lower ones not', () => {
    expect(rader).toHaveLength(16);
    for (const s of [1, 2]) expect(snu('middels', s).snuBest).toBeLessThanOrEqual(0.05);
    const [a, c] = [snu('middels', 3), snu('middels', 4)] as unknown as { snuBest: number; besok: number }[];
    const samlet = (a!.snuBest * a!.besok + c!.snuBest * c!.besok) / (a!.besok + c!.besok);
    expect(samlet).toBeGreaterThanOrEqual(0.1);
    expect(samlet).toBeLessThanOrEqual(0.75);
  });
});
