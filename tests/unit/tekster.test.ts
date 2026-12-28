// lyd-tekst's file against the contract (phase-1.md, WP9).
import { describe, expect, it } from 'vitest';
import { PRESTASJONER, REPLIKK_NOKLER, TEKST_NOKLER, TEKST_NOKLER_2, type Tekster } from '../../src/contracts';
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

  it.runIf(thresholds.phase >= 2)('has every Phase 2 key and text block, and 120 lines', () => {
    expect(TEKST_NOKLER_2.filter((k) => !tekster.ui[k]?.trim())).toEqual([]);
    for (const [blokk, ider] of [
      [tekster.utstyr, ['kalk', 'proteinshake', 'formelsamling', 'skifeller', 'termos']],
      [tekster.figurer, ['pal', 'bendik', 'sunniva', 'turid']],
    ] as const) {
      const r = blokk as Record<string, { navn: string; beskrivelse: string } | undefined>;
      expect(ider.filter((id) => !r[id]?.navn.trim() || !r[id]?.beskrivelse.trim())).toEqual([]);
    }
    expect(tekster.grader.filter((g) => g.trim())).toHaveLength(6);
    expect(tekster.prestasjoner.map((p) => p.id).sort()).toEqual([...PRESTASJONER].sort());
    expect(tekster.prestasjoner.filter((p) => !p.navn.trim() || !p.beskrivelse.trim())).toEqual([]);
    expect(tekster.om.filter((avsnitt) => avsnitt.trim()).length).toBeGreaterThan(0);
    expect(Object.values(tekster.replikker).flat().length).toBeGreaterThanOrEqual(120);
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
