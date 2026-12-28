import { describe, expect, it } from 'vitest';
import { SEKSJONER, landingMoh, type Handling, type Hendelse, type Tilstand, type Utstyr } from '../contracts';
import { balanse, lagSpill } from './testhjelp';

const { start, gjor, neste, velg, svar, tak, tilHylle, iSeksjon, motor } = lagSpill();
const typer = (h: Hendelse[]) => h.map((x) => x.type);
/** Different wrong texts until the climber lets go. */
const fallNed = (t: Tilstand) => {
  let n = t.fase === 'velgGrep' ? velg(t) : t;
  for (let i = 0; i < 20 && n.fase === 'svarer'; i++) n = svar(n, `feil ${i}`);
  return n;
};
const medSekk = (seksjon: number, ...sekk: Utstyr[]) => iSeksjon(seksjon, { sekk });
const bruk = (t: Tilstand, utstyr: Utstyr) => gjor(t, { type: 'BRUK', utstyr });
const protest = (t: Tilstand) => gjor(t, { type: 'PROTEST' });

describe('start and offers', () => {
  it('starts at the foot of the mountain with one Jugg, List and Mikro, in that order', () => {
    const { tilstand, hendelser } = start();
    expect(typer(hendelser)).toEqual(['turStartet', 'grepVist']);
    expect(tilstand).toMatchObject({ fase: 'velgGrep', seksjon: 0, steg: 0, moh: 526, pumpe: 0, minutter: 0, stil: 0 });
    expect(tilstand.tilbud.map((x) => [x.indeks, x.grep])).toEqual([[0, 'jugg'], [1, 'list'], [2, 'mikro']]);
  });

  it('takes the storm time from the seed, within the balance limits', () => {
    const tider = Array.from({ length: 300 }, (_, seed) => start({ seed }).tilstand.uvaerMin);
    expect(Math.min(...tider)).toBeGreaterThanOrEqual(balanse.uvaer.tidligstMin);
    expect(Math.max(...tider)).toBeLessThanOrEqual(balanse.uvaer.senestMin);
    expect(tider.every(Number.isInteger)).toBe(true);
    expect(new Set(tider).size).toBeGreaterThan(30);
  });

  it('packs at most two different items', () => {
    const t = start({ sekk: ['kalk', 'kalk', 'termos', 'skifeller'] }).tilstand;
    expect(t.sekk).toEqual(['kalk', 'termos']);
  });
});

describe('determinism and plain JSON', () => {
  const handlinger: Handling[] = [
    { type: 'VELG_GREP', indeks: 0 }, { type: 'TIKK', dt: 4.25 }, { type: 'SVAR', tekst: 'tull' },
    { type: 'BYTT_GREP' }, { type: 'VELG_GREP', indeks: 2 }, { type: 'SVAR', tekst: 'a4' }, { type: 'HVIL' },
    { type: 'KLATRE_VIDERE' }, { type: 'VELG_GREP', indeks: 1 }, { type: 'BRUK', utstyr: 'skifeller' },
    { type: 'VELG_GREP', indeks: 1 }, { type: 'SVAR', tekst: 'tull' }, { type: 'PROTEST' }, { type: 'SVAR', tekst: 'a2' },
  ];
  const spill = (json: boolean) => {
    let steg = start({ sekk: ['skifeller'] });
    const alle = [steg];
    for (const h of handlinger) {
      const t = json ? (JSON.parse(JSON.stringify(steg.tilstand)) as Tilstand) : steg.tilstand;
      steg = gjor(t, h);
      alle.push(steg);
    }
    return alle;
  };

  it('gives identical runs for the same seed and actions', () => {
    expect(spill(false)).toStrictEqual(spill(false));
    expect(spill(false).at(-1)!.tilstand.seksjon).toBe(1);
  });

  it('continues identically after a JSON round trip', () => {
    expect(spill(true)).toStrictEqual(spill(false));
    for (const { tilstand } of spill(false)) expect(JSON.parse(JSON.stringify(tilstand))).toStrictEqual(tilstand);
  });

  it('gives another trip for another seed', () => {
    const tur = (seed: number) => start({ seed }).tilstand.tilbud.map((x) => x.sporsmalId).join();
    expect(new Set([1, 2, 3, 4, 5].map(tur)).size).toBeGreaterThan(3);
  });
});

