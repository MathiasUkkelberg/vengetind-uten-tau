// Random and nonsense actions against the real engine: it must never throw or leave its own rules.
// (Not named after the engine on purpose, so it does not count towards motor's own test minimum.)
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balanse from '../../src/data/balance.json';
import { SEKSJONER, TOPP_MOH, type Handling, type Sporsmal, type Tilstand, type Utstyr } from '../../src/contracts';
import { lagBank } from '../../src/data/bank';
import { lagMotor } from '../../src/engine';
import { matcher, normaliser } from '../../src/matching';
import { MOCK_BANK } from '../../src/mocks';

const mappe = new URL('../../src/data/sporsmal/', import.meta.url);
const filer = readdirSync(mappe)
  .filter((f) => f.endsWith('.json'))
  .flatMap((f) => JSON.parse(readFileSync(new URL(f, mappe), 'utf8')) as Sporsmal[]);
const bank = filer.length >= 30 ? lagBank(filer) : MOCK_BANK;
const motor = lagMotor({ bank, matcher, normaliser, balanse });

let state = 12345;
const rnd = (n: number) => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
};

function handling(t: Tilstand): Handling {
  const q = t.aktivt && bank.hent(t.aktivt.sporsmalId);
  const items: Utstyr[] = ['kalk', 'proteinshake', 'formelsamling', 'skifeller', 'termos'];
  switch (rnd(12)) {
    case 0: return { type: 'VELG_GREP', indeks: rnd(3) as 0 | 1 | 2 };
    case 1: case 2: case 3: return { type: 'SVAR', tekst: q ? q.svar[rnd(q.svar.length)]!.s : 'ingenting' };
    case 4: return { type: 'SVAR', tekst: ['', 'xqzv', 'å'.repeat(3000), '<b>'][rnd(4)]! };
    case 5: return { type: 'BYTT_GREP' };
    case 6: return { type: 'BRUK', utstyr: items[rnd(5)]! };
    case 7: return { type: 'PROTEST' };
    case 8: return { type: 'HVIL' };
    case 9: return { type: rnd(4) ? 'KLATRE_VIDERE' : 'SNU' };
    case 10: return { type: 'TIKK', dt: [0, 0.016, 0.25, 5, 60, 1000][rnd(6)]! };
    default: return { type: 'VELG_GREP', indeks: rnd(3) as 0 | 1 | 2 };
  }
}

describe('engine under random actions', () => {
  it('stays inside its rules for 200 runs', () => {
    const endings = new Set<string>();
    for (let run = 0; run < 200; run++) {
      let t = motor.start({
        modus: 'fritur', seed: run, dato: '2026-12-27', figur: 'pal', sekk: ['kalk', 'termos'], roligTempo: false,
      }).tilstand;
      for (let i = 0; i < 300; i++) {
        const before = JSON.stringify(t);
        const action = handling(t);
        const { tilstand, hendelser } = motor.reduser(t, action);
        expect(JSON.stringify(t), 'the old state was changed').toBe(before);
        if (tilstand === t) expect(hendelser.every((h) => h.type === 'brukt')).toBe(true);
        t = tilstand;
        expect(t.pumpe).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(t.moh), `moh ${t.moh}`).toBe(true);
        expect(t.pumpe).toBeLessThanOrEqual(balanse.maksPump);
        expect(t.moh).toBeGreaterThanOrEqual(SEKSJONER[0]!.fraMoh);
        expect(t.moh).toBeLessThanOrEqual(TOPP_MOH);
        expect(t.steg).toBeLessThanOrEqual(balanse.seksjonSteg[t.seksjon]!);
        if (t.seksjon === 0) expect(t.pumpe).toBeLessThanOrEqual(balanse.anmarsjMaksPump);
        if (t.resultat) endings.add(t.resultat.utfall);
      }
      // A saved and reloaded run is plain JSON and continues exactly like the original.
      const copy = JSON.parse(JSON.stringify(t)) as Tilstand;
      expect(copy).toEqual(t); // a key set to undefined may vanish, nothing else
      const next = handling(t);
      expect(motor.reduser(copy, next).tilstand).toEqual(motor.reduser(t, next).tilstand);
    }
    expect(endings.size, 'the random play should reach more than one ending').toBeGreaterThan(1);
  }, 30_000);
});
