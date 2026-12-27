// lyd-tekst's file against the contract (phase-1.md, WP9).
import { describe, expect, it } from 'vitest';
import { REPLIKK_NOKLER, TEKST_NOKLER, type Tekster } from '../../src/contracts';
import fil from '../../src/data/tekster.json';
import thresholds from '../../scripts/thresholds.json';

const tekster = fil as unknown as Tekster;

describe('tekster.json', () => {
  it('has every key the contract lists', () => {
    expect(TEKST_NOKLER.filter((k) => !tekster.ui[k]?.trim())).toEqual([]);
    expect(REPLIKK_NOKLER.filter((k) => !Array.isArray(tekster.replikker[k]))).toEqual([]);
  });

  it.runIf(thresholds.phase >= 1)('has at least 2 lines per key and 50 in all', () => {
    expect(REPLIKK_NOKLER.filter((k) => (tekster.replikker[k]?.length ?? 0) < 2)).toEqual([]);
    expect(Object.values(tekster.replikker).flat().length).toBeGreaterThanOrEqual(50);
  });

  it.runIf(thresholds.phase >= 1)('has the two required texts word for word', () => {
    expect(tekster.ui['start.advarsel']).toBe('Spill, ikke førerbok. Ikke klatre uten tau på ordentlig.');
    expect(tekster.ui['start.terrengdata']).toBe('Terrengdata © Kartverket (CC BY 4.0)');
  });

  it('has a known speaker and some text in every line', () => {
    const lines = Object.values(tekster.replikker).flat();
    expect(lines.filter((l) => !['trygve', 'turid', 'gunnvor', 'klatrer'].includes(l.hvem) || !l.tekst.trim())).toEqual([]);
  });
});
