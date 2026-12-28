// The happy path of the state machine, so everyone can build before the real engine exists.
// Not the exact rules: motor writes those. BRUK and PROTEST do nothing here.
import balanseFil from '../data/balance.json';
import {
  SEKSJONER, TOPP_MOH, landingMoh, snuMoh,
  type Balanse, type Friksjon, type GrepTilbud, type Hendelse, type LagMotor, type Matcher, type Resultat,
  type Sporsmal, type Steg, type Tilstand, type Utfall,
} from '../contracts';
import { MOCK_BANK } from './bank';

const exact: Matcher = (tekst, q) => {
  const t = tekst.trim().toLowerCase();
  const svar = q.svar.find((s) => [s.s, ...(s.a ?? [])].some((f) => f.toLowerCase() === t));
  return svar ? { type: 'riktig', svar } : { type: 'feil' };
};

export function lagMockMotor(avh: Partial<Parameters<LagMotor>[0]> = {}) {
  const bank = avh.bank ?? MOCK_BANK;
  const matcher = avh.matcher ?? exact;
  const normaliser = avh.normaliser ?? ((tekst: string) => tekst.trim().toLowerCase());
  const b: Balanse = avh.balanse ?? balanseFil;

  const tilbud = (t: Tilstand): GrepTilbud[] =>
    (['jugg', 'list', 'mikro'] as const).map((grep, i) => {
      let pool: readonly Sporsmal[] = bank.sporsmal.filter((q) => q.grep === grep);
      if (!pool.length) pool = MOCK_BANK.sporsmal.filter((q) => q.grep === grep);
      const q = pool[(t.seed + t.seksjon * 7 + t.steg + t.omkast) % pool.length]!;
      return { indeks: i as 0 | 1 | 2, grep, kategori: q.kategori, sporsmalId: q.id };
    });
  const spor = (id: string) => (bank.hent(id) ?? MOCK_BANK.hent(id))!;

  const ferdig = (t: Tilstand, utfall: Utfall, h: Hendelse[]): Steg => {
    const moh = utfall === 'topp' ? TOPP_MOH : utfall === 'snudde' ? snuMoh(t.seksjon) : landingMoh(t.seksjon, b.fallHyller ?? 1);
    const stil =
      utfall === 'falt' ? Math.round(t.stil * b.stil.fallFaktor) : t.stil + (utfall === 'topp' ? b.stil.topp : b.stil.snu);
    const resultat: Resultat = {
      utfall, moh, stil, seksjon: t.seksjon, seed: t.seed, dato: t.dato, modus: t.modus, turNr: t.turNr,
      figur: t.figur, roligTempo: t.roligTempo, logg: t.logg, protester: t.protester,
      tak: t.logg.filter((l) => l.svar !== undefined).length,
      glipp: t.logg.reduce((n, l) => n + l.glipp, 0),
    };
    // The ending lives in `resultat` only; moh and stil in the state stay as they were (see Tilstand).
    return { tilstand: { ...t, fase: 'ferdig', resultat }, hendelser: [...h, { type: 'ferdig', resultat }] };
  };

  /** Adds pump, reports thresholds and ends the run on a fall. */
  const pump = (t: Tilstand, mer: number, h: Hendelse[]): Steg => {
    const tak = t.seksjon === 0 ? b.anmarsjMaksPump : b.maksPump;
    const pumpe = Math.min(tak, t.pumpe + mer);
    const niva = ([95, 80, 50] as const).find((n) => t.pumpe < n && pumpe >= n);
    if (niva) h.push({ type: 'pumpeTerskel', niva });
    const neste = { ...t, pumpe };
    return pumpe >= b.maksPump ? ferdig(neste, 'falt', h) : { tilstand: neste, hendelser: h };
  };

  const visGrep = (t: Tilstand, h: Hendelse[]): Steg => {
    const neste: Tilstand = { ...t, fase: 'velgGrep', aktivt: undefined, sisteGlipp: undefined, tilbud: tilbud(t) };
    return { tilstand: neste, hendelser: [...h, { type: 'grepVist', tilbud: neste.tilbud }] };
  };

  /** Weather events for game time moving from t.minutter to `minutter`. */
  const vaer = (t: Tilstand, minutter: number): Hendelse[] => {
    const h: Hendelse[] = [];
    for (const igjen of [90, 60, 30]) {
      if (t.uvaerMin - t.minutter > igjen && t.uvaerMin - minutter <= igjen) {
        h.push({ type: 'uvaerNaermerSeg', minutterIgjen: igjen });
      }
    }
    if (!t.vatt && minutter > t.uvaerMin) h.push({ type: 'uvaerTraff' });
    return h;
  };

  const svar = (t: Tilstand, tekst: string): Steg => {
    const aktivt = t.aktivt!;
    const q = spor(aktivt.sporsmalId);
    const logg = t.logg.slice(0, -1);
    const sist = t.logg[t.logg.length - 1]!;
    if (!tekst.trim()) return { tilstand: t, hendelser: [] };
    if (sist.avvist.some((a) => normaliser(a) === normaliser(tekst))) return { tilstand: t, hendelser: [{ type: 'brukt', tekst }] };
    const m = matcher(tekst, q, new Set());
    if (m.type === 'brukt') return { tilstand: t, hendelser: [{ type: 'brukt', tekst }] };
    if (m.type === 'feil') {
      const kostnad = Math.min(b.glippPump, (t.seksjon === 0 ? b.anmarsjMaksPump : b.maksPump) - t.pumpe);
      const oppdatert = { ...sist, glipp: sist.glipp + 1, avvist: [...sist.avvist, tekst] };
      const neste = { ...t, logg: [...logg, oppdatert], sisteGlipp: { tekst, pumpe: kostnad, brukteProteinshake: false } };
      return pump(neste, kostnad, [{ type: 'glipp', tekst, kostnad, pumpe: t.pumpe + kostnad }]);
    }

    const grep = b.grep[aktivt.grep];
    const tap = t.vatt ? b.uvaer.friksjonTap : 0;
    const bonus = aktivt.grep === 'mikro' ? b.mikroFriksjonBonus : 0;
    const friksjon = Math.max(1, Math.min(5, m.svar.f + bonus) - tap) as Friksjon;
    const sek = SEKSJONER[t.seksjon]!;
    const antall = b.seksjonSteg[t.seksjon]!;
    const steg = Math.min(antall, t.steg + grep.steg);
    const mohVed = (s: number) => Math.round(sek.fraMoh + ((sek.tilMoh - sek.fraMoh) * s) / antall);
    const stil = b.stil.perFriksjonSteg * friksjon * grep.steg;
    const minutter = t.minutter + grep.minutter;
    const h: Hendelse[] = [{
      type: 'riktig', tilbud: aktivt, svar: m.svar, nesten: m.type === 'nesten', friksjon, stil, steg: steg - t.steg,
      seksjon: t.seksjon, fraAndel: t.steg / antall, tilAndel: steg / antall, fraMoh: t.moh, tilMoh: mohVed(steg),
    }];
    h.push(...vaer(t, minutter));
    const neste: Tilstand = {
      ...t, steg, omkast: 0, moh: mohVed(steg), minutter, vatt: minutter > t.uvaerMin, stil: t.stil + stil,
      pumpe: Math.max(0, t.pumpe - grep.hvilBase - grep.hvilPerFriksjon * friksjon),
      logg: [...logg, { ...sist, svar: m.svar.s, friksjon }], aktivt: undefined, sisteGlipp: undefined,
    };
    if (steg < antall) return visGrep(neste, h);
    if (t.seksjon === SEKSJONER.length - 1) return ferdig(neste, 'topp', h);
    h.push({ type: 'hylleNadd', seksjon: t.seksjon, moh: neste.moh });
    return { tilstand: { ...neste, fase: 'hylle', harHvilt: false, tilbud: [] }, hendelser: h };
  };

  return {
    start(o) {
      const t: Tilstand = {
        modus: o.modus, seed: o.seed, dato: o.dato, turNr: o.turNr, figur: o.figur, roligTempo: o.roligTempo,
        fase: 'velgGrep', seksjon: 0, steg: 0, omkast: 0, moh: SEKSJONER[0]!.fraMoh, pumpe: 0, minutter: 0,
        uvaerMin: b.uvaer.tidligstMin + (o.seed % (b.uvaer.senestMin - b.uvaer.tidligstMin + 1)), vatt: false,
        tilbud: [], sekk: o.sekk.slice(0, b.sekk.antall), proteinshakeAktiv: false, harHvilt: false,
        harProtestert: false, stil: 0, logg: [], protester: [],
      };
      return visGrep(t, [{ type: 'turStartet', figur: o.figur }]);
    },
    reduser(t, h) {
      const ingen: Steg = { tilstand: t, hendelser: [] };
      if (t.fase === 'velgGrep' && h.type === 'VELG_GREP') {
        const valgt = t.tilbud[h.indeks];
        if (!valgt) return ingen;
        const takk = {
          sporsmalId: valgt.sporsmalId, seksjon: t.seksjon, grep: valgt.grep, kategori: valgt.kategori,
          glipp: 0, avvist: [], byttet: false,
        };
        return {
          tilstand: { ...t, fase: 'svarer', aktivt: valgt, logg: [...t.logg, takk] },
          hendelser: [{ type: 'grepValgt', tilbud: valgt, sporsmal: spor(valgt.sporsmalId) }],
        };
      }
      if (t.fase === 'svarer') {
        if (h.type === 'SVAR') return svar(t, h.tekst);
        if (h.type === 'TIKK' && h.dt > 0) {
          const fart =
            b.grep[t.aktivt!.grep].pumpPerSek *
            (t.roligTempo ? b.roligTempoFaktor : 1) *
            (b.seksjonPumpFaktor?.[t.seksjon] ?? 1);
          return pump(t, h.dt * fart * (t.vatt ? b.uvaer.pumpFaktor : 1), []);
        }
        if (h.type === 'BYTT_GREP') {
          const logg = [...t.logg.slice(0, -1), { ...t.logg[t.logg.length - 1]!, byttet: true }];
          const betalt = pump({ ...t, logg, omkast: t.omkast + 1, sisteGlipp: undefined }, b.byttGrepPump, [{ type: 'byttet', gratis: false }]);
          return betalt.tilstand.fase === 'ferdig' ? betalt : visGrep(betalt.tilstand, betalt.hendelser);
        }
      }
      if (t.fase === 'hylle') {
        if (h.type === 'HVIL' && !t.harHvilt) {
          const pumpe = Math.max(0, t.pumpe - b.hvil.pump);
          const minutter = t.minutter + b.hvil.minutter;
          return {
            tilstand: { ...t, pumpe, harHvilt: true, minutter, vatt: minutter > t.uvaerMin },
            hendelser: [...vaer(t, minutter), { type: 'hvilte', termos: false, pumpe }],
          };
        }
        if (h.type === 'SNU') return ferdig(t, 'snudde', []);
        if (h.type === 'KLATRE_VIDERE') {
          const seksjon = t.seksjon + 1;
          return visGrep({ ...t, seksjon, steg: 0, omkast: 0 }, [{ type: 'videre', seksjon }]);
        }
      }
      return ingen;
    },
  } satisfies ReturnType<LagMotor>;
}