describe('invalid actions', () => {
  const svarer = velg(start().tilstand);
  const hylle = tilHylle(start().tilstand);
  const ferdig = neste(hylle, { type: 'SNU' });
  const alle: Handling[] = [
    { type: 'VELG_GREP', indeks: 0 }, { type: 'SVAR', tekst: 'a1' }, { type: 'BYTT_GREP' }, { type: 'PROTEST' },
    { type: 'HVIL' }, { type: 'KLATRE_VIDERE' }, { type: 'SNU' }, { type: 'TIKK', dt: 1 },
    { type: 'BRUK', utstyr: 'kalk' },
  ];
  const lovlig: Record<string, string[]> = {
    velgGrep: ['VELG_GREP'],
    svarer: ['SVAR', 'BYTT_GREP', 'TIKK'],
    hylle: ['HVIL', 'KLATRE_VIDERE', 'SNU'],
    ferdig: [],
  };

  it.each([start().tilstand, svarer, hylle, ferdig])('are a no-op in $fase', (t) => {
    for (const h of alle.filter((x) => !lovlig[t.fase]!.includes(x.type))) {
      const steg = motor.reduser(t, h);
      expect(steg.tilstand).toBe(t);
      expect(steg.hendelser).toEqual([]);
    }
  });

  it('ignores empty text, unknown holds and nonsense ticks', () => {
    for (const h of [
      { type: 'SVAR', tekst: '   ' }, { type: 'TIKK', dt: 0 }, { type: 'TIKK', dt: -5 }, { type: 'TIKK', dt: NaN },
    ] as Handling[]) {
      expect(motor.reduser(svarer, h).tilstand).toBe(svarer);
    }
    const t = start().tilstand;
    expect(motor.reduser(t, { type: 'VELG_GREP', indeks: 7 as 0 }).tilstand).toBe(t);
  });
});

describe('correct answers', () => {
  it('moves up, pumps down, charges minutes and scores friksjon × 10 × steps', () => {
    const t = { ...velg(iSeksjon(1), 1), pumpe: 60, minutter: 20, stil: 0 };
    const { tilstand, hendelser } = gjor(t, { type: 'SVAR', tekst: 'A3' });
    expect(tilstand).toMatchObject({ steg: 2, pumpe: 60 - 9 - 3 * 3, minutter: 37, stil: 60, moh: 753 });
    expect(hendelser[0]).toMatchObject({
      type: 'riktig', friksjon: 3, stil: 60, steg: 2, seksjon: 1, fraAndel: 0, tilAndel: 0.5, fraMoh: 622, tilMoh: 753,
    });
    expect(tilstand.logg.at(-1)).toMatchObject({ svar: 'a3', friksjon: 3, grep: 'list', seksjon: 1 });
    expect(typer(hendelser)).toEqual(['riktig', 'grepVist']);
  });

  it('gives a Mikro +1 friksjon, capped at 5, and takes 1 in the storm after the cap', () => {
    const friksjon = (vatt: boolean, indeks: 0 | 2, f: number) => {
      const t = { ...velg(iSeksjon(1), indeks), vatt };
      return svar(t, `a${f}`).logg.at(-1)!.friksjon;
    };
    expect([friksjon(false, 0, 3), friksjon(false, 2, 3), friksjon(false, 2, 5)]).toEqual([3, 4, 5]);
    expect([friksjon(true, 0, 3), friksjon(true, 2, 5), friksjon(true, 0, 1)]).toEqual([2, 4, 1]);
  });

  it('stops at the ledge when steps go past it, and counts stil for the whole hold', () => {
    let t = tak(iSeksjon(1), 2);
    expect(t.steg).toBe(3);
    t = velg({ ...t, stil: 0 }, 2);
    const { tilstand, hendelser } = gjor(t, { type: 'SVAR', tekst: 'a1' });
    expect(tilstand).toMatchObject({ fase: 'hylle', steg: 4, moh: 883 });
    expect(hendelser[0]).toMatchObject({ steg: 1, stil: 2 * 10 * 3, tilAndel: 1 });
  });

  it('refuses an answer already used on a repeated question, for free', () => {
    const lite = lagSpill(lagSpill().bank);
    const t = velg(lite.iSeksjon(1));
    const tidligere = { ...t.logg.at(-1)!, svar: 'a3' };
    const igjen = lite.gjor({ ...t, logg: [tidligere, ...t.logg] }, { type: 'SVAR', tekst: 'a3' });
    expect(typer(igjen.hendelser)).toEqual(['brukt']);
    expect(igjen.tilstand.pumpe).toBe(t.pumpe);
  });
});

