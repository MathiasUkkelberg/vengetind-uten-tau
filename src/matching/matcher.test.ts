import { describe, expect, it } from 'vitest';
import type { Sporsmal } from '../contracts';
import marin from '../data/sporsmal/marin.json';
import natur from '../data/sporsmal/natur.json';
import norge from '../data/sporsmal/norge.json';
import { matcher, normaliser } from './index';

const q: Sporsmal = {
  id: 'marin-999',
  kategori: 'marin',
  grep: 'list',
  tekst: 'Testspørsmål',
  svar: [
    { s: 'Kjøl', f: 1, a: ['kjølen', 'keel'] },
    { s: 'Ripe', f: 2 },
    { s: 'Skrog', f: 1, a: ['hull'] },
    { s: 'Spant', f: 2, a: ['spantet', 'frame'] },
    { s: 'Bunnstokk', f: 3 },
    { s: 'Akterspeil', f: 3, a: ['transom'] },
    { s: 'Friksjonsmotstand', f: 2 },
    { s: 'Bulb-baug', f: 2, a: ['bulb'] },
    { s: 'Blåskjell', f: 2 },
    { s: 'Ærfugl', f: 3 },
    { s: 'Østfold', f: 3 },
    { s: 'Å', f: 4 },
    { s: 'Ål', f: 2 },
    { s: 'Kárášjohka', f: 4 },
    { s: 'Kafé', f: 2 },
    { s: 'S355', f: 4 },
    { s: 'Lokomotivmester', f: 4 },
    { s: 'Stavanger', f: 1 },
    { s: 'Stavangar', f: 2 },
  ],
  feil: ['krenging', 'spann', 'skrot', 'akterspill'],
  kilde: 'test',
};

const run = (text: string, used: string[] = [], question = q) => matcher(text, question, new Set(used));
const show = (text: string) => {
  const r = run(text);
  return 'svar' in r ? `${r.type}:${r.svar.s}` : r.type;
};

describe('exact answers and aliases', () => {
  it.each([
    ['Kjøl', 'Kjøl'],
    ['kjøl', 'Kjøl'],
    ['KJØL', 'Kjøl'],
    ['KjØl', 'Kjøl'],
    ['  kjøl  ', 'Kjøl'],
    ['kjøl.', 'Kjøl'],
    ['kjøl!', 'Kjøl'],
    ['«kjøl»', 'Kjøl'],
    ['kjølen', 'Kjøl'],
    ['keel', 'Kjøl'],
    ['Keel?', 'Kjøl'],
    ['ripe', 'Ripe'],
    ['skrog', 'Skrog'],
    ['hull', 'Skrog'],
    ['frame', 'Spant'],
    ['spantet', 'Spant'],
    ['bunnstokk', 'Bunnstokk'],
    ['transom', 'Akterspeil'],
  ])('%j is %s', (text, answer) => expect(show(text)).toBe(`riktig:${answer}`));
});

describe('spaces, hyphens and punctuation do not matter', () => {
  it.each([
    'bulb-baug', 'bulb baug', 'bulbbaug', 'Bulb  Baug', 'bulb–baug', 'bulb_baug', 'bulb.baug', "bulb'baug",
    'bulb\tbaug', 'bulb\nbaug', 'b u l b b a u g', 'bulb/baug',
  ])('%j', (text) => expect(show(text)).toBe('riktig:Bulb-baug'));

  it.each([
    ['friksjons motstand', 'Friksjonsmotstand'],
    ['friksjons-motstand', 'Friksjonsmotstand'],
    ['akter speil', 'Akterspeil'],
    ['bunn stokk', 'Bunnstokk'],
  ])('%j is %s', (text, answer) => expect(show(text)).toBe(`riktig:${answer}`));
});

