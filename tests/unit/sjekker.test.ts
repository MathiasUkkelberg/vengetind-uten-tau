// The gates themselves: each one must fail when something is broken.
import { describe, expect, it } from 'vitest';
import { judgeBalance, judgeLedges } from '../../scripts/lib/balanse.mjs';
import { checkContent } from '../../scripts/lib/innhold.mjs';
import thresholds from '../../scripts/thresholds.json';

const rules = thresholds.content;
const good = () => ({
  id: 'marin-001',
  kategori: 'marin',
  grep: 'mikro',
  tekst: 'Nevn en av skipets seks bevegelser',
  svar: [
    { s: 'Rull', f: 1, a: ['rulling'] },
    { s: 'Stamp', f: 2 },
    { s: 'Hiv', f: 3 },
    { s: 'Gir', f: 3 },
    { s: 'Svai', f: 4 },
    { s: 'Jag', f: 5 },
  ],
  feil: ['krenging'],
  kilde: 'Standard terminologi',
});
const errorsFor = (change: (q: ReturnType<typeof good>) => void, phase = 0) => {
  const q = good();
  change(q);
  return checkContent({ marin: [q] }, rules, phase).errors;
};

describe('check:content', () => {
  it('accepts a correct question', () => expect(errorsFor(() => {})).toEqual([]));
  it('rejects too few answers', () => expect(errorsFor((q) => q.svar.splice(0, 2))).not.toEqual([]));
  it('rejects a missing source', () => expect(errorsFor((q) => (q.kilde = ''))).not.toEqual([]));
  it('rejects a long question', () => expect(errorsFor((q) => (q.tekst = 'a'.repeat(71)))).not.toEqual([]));
  it('rejects friksjon outside 1-5', () => expect(errorsFor((q) => (q.svar[0]!.f = 6))).not.toEqual([]));
  it('rejects colliding aliases', () => expect(errorsFor((q) => (q.svar[0]!.a = ['stamp']))).not.toEqual([]));
  it('rejects a right answer listed as wrong', () => expect(errorsFor((q) => (q.feil = ['Hiv']))).not.toEqual([]));
  it('rejects a repeated id', () =>
    expect(checkContent({ marin: [good(), good()] }, rules, 0).errors).not.toEqual([]));
  it('demands volume from phase 1', () => expect(errorsFor(() => {}, 1)[0]).toContain('needs 30'));
  it('demands each size from phase 1', () =>
    expect(errorsFor(() => {}, 1).join()).toContain('needs 12 jugg'));
  it('demands marine questions per size from phase 1', () =>
    expect(errorsFor(() => {}, 1).join()).toContain('needs 2 marin mikro'));
  it('demands every file from phase 2', () =>
    expect(errorsFor(() => {}, 2).join()).toContain('fjell.json needs 12'));
});

describe('check:balance gate', () => {
  const row = (strategy: string, summitRate: number) => ({ profile: 'middels', strategy, runs: 20000, summitRate });
  const judge = (rows: ReturnType<typeof row>[]) => judgeBalance(rows, thresholds.balance);

  it('passes when mixed play is best and inside 35-55 %', () =>
    expect(judge([row('jugg', 0.2), row('taktisk', 0.45)])).toEqual([]));
  it('fails when one grip beats mixed play', () =>
    expect(judge([row('jugg', 0.5), row('taktisk', 0.45)])).not.toEqual([]));
  it('fails when the summit rate is too high', () =>
    expect(judge([row('jugg', 0.2), row('taktisk', 0.8)])).not.toEqual([]));
  it('fails on an empty result', () => expect(judge([])).not.toEqual([]));
});

describe('check:balance ledge gate', () => {
  const rows = (at1488: number, at1662: number, below = 0) =>
    [below, below, at1488, at1662].map((snuBest, i) => ({ profile: 'middels', seksjon: i + 1, snuBest, besok: i === 3 ? 100 : 300 }));
  const judge = (r: ReturnType<typeof rows>) => judgeLedges(r, thresholds.balance.ledge);

  it('weighs the two upper ledges by visits', () => {
    expect(judge(rows(0.43, 0.13))).toEqual([]);
    expect(judge(rows(0, 0.9))).toEqual([]); // 22.5 % together, although one ledge alone is outside
    expect(judge(rows(0.9, 0.0))).toEqual([]); // 67.5 %
    expect(judge(rows(0.05, 0.2))).toHaveLength(1); // 8.75 %
    expect(judge(rows(0.9, 0.5))).toHaveLength(1); // 80 %
  });

  it('fails when turning back low down is right too often', () => expect(judge(rows(0.4, 0.2, 0.08))).toHaveLength(2));

  it('fails instead of guessing when visits or a ledge are missing', () => {
    expect(judge(rows(0.4, 0.2).map((r) => ({ ...r, besok: undefined as unknown as number })))).toHaveLength(4);
    expect(judge(rows(0.4, 0.2).slice(1))).toHaveLength(1);
    expect(judgeLedges([], thresholds.balance.ledge)).toHaveLength(4);
  });
});