describe('slips and Bytt grep', () => {
  it('costs pump and no minutes, and you can keep trying the same question', () => {
    const t = velg(iSeksjon(1));
    const { tilstand, hendelser } = gjor(t, { type: 'SVAR', tekst: 'tull' });
    expect(tilstand).toMatchObject({ pumpe: t.pumpe + 12, minutter: t.minutter, aktivt: t.aktivt, fase: 'svarer' });
    expect(tilstand.logg.at(-1)).toMatchObject({ glipp: 1, avvist: ['tull'] });
    expect(hendelser[0]).toEqual({ type: 'glipp', tekst: 'tull', kostnad: 12, pumpe: tilstand.pumpe });
    expect(svar(tilstand, 'a1').steg).toBe(1);
  });

  it('takes the same wrong text twice for free', () => {
    const t = svar(velg(iSeksjon(1)), 'Tull');
    const igjen = gjor(t, { type: 'SVAR', tekst: '  tULL ' });
    expect(igjen.tilstand).toBe(t);
    expect(typer(igjen.hendelser)).toEqual(['brukt']);
  });

  it('gives new holds on the same spot for 10 pump and no minutes', () => {
    const t = velg(iSeksjon(1));
    const { tilstand, hendelser } = gjor(t, { type: 'BYTT_GREP' });
    expect(tilstand).toMatchObject({ fase: 'velgGrep', omkast: 1, pumpe: t.pumpe + 10, minutter: t.minutter, steg: 0 });
    expect(tilstand.aktivt).toBeUndefined();
    expect(tilstand.logg.at(-1)!.byttet).toBe(true);
    expect(typer(hendelser)).toEqual(['byttet', 'grepVist']);
    expect(tilstand.tilbud.map((x) => x.sporsmalId)).not.toContain(t.aktivt!.sporsmalId);
    expect(tak(tilstand).omkast).toBe(0);
  });

  it('can end the run, and then there is nothing to protest', () => {
    const t = { ...svar(velg(iSeksjon(1)), 'tull'), pumpe: 95 };
    const { tilstand, hendelser } = gjor(t, { type: 'BYTT_GREP' });
    expect(typer(hendelser)).toEqual(['byttet', 'ferdig']);
    expect(protest(tilstand).tilstand).toBe(tilstand);
  });
});

