// The worst bug we can ship is a rejected correct answer: run every listed answer through the real matcher.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Sporsmal } from '../../src/contracts';
import { lagBank } from '../../src/data/bank';
import { matcher } from '../../src/matching';

const mappe = new URL('../../src/data/sporsmal/', import.meta.url);
const alle = readdirSync(mappe)
  .filter((f) => f.endsWith('.json'))
  .flatMap((f) => JSON.parse(readFileSync(new URL(f, mappe), 'utf8')) as Sporsmal[]);
const none: ReadonlySet<string> = new Set();

describe('question bank against the game code', () => {
  it('keeps every question: none is dropped as invalid', () => {
    const bank = lagBank(alle);
    expect(alle.filter((q) => !bank.hent(q.id)).map((q) => q.id)).toEqual([]);
  });

  it('accepts every listed form as the answer it belongs to, also in capitals with spaces around', () => {
    const rejected: string[] = [];
    for (const q of alle) {
      for (const svar of q.svar) {
        for (const form of [svar.s, ...(svar.a ?? [])]) {
          for (const tekst of [form, `  ${form.toUpperCase()} `]) {
            const r = matcher(tekst, q, none);
            if (r.type !== 'riktig' || r.svar.s !== svar.s) rejected.push(`${q.id} "${tekst}" -> ${r.type}`);
          }
        }
      }
    }
    expect(rejected).toEqual([]);
  });

  it('never accepts an answer listed as wrong', () => {
    const accepted = alle.flatMap((q) =>
      (q.feil ?? []).filter((f) => matcher(f, q, none).type !== 'feil').map((f) => `${q.id} "${f}"`),
    );
    expect(accepted).toEqual([]);
  });

  it('says "brukt" for an answer already used', () => {
    const wrong = alle.filter((q) => matcher(q.svar[0]!.s, q, new Set([q.svar[0]!.s])).type !== 'brukt');
    expect(wrong.map((q) => q.id)).toEqual([]);
  });

  it('survives hostile input', () => {
    const q = alle[0] ?? { id: 'x-001', kategori: 'fjell', grep: 'jugg', tekst: 'x', svar: [], kilde: 'x' };
    for (const tekst of ['', ' ', 'a'.repeat(5000), '🧗‍♀️🔥', '<img src=x onerror=alert(1)>', '__proto__', 'constructor']) {
      expect(matcher(tekst, q as Sporsmal, none).type).toBe('feil');
    }
  });
});
