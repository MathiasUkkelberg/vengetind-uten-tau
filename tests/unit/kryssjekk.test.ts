import { describe, expect, it } from 'vitest';
import { eksporter, oppsummer, rapport, vurder } from '../../scripts/lib/kryssjekk.mjs';

type Svar = Record<string, { riktig: string[]; feil?: string[]; ugyldig?: Record<string, string> }>;

const ti = (ord: string) => Array.from({ length: 10 }, (_, i) => `${ord}${i}`);
/** The fake matcher accepts whatever starts with "ja". */
const godtar = (_id: string, tekst: string) => tekst.startsWith('ja');

const runde = (nr: number, svar: Svar, gammel = {}) => ({ nr, svar, vedtak: vurder(svar, gammel, godtar).vedtak });
const en = (ids: string[], ...runder: ReturnType<typeof runde>[]) => oppsummer([{ fil: 'marin', ids, runder }]);

describe('cross-check', () => {
  it('exports id and text only, and marks open questions', () => {
    const q = { id: 'marin-001', tekst: 'Nevn noe', svar: [{ s: 'hemmelig', f: 1 }] };
    const r = eksporter([q], ['marin-001', 'marin-999']);
    expect(r.rader).toEqual([{ id: 'marin-001', tekst: 'Nevn noe', apen: true }]);
    expect(r.ukjent).toEqual(['marin-999']);
    expect(JSON.stringify(r.rader)).not.toContain('hemmelig');
  });

  it('counts accepted over valid and rounds down', () => {
    const r = en(['a'], runde(1, { a: { riktig: [...ti('ja'), 'ja-x', 'nei'], feil: ['ja-feil'] } }));
    expect(r.total).toBe(91.6);
    expect(r.bom).toEqual([{ fil: 'marin', id: 'a', runde: 1, avvist: ['nei'], godtattFeil: ['ja-feil'] }]);
    expect(rapport(r).trimEnd().split('\n').at(-1)).toBe('TOTAL: 91.6 %');
  });

  it('keeps the first verdict, so a fix afterwards does not raise the total', () => {
    const svar: Svar = { a: { riktig: [...ti('ja'), 'nei'] } };
    const forste = runde(1, svar);
    const etter = vurder(svar, forste.vedtak, () => true);
    expect(etter.vedtak).toEqual(forste.vedtak);
    const sent = vurder({ a: { riktig: [...svar.a!.riktig, 'ja-ny'] } }, forste.vedtak, () => true);
    expect(sent.ignorert).toEqual([{ id: 'a', tekst: 'ja-ny' }]);
    expect(sent.vedtak).toEqual(forste.vedtak);
  });

  it('counts each question with its own newest round', () => {
    const svar1: Svar = { a: { riktig: [...ti('ja'), 'nei'] }, b: { riktig: ti('ja') } };
    const r = en(['a', 'b'], runde(1, svar1), runde(2, { a: { riktig: ['ja1', 'ja2', 'ja3', 'ja4', 'nei2'] } }));
    expect([r.godtatt, r.gyldige]).toEqual([14, 15]);
  });

  it('leaves out invalid answers, but only with a reason', () => {
    const svar: Svar = { a: { riktig: ti('ja'), feil: [] } };
    const vedtak = runde(1, { a: { riktig: [...ti('ja'), 'nei'] } });
    const med = oppsummer([
      { fil: 'marin', ids: ['a'], runder: [{ ...vedtak, svar: { a: { ...svar.a!, ugyldig: { nei: 'finnes ikke' } } } }] },
    ]);
    expect([med.total, med.gyldige]).toEqual([100, 10]);
    const uten = oppsummer([{ fil: 'marin', ids: ['a'], runder: [{ ...vedtak, svar: { a: { ...svar.a!, ugyldig: { nei: ' ' } } } }] }]);
    expect(uten.total).toBeNull();
  });

  it('gives no total when a question has no answers or an id is unknown', () => {
    expect(en(['a', 'b'], runde(1, { a: { riktig: ti('ja') } })).errors).toContain('marin: no answers for b');
    expect(en(['a', 'b'], runde(1, { a: { riktig: ti('ja') } })).total).toBeNull();
    expect(en(['a'], runde(1, { a: { riktig: ti('ja') }, z: { riktig: ['ja'] } })).total).toBeNull();
    expect(rapport(en(['b'], runde(1, {})))).not.toMatch(/^TOTAL:/m);
  });

  it('warns about too few answers, more strictly for open questions', () => {
    const r = oppsummer([{ fil: 'marin', ids: ['a'], apne: ['a'], runder: [runde(1, { a: { riktig: ti('ja') } })] }]);
    expect(r.warnings).toEqual(['marin: a has 10 valid answers, asked for 20']);
  });
});