describe('pump', () => {
  it('rises with TIKK at the speed of the hold, and never moves the clock', () => {
    const fart = ([0, 1, 2] as const).map((i) => neste(velg(iSeksjon(1), i), { type: 'TIKK', dt: 10 }));
    const fra = iSeksjon(1).pumpe;
    // Section 1 is gentler than the holds alone say: seksjonPumpFaktor 0.8.
    expect(fart.map((t) => +(t.pumpe - fra).toFixed(6))).toEqual([8, 8.8, 10.4]);
    expect(fart.map((t) => t.minutter)).toEqual(fart.map(() => iSeksjon(1).minutter));
  });

  it('rises 1.7 times faster when wet and half as fast on rolig tempo', () => {
    const vat = { ...velg(iSeksjon(1)), vatt: true, pumpe: 0 };
    expect(neste(vat, { type: 'TIKK', dt: 10 }).pumpe).toBeCloseTo(13.6);
    const rolig = velg(iSeksjon(1, { roligTempo: true }));
    expect(neste(rolig, { type: 'TIKK', dt: 10 }).pumpe - rolig.pumpe).toBeCloseTo(4);
  });

  it('rises faster the higher up you are, but slips cost the same everywhere', () => {
    // Dry on purpose: a Jugg-only run is in the storm by section 4.
    const paa = (seksjon: number) => ({ ...velg(iSeksjon(seksjon)), pumpe: 0, vatt: false });
    const tikk = [1, 2, 3, 4, 5].map((s) => +neste(paa(s), { type: 'TIKK', dt: 10 }).pumpe.toFixed(6));
    expect(tikk).toEqual([8, 9, 10, 12, 16]);
    expect([1, 5].map((s) => svar(paa(s), 'tull').pumpe)).toEqual([12, 12]);
    expect([1, 5].map((s) => neste(paa(s), { type: 'BYTT_GREP' }).pumpe)).toEqual([10, 10]);
  });

  it('reports only the highest threshold passed, and only on the way up', () => {
    const t = { ...velg(iSeksjon(1)), pumpe: 40 };
    const opp = gjor(t, { type: 'TIKK', dt: 71 });
    expect(opp.hendelser).toEqual([{ type: 'pumpeTerskel', niva: 95 }]);
    expect(gjor(opp.tilstand, { type: 'TIKK', dt: 1 }).hendelser).toEqual([]);
    expect(gjor({ ...t, pumpe: 70 }, { type: 'SVAR', tekst: 'tull' }).hendelser[1]).toEqual({
      type: 'pumpeTerskel', niva: 80,
    });
  });

  it('can never fall in Anmarsjen: clamped at 40 after every change', () => {
    let t = velg(start().tilstand);
    t = neste(t, { type: 'TIKK', dt: 10_000 });
    expect(t).toMatchObject({ fase: 'svarer', pumpe: 40 });
    for (let i = 0; i < 20; i++) t = svar(t, `feil ${i}`);
    expect(t).toMatchObject({ fase: 'svarer', pumpe: 40 });
    expect(neste(t, { type: 'BYTT_GREP' })).toMatchObject({ fase: 'velgGrep', pumpe: 40 });
  });

  it('takes a long tick after a tab pause without moving the storm', () => {
    const t = velg(iSeksjon(1));
    const etter = gjor(t, { type: 'TIKK', dt: 3600 });
    expect(etter.tilstand).toMatchObject({ fase: 'ferdig', minutter: t.minutter, vatt: false });
    expect(typer(etter.hendelser)).toEqual(['pumpeTerskel', 'ferdig']);
  });
});

describe('weather', () => {
  it('leaves the move that crosses the limit dry and makes the next one wet', () => {
    const t = { ...velg(iSeksjon(1)), minutter: 195, uvaerMin: 205 };
    const { tilstand, hendelser } = gjor(t, { type: 'SVAR', tekst: 'a3' });
    expect(tilstand).toMatchObject({ minutter: 211, vatt: true });
    expect(tilstand.logg.at(-1)!.friksjon).toBe(3);
    expect(typer(hendelser)).toEqual(['riktig', 'uvaerTraff', 'grepVist']);
    expect(tak(tilstand).logg.at(-1)!.friksjon).toBe(2);
  });

  it('is not wet on the minute itself', () => {
    const t = { ...velg(iSeksjon(1)), minutter: 189, uvaerMin: 205 };
    expect(svar(t, 'a3')).toMatchObject({ minutter: 205, vatt: false });
  });

  it('warns when 90, 60 and 30 minutes are passed', () => {
    for (const igjen of [90, 60, 30]) {
      const t = { ...velg(iSeksjon(1)), minutter: 220 - igjen - 10, uvaerMin: 220 };
      expect(gjor(t, { type: 'SVAR', tekst: 'a3' }).hendelser).toContainEqual({
        type: 'uvaerNaermerSeg', minutterIgjen: igjen,
      });
    }
  });
});

