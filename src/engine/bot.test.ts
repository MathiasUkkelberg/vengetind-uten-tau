// The player model on the real engine must agree with inputs/starter/balance_sim_reference.c.
import { describe, expect, it } from 'vitest';
import { simuler } from './bot';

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
    ['nybegynner', 'taktisk', 4.0],
    ['middels', 'bareJugg', 22.7],
    ['middels', 'bareList', 39.5],
    ['middels', 'bareMikro', 9.4],
    ['middels', 'taktisk', 46.3],
    ['god', 'taktisk', 79.3],
    ['ekspert', 'taktisk', 96.2],
  ])('matches the reference for %s %s', (profile, strategy, referanse) => {
    expect(Math.abs(topp(profile, strategy) - referanse)).toBeLessThan(4);
  });
});
