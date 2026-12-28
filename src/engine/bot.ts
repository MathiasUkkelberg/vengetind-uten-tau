// The player model from inputs/starter/balance_sim_reference.c, playing the real engine. check:balance only, never in
// the bundle. It runs on a synthetic bank where every question has answers with friksjon 1–5, so it measures rules.
import type {
  Balanse, BalanseRad, Bank, Friksjon, GrepType, Matcher, Motor, Simuler, SimulerSnu, SnuRad, Sporsmal, Tilstand,
} from '../contracts';
import { snuMoh } from '../contracts';
import balanseFil from '../data/balance.json';
import { lagMotor } from './motor';
import { GREP } from './plan';
import { hash32, mulberry32 } from './rng';

type Profil = BalanseRad['profile'];
type Strategi = BalanseRad['strategy'];

/** Guessed skill, per hold size: chance of a correct answer, seconds to think, and the friksjon the answers reach. */
const PROFILER: Record<Profil, { p: number[]; t: number[]; fr: number }> = {
  nybegynner: { p: [0.74, 0.52, 0.28], t: [12, 14, 16], fr: 2.2 },
  middels: { p: [0.86, 0.7, 0.46], t: [9.5, 11.5, 14], fr: 3 },
  god: { p: [0.94, 0.84, 0.66], t: [7.5, 9.5, 12], fr: 3.8 },
  ekspert: { p: [0.98, 0.93, 0.82], t: [6, 7.5, 9.5], fr: 4.5 },
};

const RADER: readonly (readonly [Profil, Strategi])[] = [
  ['nybegynner', 'taktisk'],
  ['middels', 'bareJugg'],
  ['middels', 'bareList'],
  ['middels', 'bareMikro'],
  ['middels', 'taktisk'],
  ['god', 'taktisk'],
  ['ekspert', 'taktisk'],
];

/** More than a run can open before the engine has to repeat one, so a correct answer never comes back as used. */
const PER_STORRELSE = 48;
const HVILER_OVER = 25;
/** Chance of getting it right drops on the second attempt; after two misses the player swaps hold. */
const ANDRE_FORSOK = 0.8;
const FORSOK_FOR_BYTTE = 2;

function lagSynteseBank(): Bank {
  const sporsmal: Sporsmal[] = GREP.flatMap((grep: GrepType) =>
    Array.from({ length: PER_STORRELSE }, (_, i) => ({
      id: `${grep}-${String(i).padStart(3, '0')}`,
      kategori: 'natur' as const,
      grep,
      tekst: 'syntetisk',
      svar: ([1, 2, 3, 4, 5] as Friksjon[]).map((f) => ({ s: `f${f}`, f })),
      kilde: 'bot',
    })),
  );
  const etterId = new Map(sporsmal.map((q) => [q.id, q]));
  return { versjon: 'bot', sporsmal, hent: (id) => etterId.get(id) };
}

const eksakt: Matcher = (tekst, q, brukt) => {
  const svar = q.svar.find((s) => s.s === tekst);
  if (!svar) return { type: 'feil' };
  return brukt.has(svar.s) ? { type: 'brukt' } : { type: 'riktig', svar };
};

/** The C model's choice of hold: expected pump per step, with a penalty for risking a fall. */
function taktiskValg(t: Tilstand, profil: Profil, b: Balanse): number {
  const pl = PROFILER[profil];
  const igjen = b.seksjonSteg[t.seksjon]! - t.steg;
  const vaer = t.vatt ? b.uvaer.pumpFaktor : 1;
  let best = 0;
  let beste = -Infinity;
  GREP.forEach((grep, k) => {
    const g = b.grep[grep];
    const sikkerhet = pl.p[k]!;
    const tid = pl.t[k]! * g.pumpPerSek * vaer * (b.seksjonPumpFaktor?.[t.seksjon] ?? 1);
    const bonus = grep === 'mikro' ? b.mikroFriksjonBonus : 0;
    const f = Math.max(1, (1 + pl.fr) / 2 + bonus - (t.vatt ? b.uvaer.friksjonTap : 0));
    const kostnad =
      tid +
      (1 / sikkerhet - 1) * (b.glippPump + tid) -
      (g.hvilBase + g.hvilPerFriksjon * f) * (t.pumpe > 15 ? 1 : 0.4);
    const risiko = t.pumpe + tid * 1.3 + b.glippPump * (1 - sikkerhet) * 1.6 > 92 ? 60 : 0;
    const verdi = -(kostnad + risiko + 6) / Math.min(g.steg, igjen);
    if (verdi > beste) {
      beste = verdi;
      best = k;
    }
  });
  return best;
}

/** A stop on a ledge, as the player sees it when deciding: after resting. */
export interface Besok { seksjon: number; pumpe: number; vatt: boolean }
export interface Tur { topp: boolean; moh: number; besok: Besok[] }

