// The game rules as a pure reducer (docs/GAME_DESIGN.md §1–5 and §12, ops/specs/phase-1.md "Rules the docs left open").
// No DOM, no clock, no unseeded randomness. Numbers come from balance.json. States are plain JSON and never mutated.
import {
  SEKSJONER, TOPP_MOH, landingMoh, snuMoh,
  type Balanse, type Friksjon, type GrepTilbud, type Hendelse, type LagMotor, type Resultat, type Sporsmal, type Steg,
  type Tilstand, type Utfall, type Utstyr,
} from '../contracts';
import { erstattApnet, lagPlan, lagPool, type Plan, type Pool } from './plan';
import { hash32, mulberry32 } from './rng';

const UTSTYR: readonly Utstyr[] = ['kalk', 'proteinshake', 'formelsamling', 'skifeller', 'termos'];
const PUMPE_TERSKLER = [95, 80, 50] as const;
const UVAER_VARSLER = [90, 60, 30] as const;
/** Trips kept in memory. A game needs one; the plan is rebuilt from scratch if it was thrown out. */
const HUSKEDE_PLANER = 4;

type Valgfri = 'aktivt' | 'sisteGlipp' | 'hint' | 'resultat';

/** A copy without the optional fields, so a state survives a JSON round trip unchanged. */
function uten(t: Tilstand, ...felt: Valgfri[]): Tilstand {
  const kopi = { ...t };
  // Deleting a key that isn't there still costs V8 its fast object layout, and the bot makes millions of states.
  for (const navn of felt) if (navn in kopi) delete kopi[navn];
  return kopi;
}

/** What a run that ends now is worth. Also how a saved `resultat` is checked (gyldig.ts). */
export function lagResultat(t: Tilstand, utfall: Utfall, b: Balanse): Resultat {
  const moh =
    utfall === 'topp' ? TOPP_MOH : utfall === 'snudde' ? snuMoh(t.seksjon) : landingMoh(t.seksjon, b.fallHyller ?? 1);
  const stil =
    utfall === 'falt' ? Math.round(t.stil * b.stil.fallFaktor) : t.stil + (utfall === 'topp' ? b.stil.topp : b.stil.snu);
  return {
    utfall, moh, stil,
    seksjon: t.seksjon,
    tak: t.logg.filter((l) => l.svar !== undefined).length,
    glipp: t.logg.reduce((n, l) => n + l.glipp, 0),
    seed: t.seed, dato: t.dato, modus: t.modus, figur: t.figur, roligTempo: t.roligTempo, vatt: t.vatt,
    ...(t.turNr === undefined ? {} : { turNr: t.turNr }),
    logg: t.logg, protester: t.protester,
  };
}