describe('æøå typed on any keyboard', () => {
  it.each([
    ['kjol', 'Kjøl'],
    ['kjoel', 'Kjøl'],
    ['KJOEL', 'Kjøl'],
    ['blåskjell', 'Blåskjell'],
    ['blaskjell', 'Blåskjell'],
    ['blaaskjell', 'Blåskjell'],
    ['BLAASKJELL', 'Blåskjell'],
    ['ærfugl', 'Ærfugl'],
    ['arfugl', 'Ærfugl'],
    ['aerfugl', 'Ærfugl'],
    ['østfold', 'Østfold'],
    ['ostfold', 'Østfold'],
    ['oestfold', 'Østfold'],
    ['östfold', 'Østfold'],
    ['äerfugl', 'Ærfugl'],
    ['å', 'Å'],
    ['a', 'Å'],
    ['aa', 'Å'],
    ['ål', 'Ål'],
    ['al', 'Ål'],
    ['aal', 'Ål'],
    ['aaal', 'Ål'],
    ['karasjohka', 'Kárášjohka'],
    ['Kárášjohka', 'Kárášjohka'],
    ['kafe', 'Kafé'],
    ['kafè', 'Kafé'],
  ])('%j is %s', (text, answer) => expect(show(text)).toBe(`riktig:${answer}`));

  it('accepts decomposed (NFD) input', () => {
    for (const s of ['Blåskjell', 'Østfold', 'Kafé', 'Kárášjohka']) expect(show(s.normalize('NFD'))).toBe(`riktig:${s}`);
  });
});

describe('lead words', () => {
  it.each([
    ['en kjøl', 'Kjøl'],
    ['ei ripe', 'Ripe'],
    ['et skrog', 'Skrog'],
    ['eit spant', 'Spant'],
    ['ein kjøl', 'Kjøl'],
    ['den kjølen', 'Kjøl'],
    ['det skrog', 'Skrog'],
    ['å ripe', 'Ripe'],
    ['a ripe', 'Ripe'],
    ['the keel', 'Kjøl'],
    ['En  Kjøl', 'Kjøl'],
    ['det en kjøl', 'Kjøl'],
    ['en bulb baug', 'Bulb-baug'],
  ])('%j is %s', (text, answer) => expect(show(text)).toBe(`riktig:${answer}`));

  it('never strips the answer away', () => {
    expect(show('en')).toBe('feil');
    expect(show('det')).toBe('feil');
  });

  it('does not strip a word glued to the answer', () => expect(show('enripe')).not.toBe('riktig:Ripe'));
});

describe('typos', () => {
  it.each([
    // 5–8 letters: one edit
    ['skrg', 'Skrog'],
    ['skrogg', 'Skrog'],
    ['skorg', 'Skrog'],
    ['srkog', 'Skrog'],
    ['spnat', 'Spant'],
    ['spantt', 'Spant'],
    // 9 letters or more: two edits
    ['bunnstok', 'Bunnstokk'],
    ['bunstokk', 'Bunnstokk'],
    ['bunstok', 'Bunnstokk'],
    ['akterpseil', 'Akterspeil'],
    ['aktersperl', 'Akterspeil'],
    ['friksjonmotstand', 'Friksjonsmotstand'],
    ['friksjonsmotsand', 'Friksjonsmotstand'],
    ['frikjsonsmotstnad', 'Friksjonsmotstand'],
    ['lokomotivmestre', 'Lokomotivmester'],
    ['lokmotivmestr', 'Lokomotivmester'],
    ['en bunnstok', 'Bunnstokk'],
    ['blåskjel', 'Blåskjell'],
    ['blaskel', 'Blåskjell'],
  ])('%j is nesten %s', (text, answer) => expect(show(text)).toBe(`nesten:${answer}`));

  it.each([
    // 4 letters or fewer: none
    'kjøll', 'kjø', 'kjl', 'rpie', 'ripa', 'rip', 'kafee', 'all', 'ol',
    // too far off
    'skr', 'skroggg', 'sprog1', 'bunns', 'frksjnmotstnd', 'lokomotiv', 'akter',
  ])('%j is feil', (text) => expect(show(text)).toBe('feil'));

  it('never treats a different number as a typo', () => {
    expect(show('S235')).toBe('feil');
    expect(show('S356')).toBe('feil');
    expect(show('s 355')).toBe('riktig:S355');
  });

  it('refuses to guess between two equally close answers', () => expect(show('stavangur')).toBe('feil'));

  it('still takes either one when spelled exactly', () => {
    expect(show('stavanger')).toBe('riktig:Stavanger');
    expect(show('stavangar')).toBe('riktig:Stavangar');
  });

  it('two aliases of one answer are not a tie', () => {
    const two = { ...q, svar: [{ s: 'Gjøktyte', f: 3 as const, a: ['gjøktyta'] }] };
    expect(run('gjøktytt', [], two)).toMatchObject({ type: 'nesten' });
  });
});