describe('ledges and endings', () => {
  it('rests once: −50 pump for 15 minutes', () => {
    const hylle = { ...tilHylle(iSeksjon(1)), pumpe: 70, minutter: 80 };
    const etter = gjor(hylle, { type: 'HVIL' });
    expect(etter.tilstand).toMatchObject({ pumpe: 20, minutter: 95, harHvilt: true });
    expect(etter.hendelser.at(-1)).toEqual({ type: 'hvilte', termos: false, pumpe: 20 });
    expect(neste(etter.tilstand, { type: 'HVIL' })).toBe(etter.tilstand);
  });

  it('can be caught by the storm while resting', () => {
    const hylle = { ...tilHylle(iSeksjon(1)), minutter: 200, uvaerMin: 210 };
    const etter = gjor(hylle, { type: 'HVIL' });
    expect(typer(etter.hendelser)).toEqual(['uvaerTraff', 'hvilte']);
    expect(etter.tilstand.vatt).toBe(true);
  });

  it('banks the ledge altitude and +100 when turning back', () => {
    const hylle = tilHylle(iSeksjon(2));
    const { tilstand } = gjor(hylle, { type: 'SNU' });
    expect(tilstand.resultat).toMatchObject({ utfall: 'snudde', moh: 1223, stil: hylle.stil + 100, seksjon: 2 });
    expect(tilstand).toMatchObject({ moh: hylle.moh, stil: hylle.stil, steg: hylle.steg });
  });

  it('falls from section 1 back to 526 with half the stil', () => {
    const t = velg(tak(iSeksjon(1)));
    const ned = fallNed({ ...t, stil: 75 });
    expect(ned.resultat).toMatchObject({ utfall: 'falt', moh: 526, stil: 38, seksjon: 1, tak: 2, glipp: ned.logg.at(-1)!.glipp });
    expect(ned.resultat!.vatt).toBe(false);
    expect(ned).toMatchObject({ moh: t.moh, stil: 75, steg: t.steg });
  });

  it('costs two ledges to fall', () => {
    expect([1, 2, 3, 4, 5].map((s) => fallNed(iSeksjon(s)).resultat!.moh)).toEqual([526, 526, 622, 883, 1223]);
    expect(landingMoh(5, balanse.fallHyller!)).toBe(1223);
  });

  it('remembers whether the storm had arrived when the run ended', () => {
    const hylle = tilHylle(iSeksjon(2));
    expect(neste({ ...hylle, vatt: true }, { type: 'SNU' }).resultat!.vatt).toBe(true);
    expect(neste(hylle, { type: 'SNU' }).resultat!.vatt).toBe(false);
  });

  it('reaches the summit with +500', () => {
    let t = velg(iSeksjon(5));
    t = svar(t, 'a3');
    while (t.fase === 'velgGrep') t = tak(t);
    expect(t.resultat).toMatchObject({ utfall: 'topp', moh: 1852, seksjon: 5, stil: t.stil + 500, glipp: 0 });
    expect(t.resultat!.tak).toBe(t.logg.length);
    expect(SEKSJONER).toHaveLength(balanse.seksjonSteg.length);
  });
});

describe('section bonuses', () => {
  const bonuser = (t: Tilstand, indeks: 0 | 2, glipp = false) => {
    const hendelser: Hendelse[] = [];
    let n = t;
    while (n.fase === 'velgGrep') {
      n = velg(n, indeks);
      if (glipp) n = svar(n, 'tull');
      glipp = false;
      const steg = gjor(n, { type: 'SVAR', tekst: 'a1' });
      n = steg.tilstand;
      hendelser.push(...steg.hendelser);
    }
    return hendelser.filter((h) => h.type === 'seksjonBonus').map((h) => [h.bonus, h.stil]);
  };

  it('gives +50 without slips and +100 for an all-Mikro section, both if both', () => {
    expect(bonuser(iSeksjon(1), 0)).toEqual([['utenGlipp', 50]]);
    expect(bonuser(iSeksjon(1), 2)).toEqual([['utenGlipp', 50], ['mikroLinja', 100]]);
    expect(bonuser(iSeksjon(1), 2, true)).toEqual([['mikroLinja', 100]]);
    expect(bonuser(iSeksjon(1), 0, true)).toEqual([]);
  });

  it('gives nothing in Anmarsjen', () => expect(bonuser(start().tilstand, 2)).toEqual([]));

  it('adds the bonus to the running stil', () => {
    const t = { ...iSeksjon(1), stil: 0 };
    expect(tilHylle(t, 2, 1).stil).toBe(2 * (2 * 10 * 3) + 150);
  });
});