/** One trip, never turning back. */
function klatre(
  motor: Motor, bank: Bank, b: Balanse, profil: Profil, strategi: Strategi, seed: number, U: () => number,
): Tur {
  const pl = PROFILER[profil];
  const fast = { bareJugg: 0, bareList: 1, bareMikro: 2, taktisk: -1 }[strategi];
  let t = motor.start({ modus: 'fritur', seed, dato: '2026-12-27', figur: 'pal', sekk: [], roligTempo: false }).tilstand;
  let nr = 0;
  const besok: Besok[] = [];

  while (t.fase !== 'ferdig') {
    if (t.fase === 'hylle') {
      if (t.pumpe > HVILER_OVER) t = motor.reduser(t, { type: 'HVIL' }).tilstand;
      besok.push({ seksjon: t.seksjon, pumpe: t.pumpe, vatt: t.vatt });
      t = motor.reduser(t, { type: 'KLATRE_VIDERE' }).tilstand;
      continue;
    }
    let h = fast >= 0 ? fast : taktiskValg(t, profil, b);
    let forsok = 0;
    t = motor.reduser(t, { type: 'VELG_GREP', indeks: h as 0 | 1 | 2 }).tilstand;
    while (t.fase === 'svarer') {
      t = motor.reduser(t, { type: 'TIKK', dt: pl.t[h]! * (0.5 + U()) }).tilstand;
      if (t.fase !== 'svarer') break;
      if (U() < pl.p[h]! * (forsok ? ANDRE_FORSOK : 1)) {
        const q = bank.hent(t.aktivt!.sporsmalId)!;
        const f = Math.min(5, 1 + Math.floor(U() * pl.fr));
        t = motor.reduser(t, { type: 'SVAR', tekst: q.svar.find((s) => s.f === f)!.s }).tilstand;
        break;
      }
      forsok++;
      // A new wrong text every time: the same one twice is free.
      t = motor.reduser(t, { type: 'SVAR', tekst: `bom ${++nr}` }).tilstand;
      if (t.fase === 'svarer' && forsok === FORSOK_FOR_BYTTE) {
        t = motor.reduser(t, { type: 'BYTT_GREP' }).tilstand;
        if (t.fase !== 'velgGrep') break;
        h = Math.max(0, h - 1);
        forsok = 0;
        t = motor.reduser(t, { type: 'VELG_GREP', indeks: h as 0 | 1 | 2 }).tilstand;
      }
    }
  }
  return { topp: t.resultat!.utfall === 'topp', moh: t.resultat!.moh, besok };
}

/** `antall` trips for one row, each row with its own stream. */
function turer(antall: number, profil: Profil, strategi: Strategi): Tur[] {
  const bank = lagSynteseBank();
  const b: Balanse = balanseFil;
  const motor = lagMotor({ bank, matcher: eksakt, normaliser: (s) => s, balanse: b });
  const U = mulberry32(hash32(`bot:${profil}:${strategi}`));
  return Array.from({ length: antall }, () =>
    klatre(motor, bank, b, profil, strategi, Math.floor(U() * 4294967296), U),
  );
}

export const simuler: Simuler = (antall) =>
  RADER.map(([profile, strategy]) => {
    const topp = turer(antall, profile, strategy).filter((x) => x.topp).length;
    return { profile, strategy, runs: antall, summitRate: topp / antall };
  });

/** Ledges worth asking about: after sections 1–4 (883, 1223, 1488 and 1662 moh). */
const SNUHYLLER = [4, 3, 2, 1] as const;
/** Pump after resting: under the first, between, above the second. */
const PUMPEGRUPPER = [8, 18] as const;

const gruppe = (v: Besok) =>
  `${v.pumpe < PUMPEGRUPPER[0] ? 'lav' : v.pumpe <= PUMPEGRUPPER[1] ? 'middels' : 'hoy'}:${v.vatt ? 'vatt' : 'torr'}`;

/**
 * Backwards from the top ledge: where the trips in a group end lower on average than the ledge itself, turning back is
 * right, so from then on those trips count as ending there. `besok` (visits behind the share) is extra, for weighting
 * ledges together.
 */
export function snuAndeler(turliste: readonly Tur[]): { seksjon: number; snuBest: number; besok: number }[] {
  const verdi = turliste.map((x) => x.moh);
  const rader = SNUHYLLER.map((seksjon) => {
    const grupper = new Map<string, number[]>();
    let alle = 0;
    turliste.forEach((tur, i) => {
      const v = tur.besok.find((x) => x.seksjon === seksjon);
      if (!v) return;
      alle++;
      const navn = gruppe(v);
      const liste = grupper.get(navn);
      if (liste) liste.push(i);
      else grupper.set(navn, [i]);
    });
    const hylle = snuMoh(seksjon);
    let snur = 0;
    for (const liste of grupper.values()) {
      if (liste.reduce((sum, i) => sum + verdi[i]!, 0) / liste.length >= hylle) continue;
      snur += liste.length;
      for (const i of liste) verdi[i] = hylle;
    }
    return { seksjon, snuBest: alle ? snur / alle : 0, besok: alle };
  });
  return rader.reverse();
}

export const simulerSnu: SimulerSnu = (antall) =>
  (Object.keys(PROFILER) as Profil[]).flatMap((profile): SnuRad[] =>
    snuAndeler(turer(antall, profile, 'taktisk')).map((rad) => ({ profile, ...rad })),
  );