describe('filler words', () => {
  const towns: Sporsmal = {
    ...q,
    svar: [
      { s: 'Ås', f: 1 },
      { s: 'Os', f: 2 },
      { s: 'Træna', f: 3 },
      { s: 'Sola', f: 2 },
      { s: 'Troll', f: 1 },
      { s: 'Tromsø lufthavn', f: 2, a: ['Tromsø'] },
    ],
    feil: ['Fræna'],
  };
  const answer = (text: string) => {
    const r = run(text, [], towns);
    return 'svar' in r ? `${r.type}:${r.svar.s}` : r.type;
  };

  it.each([
    ['Ås kommune', 'Ås'],
    ['aas kommune', 'Ås'],
    ['en ås kommune', 'Ås'],
    ['Sola lufthavn', 'Sola'],
    ['Sola flyplass', 'Sola'],
    ['lufthavnen Sola', 'Sola'],
    ['Solaflyplass', 'Sola'],
    ['Trollfeltet', 'Troll'],
    ['Troll-feltet', 'Troll'],
    ['Troll felt', 'Troll'],
    ['tromsø', 'Tromsø lufthavn'],
    ['Tromsø lufthavn', 'Tromsø lufthavn'],
    ['Tromsølufthavn', 'Tromsø lufthavn'],
  ])('%j is %s', (text, name) => expect(answer(text)).toBe(`riktig:${name}`));

  it('allows typos in the name by its own length', () => {
    expect(answer('Trol-feltet')).toBe('nesten:Troll');
    expect(answer('Træns kommune')).toBe('nesten:Træna');
  });

  it.each(['Voss kommune', 'Moss kommune', 'Fræna kommune', 'Voss flyplass', 'kommune', 'flyplass', 'lufthavn'])(
    '%j is feil',
    (text) => expect(answer(text)).toBe('feil'),
  );
});

describe('known wrong answers', () => {
  it.each(['krenging', 'spann', 'skrot', 'akterspill', 'Spann', 'en spann', 'KRENGING', 'krengingg'])(
    '%j is feil',
    (text) => expect(show(text)).toBe('feil'),
  );

  it('a wrong answer just as close beats the typo', () => expect(show('spannt')).toBe('feil'));
});

describe('used answers', () => {
  it.each(['Kjøl', 'kjølen', 'keel', 'en kjøl', 'kjoel'])('%j is brukt after Kjøl', (text) =>
    expect(run(text, ['Kjøl']).type).toBe('brukt'),
  );
  it('a typo of a used answer is brukt', () => expect(run('bunnstok', ['Bunnstokk']).type).toBe('brukt'));
  it('other answers still work', () => expect(run('ripe', ['Kjøl']).type).toBe('riktig'));
  it('a wrong answer stays feil', () => expect(run('banan', ['Kjøl']).type).toBe('feil'));
  it('does not change the set', () => {
    const used = new Set(['Kjøl']);
    matcher('ripe', q, used);
    expect([...used]).toEqual(['Kjøl']);
  });
});