export const lagMotor: LagMotor = ({ bank, matcher, normaliser, balanse: b }) => {
  const pooler = new Map<string, Pool>();
  const planer = new Map<string, Plan>();

  const planFor = (seed: number, dato: string): Plan => {
    const nokkel = `${seed}|${dato}`;
    let plan = planer.get(nokkel);
    if (!plan) {
      let pool = pooler.get(dato);
      if (!pool) {
        if (pooler.size >= HUSKEDE_PLANER) pooler.clear();
        pool = lagPool(bank.sporsmal, dato);
        pooler.set(dato, pool);
      }
      plan = lagPlan(pool, seed, b);
      if (planer.size >= HUSKEDE_PLANER) planer.delete(planer.keys().next().value!);
      planer.set(nokkel, plan);
    }
    return plan;
  };

  const tilbudFor = (t: Tilstand): GrepTilbud[] => {
    const plan = planFor(t.seed, t.dato);
    const apnet = new Map<string, number>();
    t.logg.forEach((l, i) => apnet.set(l.sporsmalId, i));
    const tilbud: GrepTilbud[] = [];
    plan.hent(t.seksjon, t.steg, t.omkast).forEach((planlagt, i) => {
      if (!planlagt) return;
      const q = erstattApnet(planlagt, plan.pool[planlagt.grep], apnet);
      tilbud.push({ indeks: i as 0 | 1 | 2, grep: q.grep, kategori: q.kategori, sporsmalId: q.id });
    });
    return tilbud;
  };

  const maksPumpe = (seksjon: number) => (seksjon === 0 ? b.anmarsjMaksPump : b.maksPump);

  const ferdig = (t: Tilstand, utfall: Utfall, h: Hendelse[]): Steg => {
    const resultat = lagResultat(t, utfall, b);
    // moh and stil in the state stay as they were; the ending lives in `resultat` (see Tilstand).
    return { tilstand: { ...t, fase: 'ferdig', resultat }, hendelser: [...h, { type: 'ferdig', resultat }] };
  };

  /** Changes pump within [0, the section's ceiling], reports the highest threshold passed, and lets go at maksPump. */
  const endrePumpe = (t: Tilstand, delta: number, h: Hendelse[]): Steg => {
    const pumpe = Math.max(0, Math.min(maksPumpe(t.seksjon), t.pumpe + delta));
    const niva = PUMPE_TERSKLER.find((n) => t.pumpe < n && pumpe >= n);
    if (niva) h.push({ type: 'pumpeTerskel', niva });
    const neste = { ...t, pumpe };
    return pumpe >= b.maksPump ? ferdig(neste, 'falt', h) : { tilstand: neste, hendelser: h };
  };

  /** New holds on the spot in `t`. */
  const visGrep = (t: Tilstand, h: Hendelse[]): Steg => {
    const base = uten(t, 'aktivt', 'sisteGlipp', 'hint');
    const tilbud = tilbudFor(base);
    return { tilstand: { ...base, fase: 'velgGrep', tilbud }, hendelser: [...h, { type: 'grepVist', tilbud }] };
  };

  /** Weather events for game time moving from t.minutter to `minutter`. */
  const vaerHendelser = (t: Tilstand, minutter: number): Hendelse[] => {
    const h: Hendelse[] = [];
    for (const igjen of UVAER_VARSLER) {
      if (t.uvaerMin - t.minutter > igjen && t.uvaerMin - minutter <= igjen) {
        h.push({ type: 'uvaerNaermerSeg', minutterIgjen: igjen });
      }
    }
    if (!t.vatt && minutter > t.uvaerMin) h.push({ type: 'uvaerTraff' });
    return h;
  };

  /** Answers already accepted on this question in this run. */
  const bruktSvar = (t: Tilstand, id: string): Set<string> => {
    const brukt = new Set<string>();
    for (const l of t.logg) if (l.sporsmalId === id && l.svar !== undefined) brukt.add(l.svar);
    return brukt;
  };

  const sisteLogg = (t: Tilstand) => t.logg[t.logg.length - 1]!;
  const medSisteLogg = (t: Tilstand, endring: Partial<Tilstand['logg'][number]>) => [
    ...t.logg.slice(0, -1),
    { ...sisteLogg(t), ...endring },
  ];

  const glipp = (t: Tilstand, tekst: string): Steg => {
    const shake = t.proteinshakeAktiv;
    const sist = sisteLogg(t);
    const lagt = shake ? 0 : Math.max(0, Math.min(b.glippPump, maksPumpe(t.seksjon) - t.pumpe));
    const neste: Tilstand = {
      ...t,
      proteinshakeAktiv: false,
      sisteGlipp: { tekst, pumpe: lagt, brukteProteinshake: shake },
      logg: medSisteLogg(t, { glipp: sist.glipp + (shake ? 0 : 1), avvist: [...sist.avvist, tekst] }),
    };
    // kostnad is the price of a slip (0 = the shake took it), even when the ceiling swallows part of it.
    return endrePumpe(neste, lagt, [{ type: 'glipp', tekst, kostnad: shake ? 0 : b.glippPump, pumpe: t.pumpe + lagt }]);
  };

  /** Bonuses for the section that was just finished. Anmarsjen has none. */
  const seksjonBonus = (t: Tilstand, h: Hendelse[]): number => {
    if (t.seksjon === 0) return 0;
    const tak = t.logg.filter((l) => l.seksjon === t.seksjon);
    const fullforte = tak.filter((l) => l.svar !== undefined);
    let sum = 0;
    if (tak.every((l) => l.glipp === 0)) {
      h.push({ type: 'seksjonBonus', bonus: 'utenGlipp', stil: b.stil.utenGlippSeksjon });
      sum += b.stil.utenGlippSeksjon;
    }
    if (fullforte.length && fullforte.every((l) => l.grep === 'mikro')) {
      h.push({ type: 'seksjonBonus', bonus: 'mikroLinja', stil: b.stil.mikroLinja });
      sum += b.stil.mikroLinja;
    }
    return sum;
  };

  const svar = (t: Tilstand, tekst: string): Steg => {
    const ingen: Steg = { tilstand: t, hendelser: [] };
    const aktivt = t.aktivt!;
    const q: Sporsmal | undefined = bank.hent(aktivt.sporsmalId);
    if (!q || !tekst.trim()) return ingen;
    const form = (s: string) => normaliser(s) || s.trim();
    const brukt: Steg = { tilstand: t, hendelser: [{ type: 'brukt', tekst }] };
    if (sisteLogg(t).avvist.some((a) => form(a) === form(tekst))) return brukt;
    const m = matcher(tekst, q, bruktSvar(t, q.id));
    if (m.type === 'brukt') return brukt;
    if (m.type === 'feil') return glipp(t, tekst);

    const grep = b.grep[aktivt.grep];
    const bonus = aktivt.grep === 'mikro' ? b.mikroFriksjonBonus : 0;
    // Capped before the storm takes its share, as in the balance simulation.
    const friksjon = Math.max(1, Math.min(5, m.svar.f + bonus) - (t.vatt ? b.uvaer.friksjonTap : 0)) as Friksjon;
    const seksjon = SEKSJONER[t.seksjon]!;
    const antall = b.seksjonSteg[t.seksjon]!;
    const steg = Math.min(antall, t.steg + grep.steg);
    const moh = Math.round(seksjon.fraMoh + ((seksjon.tilMoh - seksjon.fraMoh) * steg) / antall);
    const stil = b.stil.perFriksjonSteg * friksjon * grep.steg;
    const minutter = t.minutter + grep.minutter;
    const pumpe = Math.max(0, t.pumpe - grep.hvilBase - grep.hvilPerFriksjon * friksjon);

    const h: Hendelse[] = [{
      type: 'riktig', tilbud: aktivt, svar: m.svar, nesten: m.type === 'nesten', friksjon, stil, steg: steg - t.steg,
      seksjon: t.seksjon, fraAndel: t.steg / antall, tilAndel: steg / antall, fraMoh: t.moh, tilMoh: moh,
    }];
    const neste: Tilstand = {
      ...uten(t, 'aktivt', 'sisteGlipp', 'hint'),
      steg, omkast: 0, moh, pumpe, minutter,
      vatt: minutter > t.uvaerMin,
      stil: t.stil + stil,
      logg: medSisteLogg(t, { svar: m.svar.s, friksjon }),
    };
    const paaHylla = steg >= antall;
    if (paaHylla) neste.stil += seksjonBonus(neste, h);
    h.push(...vaerHendelser(t, minutter));
    if (!paaHylla) return visGrep(neste, h);
    if (t.seksjon === SEKSJONER.length - 1) return ferdig(neste, 'topp', h);
    h.push({ type: 'hylleNadd', seksjon: t.seksjon, moh });
    return { tilstand: { ...neste, fase: 'hylle', harHvilt: false, tilbud: [] }, hendelser: h };
  };

  const byttGrep = (t: Tilstand, gratis: boolean, h: Hendelse[]): Steg => {
    const neste: Tilstand = {
      ...uten(t, 'sisteGlipp', 'hint'),
      omkast: t.omkast + 1,
      logg: medSisteLogg(t, { byttet: true }),
    };
    h.push({ type: 'byttet', gratis });
    if (gratis) return visGrep(neste, h);
    const betalt = endrePumpe(neste, b.byttGrepPump, h);
    return betalt.tilstand.fase === 'ferdig' ? betalt : visGrep(betalt.tilstand, betalt.hendelser);
  };

  /** The first letter of an unused answer with friksjon 2–3, or of the closest there is. */
  const forbokstav = (t: Tilstand): string | undefined => {
    const q = bank.hent(t.aktivt!.sporsmalId);
    if (!q) return undefined;
    const brukt = bruktSvar(t, q.id);
    const ledige = q.svar.filter((s) => !brukt.has(s.s));
    const avstand = (f: number) => Math.max(0, 2 - f, f - 3);
    const beste = Math.min(...ledige.map((s) => avstand(s.f)));
    const aktuelle = ledige.filter((s) => avstand(s.f) === beste);
    const valgt = aktuelle[hash32(`${t.seed}:hint:${q.id}`) % (aktuelle.length || 1)];
    return valgt && Array.from(valgt.s.trim())[0]?.toUpperCase();
  };

  const bruk = (t: Tilstand, utstyr: Utstyr): Steg => {
    const ingen: Steg = { tilstand: t, hendelser: [] };
    if (t.fase === 'ferdig' || !t.sekk.includes(utstyr)) return ingen;
    const brukt: Tilstand = { ...t, sekk: t.sekk.filter((u) => u !== utstyr) };
    const h: Hendelse[] = [{ type: 'utstyrBrukt', utstyr }];
    switch (utstyr) {
      case 'kalk':
        if (t.fase === 'hylle' || t.pumpe <= 0) return ingen;
        return { tilstand: { ...brukt, pumpe: Math.max(0, t.pumpe - b.sekk.kalkPump) }, hendelser: h };
      case 'proteinshake':
        return { tilstand: { ...brukt, proteinshakeAktiv: true }, hendelser: h };
      case 'formelsamling': {
        const hint = t.fase === 'svarer' ? forbokstav(t) : undefined;
        if (!hint) return ingen;
        return { tilstand: { ...brukt, hint }, hendelser: [{ type: 'utstyrBrukt', utstyr, hint }] };
      }
      case 'skifeller':
        return t.fase === 'svarer' ? byttGrep(brukt, true, h) : ingen;
      case 'termos': {
        if (t.fase !== 'hylle' || t.pumpe <= 0) return ingen;
        const pumpe = Math.max(0, t.pumpe - b.hvil.pump);
        return { tilstand: { ...brukt, pumpe }, hendelser: [...h, { type: 'hvilte', termos: true, pumpe }] };
      }
      default:
        return ingen;
    }
  };

  const protest = (t: Tilstand): Steg => {
    const ingen: Steg = { tilstand: t, hendelser: [] };
    const sg = t.sisteGlipp;
    const etterFall = t.fase === 'ferdig' && t.resultat?.utfall === 'falt';
    if (!sg || t.harProtestert || !t.aktivt || (t.fase !== 'svarer' && !etterFall)) return ingen;
    const refundert = Math.max(0, t.pumpe - sg.pumpe);
    // A fall the refund can't undo stays one. A revived climber also gets room to breathe, or the protest is wasted.
    if (etterFall && refundert >= b.maksPump) return ingen;
    const { protestPusterom = 0 } = b as Balanse & { protestPusterom?: number };
    const pumpe = etterFall ? Math.min(refundert, b.maksPump - protestPusterom) : refundert;
    const neste: Tilstand = {
      ...uten(t, 'sisteGlipp', 'resultat'),
      fase: 'svarer',
      pumpe,
      harProtestert: true,
      proteinshakeAktiv: t.proteinshakeAktiv || sg.brukteProteinshake,
      logg: sg.brukteProteinshake ? t.logg : medSisteLogg(t, { glipp: Math.max(0, sisteLogg(t).glipp - 1) }),
      protester: [...t.protester, { sporsmalId: t.aktivt.sporsmalId, svar: sg.tekst }],
    };
    return { tilstand: neste, hendelser: [{ type: 'protestGodtatt', tekst: sg.tekst, reddet: etterFall }] };
  };

  return {
    start(o) {
      const seed = o.seed >>> 0;
      const vaer = mulberry32(hash32(`${seed}:uvaer`));
      const t: Tilstand = {
        modus: o.modus, seed, dato: o.dato, figur: o.figur, roligTempo: o.roligTempo,
        ...(o.turNr === undefined ? {} : { turNr: o.turNr }),
        fase: 'velgGrep',
        seksjon: 0, steg: 0, omkast: 0,
        moh: SEKSJONER[0]!.fraMoh,
        pumpe: 0, minutter: 0,
        uvaerMin: b.uvaer.tidligstMin + Math.floor(vaer() * (b.uvaer.senestMin - b.uvaer.tidligstMin + 1)),
        vatt: false,
        tilbud: [],
        sekk: [...new Set(o.sekk)].filter((u) => UTSTYR.includes(u)).slice(0, b.sekk.antall),
        proteinshakeAktiv: false, harHvilt: false, harProtestert: false,
        stil: 0, logg: [], protester: [],
      };
      return visGrep(t, [{ type: 'turStartet', figur: o.figur }]);
    },

    reduser(t, h) {
      const ingen: Steg = { tilstand: t, hendelser: [] };
      switch (h.type) {
        case 'VELG_GREP': {
          if (t.fase !== 'velgGrep') return ingen;
          const valgt = t.tilbud.find((x) => x.indeks === h.indeks);
          const sporsmal = valgt && bank.hent(valgt.sporsmalId);
          if (!valgt || !sporsmal) return ingen;
          const tak = {
            sporsmalId: valgt.sporsmalId, seksjon: t.seksjon, grep: valgt.grep, kategori: valgt.kategori,
            glipp: 0, avvist: [], byttet: false,
          };
          return {
            tilstand: { ...t, fase: 'svarer', aktivt: valgt, logg: [...t.logg, tak] },
            hendelser: [{ type: 'grepValgt', tilbud: valgt, sporsmal }],
          };
        }
        case 'SVAR':
          return t.fase === 'svarer' && typeof h.tekst === 'string' ? svar(t, h.tekst) : ingen;
        case 'TIKK': {
          if (t.fase !== 'svarer' || !(h.dt > 0)) return ingen;
          const fart =
            b.grep[t.aktivt!.grep].pumpPerSek *
            (t.roligTempo ? b.roligTempoFaktor : 1) *
            (t.vatt ? b.uvaer.pumpFaktor : 1) *
            (b.seksjonPumpFaktor?.[t.seksjon] ?? 1);
          const steg = endrePumpe(t, h.dt * fart, []);
          return steg.tilstand.pumpe === t.pumpe ? ingen : steg;
        }
        case 'BYTT_GREP':
          return t.fase === 'svarer' ? byttGrep(t, false, []) : ingen;
        case 'BRUK':
          return bruk(t, h.utstyr);
        case 'PROTEST':
          return protest(t);
        case 'HVIL': {
          if (t.fase !== 'hylle' || t.harHvilt) return ingen;
          const pumpe = Math.max(0, t.pumpe - b.hvil.pump);
          const minutter = t.minutter + b.hvil.minutter;
          return {
            tilstand: { ...t, pumpe, minutter, harHvilt: true, vatt: minutter > t.uvaerMin },
            hendelser: [...vaerHendelser(t, minutter), { type: 'hvilte', termos: false, pumpe }],
          };
        }
        case 'SNU':
          return t.fase === 'hylle' ? ferdig(t, 'snudde', []) : ingen;
        case 'KLATRE_VIDERE': {
          if (t.fase !== 'hylle') return ingen;
          const seksjon = t.seksjon + 1;
          return visGrep({ ...t, seksjon, steg: 0, omkast: 0 }, [{ type: 'videre', seksjon }]);
        }
        default:
          return ingen;
      }
    },
  };
};