describe('items', () => {
  it('Kalk takes 25 pump at 99, once, and stays in the pack when there is nothing to take', () => {
    const t = { ...velg(medSekk(1, 'kalk')), pumpe: 99 };
    const { tilstand } = bruk(t, 'kalk');
    expect(tilstand).toMatchObject({ pumpe: 74, sekk: [], fase: 'svarer' });
    expect(bruk(tilstand, 'kalk').tilstand).toBe(tilstand);
    const fersk = start({ sekk: ['kalk'] }).tilstand;
    expect(bruk(fersk, 'kalk').tilstand).toBe(fersk);
  });

  it('Proteinshake makes the next slip free and keeps the +50', () => {
    let t = velg(bruk(medSekk(1, 'proteinshake'), 'proteinshake').tilstand);
    const fra = t.pumpe;
    const steg = gjor(t, { type: 'SVAR', tekst: 'tull' });
    expect(steg.hendelser).toEqual([{ type: 'glipp', tekst: 'tull', kostnad: 0, pumpe: fra }]);
    expect(steg.tilstand).toMatchObject({ pumpe: fra, proteinshakeAktiv: false });
    expect(steg.tilstand.logg.at(-1)!.glipp).toBe(0);
    t = svar(steg.tilstand, 'a1');
    for (let i = 0; i < 2; i++) t = tak(t);
    const sisteTak = gjor(velg(t), { type: 'SVAR', tekst: 'a3' });
    expect(sisteTak.hendelser).toContainEqual({ type: 'seksjonBonus', bonus: 'utenGlipp', stil: 50 });
    // 30 from Anmarsjen, 10 for a1, three Juggs at 30, and the 50 the shake saved.
    expect(sisteTak.tilstand.stil).toBe(30 + 10 + 3 * 30 + 50);
    expect(svar(velg(iSeksjon(1)), 'tull').logg.at(-1)!.glipp).toBe(1);
  });

  it('Formelsamling shows the first letter of a friksjon 2–3 answer until the question closes', () => {
    const t = velg(medSekk(1, 'formelsamling'));
    const { tilstand, hendelser } = bruk(t, 'formelsamling');
    expect(hendelser).toEqual([{ type: 'utstyrBrukt', utstyr: 'formelsamling', hint: 'A' }]);
    expect(tilstand.hint).toBe('A');
    expect(svar(tilstand, 'a1').hint).toBeUndefined();
  });

  it('Skifeller swaps the holds for free', () => {
    const t = svar(velg(medSekk(1, 'skifeller')), 'tull');
    const { tilstand, hendelser } = bruk(t, 'skifeller');
    expect(typer(hendelser)).toEqual(['utstyrBrukt', 'byttet', 'grepVist']);
    expect(hendelser[1]).toEqual({ type: 'byttet', gratis: true });
    expect(tilstand).toMatchObject({ pumpe: t.pumpe, minutter: t.minutter, omkast: 1, fase: 'velgGrep' });
    expect(tilstand.sisteGlipp).toBeUndefined();
  });

  it('Termos rests without weather time, also after Hvil, without using it up', () => {
    const hylle = { ...tilHylle(medSekk(1, 'termos')), pumpe: 90 };
    const { tilstand, hendelser } = bruk(hylle, 'termos');
    expect(tilstand).toMatchObject({ pumpe: 40, minutter: hylle.minutter, harHvilt: false, sekk: [] });
    expect(typer(hendelser)).toEqual(['utstyrBrukt', 'hvilte']);
    const hvilt = neste(hylle, { type: 'HVIL' });
    expect(bruk({ ...hvilt, pumpe: 30 }, 'termos').tilstand).toMatchObject({ pumpe: 0, harHvilt: true });
  });
});

