import { describe, expect, it } from 'vitest';
import tekster from '../data/tekster.json';
import type { Bank, Lytter, Sporsmal, TakLogg, Tilstand } from '../contracts';
import { friFlate } from './flate';
import { gjennomgang } from './gjennomgang';
import { klokke } from './hylle';
import { lagLagring } from './lagring';
import { lagLyttere } from './lyttere';
import { flett, fyll, lagReplikkvelger, uten } from './tekst';

describe('text templates', () => {
  it('fills placeholders and leaves unknown ones', () => {
    expect(fyll('Hylle på {moh} moh {x}', { moh: 622 })).toBe('Hylle på 622 moh {x}');
  });
  it('makes a label from a sentence with a value', () => {
    expect(uten('Stil {stil}')).toBe('Stil');
    expect(uten('Tak: {tak}')).toBe('Tak');
  });
  it('appends the value when the template has no place for it', () => {
    expect(flett('Du svarte', 'svar', 'torsk')).toBe('Du svarte: torsk');
    expect(flett('{svar} sitter.', 'svar', 'torsk')).toBe('torsk sitter.');
  });
});

describe('spoken lines', () => {
  it('never repeats a line twice in a row for an event, also with other events between', () => {
    const velg = lagReplikkvelger('pal', () => 0);
    const forste = velg('glipp');
    velg('brukt');
    expect(velg('glipp')).not.toBe(forste);
  });
  it('drops lines meant for another climber', () => {
    const andres = new Set(
      Object.values(tekster.replikker).flat().filter((r) => 'figur' in r && r.figur !== 'pal').map((r) => r.tekst),
    );
    let i = 0;
    const velg = lagReplikkvelger('pal', () => (i++ % 20) / 20);
    for (let n = 0; n < 200; n++) expect(andres.has(velg('marin'))).toBe(false);
  });
});

describe('review list', () => {
  const q = {
    id: 'marin-900', tekst: 'Nevn noe', svar: [1, 3, 5, 5, 4].map((f, i) => ({ s: `s${i}`, f })),
  } as unknown as Sporsmal;
  const bank: Bank = { versjon: 't', sporsmal: [q], hent: (id) => (id === q.id ? q : undefined) };
  const tak = (svar?: string): TakLogg => ({
    sporsmalId: q.id, seksjon: 0, grep: 'jugg', kategori: 'marin', svar, friksjon: svar ? 5 : undefined,
    glipp: 0, avvist: [], byttet: false,
  });
  it('shows two unused answers, the stickiest first', () => {
    expect(gjennomgang([tak('s2')], bank)[0]!.andre).toEqual(['s3', 's4']);
  });
  it('leaves out every answer used on that question in the run', () => {
    expect(gjennomgang([tak('s2'), tak('s3')], bank)[0]!.andre).toEqual(['s4', 's1']);
  });
  it('survives a question that is gone', () => {
    expect(gjennomgang([{ ...tak(), sporsmalId: 'x' }], bank)[0]).toMatchObject({ sporsmal: '', andre: [] });
  });
});

describe('uncovered part of the mountain', () => {
  const fjell = { left: 0, top: 0, right: 1000, bottom: 800 };
  it('cuts the HUD from the top and a full-width panel from the bottom', () => {
    const r = friFlate(fjell, [
      { boks: { left: 0, top: 0, right: 1000, bottom: 60 }, side: 'topp' },
      { boks: { left: 0, top: 600, right: 1000, bottom: 800 }, side: 'panel' },
    ]);
    expect(r).toEqual({ x: 0, y: 60, bredde: 1000, hoyde: 540 });
  });
  it('cuts a narrow panel from its side', () => {
    const r = friFlate(fjell, [{ boks: { left: 640, top: 300, right: 980, bottom: 780 }, side: 'panel' }]);
    expect(r).toEqual({ x: 0, y: 0, bredde: 640, hoyde: 800 });
  });
});

describe('storage', () => {
  it('keeps working in memory when the browser refuses', () => {
    const lagring = lagLagring({
      getItem: () => { throw new Error('nei'); },
      setItem: () => { throw new Error('nei'); },
    });
    lagring.skriv({ hintSett: true });
    expect(lagring.les().hintSett).toBe(true);
  });
  it('starts fresh on rubbish', () => {
    expect(lagLagring({ getItem: () => '{oi', setItem: () => {} }).les().hintSett).toBe(false);
  });
});

describe('listeners', () => {
  it('drops one that throws, tells its owner and keeps the others', () => {
    const lyttere = lagLyttere();
    let kall = 0;
    let fortalt = false;
    const daarlig: Lytter = { hendelse() { throw new Error('bang'); } };
    lyttere.legg(daarlig, () => { fortalt = true; });
    lyttere.legg({ hendelse() { kall++; } });
    const warn = console.warn;
    console.warn = () => {};
    lyttere.hendelse({ type: 'uvaerTraff' }, {} as Tilstand);
    lyttere.hendelse({ type: 'uvaerTraff' }, {} as Tilstand);
    console.warn = warn;
    expect([kall, fortalt, lyttere.har(daarlig)]).toEqual([2, true, false]);
  });
});

describe('clock', () => {
  it('starts at 05:00', () => {
    expect([klokke(0), klokke(53), klokke(212)]).toEqual(['05:00', '05:53', '08:32']);
  });
});