describe('never throws', () => {
  it.each([
    ['empty', ''],
    ['spaces', '     '],
    ['punctuation', '!?.,-–—'],
    ['emoji', '🔥🏔️🧗‍♀️'],
    ['html', '<script>alert(1)</script>'],
    ['html with an answer inside', '<b>kjøl</b>'],
    ['5 000 letters', 'x'.repeat(5000)],
    ['5 000 characters with spaces', 'en '.repeat(1700)],
    ['combining marks only', '́́́'],
    ['lone surrogate', '\ud800'],
    ['right to left', 'مرحبا'],
    ['null byte', 'kj\u0000'],
    ['object keys', '__proto__'],
    ['constructor', 'constructor'],
    ['regex characters', '(x+)+$[^]*'],
  ])('%s', (_name, text) => expect(run(text).type).toBe('feil'));

  it('treats emoji around an answer as punctuation', () => expect(show('kjøl 🔥')).toBe('riktig:Kjøl'));

  it('is quick on very long input', () => {
    const start = performance.now();
    for (let i = 0; i < 100; i++) run('friksjonsmotstand'.repeat(300));
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('normaliser', () => {
  it.each([
    ['  Bulb-Baug! ', 'bulbbaug'],
    ['Blåskjell', 'blaskjell'],
    ['blaaskjell', 'blaskjell'],
    ['Østfold', 'ostfold'],
    ['Oestfold', 'ostfold'],
    ['Ærfugl', 'arfugl'],
    ['Sjøen', 'sjon'],
    ['sjoeen', 'sjon'],
    ['Kárášjohka', 'karasjohka'],
    ['🔥', ''],
    ['', ''],
  ])('%j becomes %j', (text, folded) => expect(normaliser(text)).toBe(folded));
});

// ---------- The real question files ----------

const bank = [...marin, ...norge, ...natur] as unknown as Sporsmal[];
const byId = (id: string) => bank.find((x) => x.id === id)!;

/** What a player would plausibly type, per question. Every one of these must be accepted. */
const attempts: Record<string, string> = {
  'marin-001': 'rull, rulling, å rulle, stamp, stamping, pitch, hiv, heave, gir, giring, yaw, svai, sway, jag, surge, slingring, duving',
  'marin-002': 'tanker, oljetanker, containerskip, en ferge, ferje, bulkskip, cruiseskip, isbryter, ubåt, supplyskip, LNG tanker, fiskebåt, tråler, taubåt, ankerhandler, brønnbåt, kontainerskipet, hangarskip, roro, seismikkskip, cruise, bulk, offshorebåt, bilfrakteskip, sjøredningsskøyte, snekke, motorbåt, robåt, kutter, torpedobåt, landgangsfartøy, galei, karavell, VLCC, shuttle tanker',
  'marin-003': 'kjøl, kjølen, baug, hekk, spant, skott, dekk, bulb, bunnstokk, dobbeltbunn, stringer, akterspeil, kollisjonsskott, slingrekjøl, rekke, ballasttank, stevn, forpigg, hudplating, the keel, webframe, dørk',
  'marin-004': 'Ekofisk, Troll, Statfjord, gullfaks, Snøhvit, snohvit, Johan Sverdrup, Sverdrup, Oseberg, Ormen Lange, Åsgard, aasgard, Heidrun, Goliat, Sleipner, Valhall, Draugen, Balder, Kvitebjørn, Trollfeltet, Aasta Hansteen, Frigg, gulfaks, trollfeltet, Gullfaks-feltet',
  'marin-005': 'propell, skrue, seil, vannjet, waterjet, azipod, diesel, motor, batteri, årer, LNG, hydrogen, Voith Schneider, rotorseil, thruster, atomkraft, påhengsmotor, dampmaskin, ammoniakk, vind, padling, hjul, bensinmotor, innenbordsmotor, muskelkraft, totaktsmotor',
  'marin-006': 'DNV, DNV GL, Det Norske Veritas, veritas, Lloyds, Lloyd’s Register, ABS, Bureau Veritas, BV, ClassNK, RINA, CCS, Korean Register, germanischer lloyd, American Bureau of Shipping, nippon, loyds, russian register',
  'marin-007': 'MIG, mig sveising, MAG, TIG, tig-sveising, pinnesveising, pinne, MMA, elektrode, gassveising, autogen, punktsveising, lasersveising, friction stir welding, pulverbue, rørtråd, buesveising, mig/mag, undervannssveising, co2 sveising, buesveis, migsveis',
  'marin-008': 'dregg, stokkanker, plogjern, ploganker, bruce, danforth, drivanker, sugeanker, patentanker, torpedoanker, pæleanker, soppanker, lodd, CQR, varpanker, et sugeanker, delta, plogskjæranker, fluke, suge anker',
  'marin-009': 'jacket, condeep, oljeplattform, oljerigg, borerigg, boreskip, FPSO, jack-up, oppjekkbar rigg, semi, TLP, strekkstagplattform, spar, monopile, flytende vindturbin, vindmølle, rørledning, havmerd, betongplattform, subsea anlegg, semisub, gbs',
  'marin-010': 'friksjonsmotstand, friksjon, bølgemotstand, luftmotstand, vindmotstand, formmotstand, viskøs motstand, tilleggsmotstand, restmotstand, begroing, sprut, vedhengsmotstand, wave resistance, friksjons motstand, bolgemotstand',
  'norge-001': 'Oslo, Bergen, Tromsø, tromso, Ål, aal, Bø, Ås, Herøy, Våler, Kautokeino, Guovdageaidnu, Snåsa, Porsgrunn, Nord-Aurdal, nord aurdal, Evje, Indre Østfold, Vågå, Ullensvang, Kristiansund, Unjárga, Oslo kommune, trondhjem, lillestrom, Ås kommune, Bergen kommune',
  'norge-002': 'Gardermoen, Oslo lufthavn, Værnes, Flesland, Sola, Torp, Langnes, Tromsø, Bodø, Vigra, Kjevik, Evenes, Årø, Alta, Kirkenes, Svalbard, Longyearbyen, Hovden, Banak, OSL, gardemoen, vaernes, oslo lufthavn gardermoen, stavanger lufthavn sola, torp sandefjord, Røros flyplass, Lakselv, Værnes lufthavn, harstad/narvik lufthavn, Ørsta/Volda',
  'norge-003': 'Oslo, Rogaland, Møre og Romsdal, Nordland, Trøndelag, Vestland, Innlandet, Agder, Troms, Finnmark, Østfold, Akershus, Buskerud, Vestfold, Telemark, Vestfold fylke, trondelag, more og romsdal, møre, akerhus, Agder fylke',
  'norge-004': 'Ål, ål, al, aal, Ås, as, Bø, boe, bo, Hå, haa, Os, Ål kommune',
  'natur-001': 'bjørk, bjork, bjerk, bjørka, gran, furu, eik, rogn, osp, selje, or, older, ask, lønn, lind, alm, hassel, hegg, bøk, einer, morell, eple, et grantre, barlind, pil, kristtorn',
  'natur-002': 'flaggspett, grønnspett, gronnspett, svartspett, dvergspett, tretåspett, gråspett, hvitryggspett, vendehals, flaggspetten, stor flaggspett, en svartspett, flaggspet',
};

describe('what a player would try', () => {
  const rows = Object.entries(attempts).flatMap(([id, list]) => list.split(', ').map((t) => [id, t] as const));

  it('covers every question', () => expect(Object.keys(attempts).sort()).toEqual(bank.map((x) => x.id).sort()));

  /** The attempts that are typos. Each must be corrected to the answer meant, not just to something. */
  const corrected: Record<string, string> = {
    'marin-002|kontainerskipet': 'Containerskip',
    'marin-004|gulfaks': 'Gullfaks',
    'marin-006|loyds': "Lloyd's Register",
    'norge-001|trondhjem': 'Trondheim',
    'norge-002|gardemoen': 'Gardermoen',
    'norge-003|akerhus': 'Akershus',
    'natur-002|flaggspet': 'Flaggspett',
  };

  it.each(rows)('%s accepts %j', (id, text) => {
    const r = run(text, [], byId(id));
    const meant = corrected[`${id}|${text}`];
    if (meant) expect(r).toMatchObject({ type: 'nesten', svar: { s: meant } });
    else expect(r.type).toBe('riktig');
  });
});

describe('what must be turned down', () => {
  it.each([
    ['marin-001', 'krenging'],
    ['marin-001', 'trim'],
    ['marin-002', 'båt'],
    ['marin-002', 'plattform'],
    ['marin-003', 'anker'],
    ['marin-003', 'styrbord'],
    ['marin-004', 'Nordsjøen'],
    ['marin-005', 'ror'],
    ['marin-005', 'anker'],
    ['marin-006', 'Sjøfartsdirektoratet'],
    ['marin-006', 'IACS'],
    ['marin-007', 'lodding'],
    ['marin-007', 'sveising'],
    ['marin-008', 'anker'],
    ['marin-008', 'kjetting'],
    ['marin-010', 'oppdrift'],
    ['marin-010', 'motstand'],
    ['norge-001', 'Hordaland'],
    ['norge-001', 'Askim'],
    ['norge-002', 'Fornebu'],
    ['norge-002', 'Arlanda'],
    ['norge-003', 'Hordaland'],
    ['norge-003', 'Sør-Trøndelag'],
    ['norge-004', 'Ski'],
    ['norge-004', 'Lom'],
    ['norge-004', 'Voss kommune'],
    ['norge-004', 'Moss kommune'],
    ['norge-001', 'Fræna kommune'],
    ['norge-001', 'Stokke'],
    ['norge-001', 'Nordland'],
    ['norge-002', 'Voss flyplass'],
    ['norge-002', 'Moss flyplass'],
    ['norge-002', 'Rygge'],
    ['norge-002', 'Larvik'],
    ['marin-002', 'rigg'],
    ['marin-003', 'seil'],
    ['marin-003', 'propell'],
    ['marin-004', 'Brent'],
    ['marin-004', 'rigg'],
    ['norge-001', 'Mo i Rana sentrum'],
    ['natur-001', 'palme'],
    ['natur-002', 'spettmeis'],
    ['natur-002', 'hakkespett'],
  ])('%s turns down %j', (id, text) => expect(run(text, [], byId(id)).type).toBe('feil'));
});

describe.each(bank.map((x) => [x.id, x] as const))('%s', (_id, question) => {
  const forms = question.svar.flatMap((svar) => [svar.s, ...(svar.a ?? [])].map((form) => ({ form, svar })));
  const spellings = (s: string) => [
    s,
    s.toUpperCase(),
    s.normalize('NFD'),
    s.replace(/-/g, ' '),
    s.replace(/[- ]/g, ''),
    s.toLowerCase().replace(/å/g, 'aa').replace(/ø/g, 'oe').replace(/æ/g, 'ae'),
    s.toLowerCase().replace(/å/g, 'a').replace(/ø/g, 'o').replace(/æ/g, 'a'),
  ];

  it('accepts every answer and alias, however it is spelled', () => {
    const rejected = forms.flatMap(({ form, svar }) =>
      spellings(form).filter((text) => {
        const r = matcher(text, question, new Set());
        return !(r.type === 'riktig' && r.svar.s === svar.s);
      }),
    );
    expect(rejected).toEqual([]);
  });

  it('rejects every listed wrong answer', () => {
    const accepted = (question.feil ?? []).filter((text) => matcher(text, question, new Set()).type !== 'feil');
    expect(accepted).toEqual([]);
  });

  it('has no two answers that fold to the same text', () => {
    const owner = new Map<string, string>();
    const clashes = forms.filter(({ form, svar }) => {
      const key = normaliser(form);
      const first = owner.get(key) ?? svar.s;
      owner.set(key, first);
      return first !== svar.s;
    });
    expect(clashes).toEqual([]);
  });
});