describe('Protest', () => {
  it('gives back what the slip really added, once', () => {
    const t = { ...velg(iSeksjon(1)), pumpe: 30 };
    const glipp = svar(t, 'rett egentlig');
    const { tilstand, hendelser } = protest(glipp);
    expect(tilstand).toMatchObject({ pumpe: 30, harProtestert: true, fase: 'svarer' });
    expect(tilstand.logg.at(-1)).toMatchObject({ glipp: 0, avvist: ['rett egentlig'] });
    expect(tilstand.protester).toEqual([{ sporsmalId: t.aktivt!.sporsmalId, svar: 'rett egentlig' }]);
    expect(hendelser).toEqual([{ type: 'protestGodtatt', tekst: 'rett egentlig', reddet: false }]);
    const igjen = svar(tilstand, 'noe annet');
    expect(protest(igjen).tilstand).toBe(igjen);
  });

  it('refunds only the clamped part in Anmarsjen', () => {
    const glipp = svar({ ...velg(start().tilstand), pumpe: 35 }, 'tull');
    expect(glipp.pumpe).toBe(40);
    expect(protest(glipp).tilstand.pumpe).toBe(35);
  });

  it('resumes the run after a slip that caused a fall', () => {
    const t = { ...velg(iSeksjon(1)), pumpe: 95 };
    const ned = svar(t, 'tull');
    expect(ned).toMatchObject({ fase: 'ferdig', pumpe: 100 });
    const { tilstand, hendelser } = protest(ned);
    expect(tilstand).toMatchObject({ fase: 'svarer', pumpe: 85, aktivt: t.aktivt });
    expect(tilstand.resultat).toBeUndefined();
    expect(hendelser).toEqual([{ type: 'protestGodtatt', tekst: 'tull', reddet: true }]);
    expect(svar(tilstand, 'a1').steg).toBe(1);
  });

  it('leaves room to breathe after reviving a fall from a clamped last slip', () => {
    const ned = svar({ ...velg(iSeksjon(1)), pumpe: 99.7 }, 'tull');
    const opp = protest(ned).tilstand;
    expect(opp).toMatchObject({ fase: 'svarer', pumpe: balanse.maksPump - 15 });
    expect(neste(opp, { type: 'TIKK', dt: 3 }).fase).toBe('svarer');
  });

  it('caps the pump when time ran out after the slip too', () => {
    const glipp = svar({ ...velg(iSeksjon(1)), pumpe: 80 }, 'tull');
    const ned = neste(glipp, { type: 'TIKK', dt: 30 });
    expect(ned.fase).toBe('ferdig');
    expect(protest(ned).tilstand).toMatchObject({ fase: 'svarer', pumpe: 85 });
  });

  it('does not cap the pump while still climbing', () => {
    const glipp = svar({ ...velg(iSeksjon(1)), pumpe: 87 }, 'tull');
    expect(glipp).toMatchObject({ fase: 'svarer', pumpe: 99 });
    expect(protest(glipp).tilstand.pumpe).toBe(87);
  });

  it('is not spent when the refund would not save you', () => {
    const shake = bruk({ ...velg(medSekk(1, 'proteinshake')), pumpe: 90 }, 'proteinshake').tilstand;
    const ned = neste(svar(shake, 'tull'), { type: 'TIKK', dt: 30 });
    expect(ned.fase).toBe('ferdig');
    expect(protest(ned).tilstand).toBe(ned);
    expect(ned.harProtestert).toBe(false);
  });

  it('gives the shake back', () => {
    const shake = bruk(velg(medSekk(1, 'proteinshake')), 'proteinshake').tilstand;
    const etter = protest(svar(shake, 'tull')).tilstand;
    expect(etter).toMatchObject({ proteinshakeAktiv: true, pumpe: shake.pumpe });
    expect(etter.logg.at(-1)!.glipp).toBe(0);
  });

  it('is gone after a correct answer', () => {
    const t = svar(svar(velg(iSeksjon(1)), 'tull'), 'a1');
    expect(protest(t).tilstand).toBe(t);
  });
});
