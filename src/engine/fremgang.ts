// Statistics, achievements and grade (ops/specs/phase-2.md, "Achievements" and "Grade"). Pure; ui stores the result.
import {
  PRESTASJONER, SEKSJONER,
  type Fremgang, type GradIndeks, type LesFremgang, type OppdaterFremgang, type PrestasjonId, type Resultat,
} from '../contracts';
import { dagerMellom, erDato } from './dato';

const VOKSEN_PAA_RAD = 3;
const URFJELL_TAK = 5;
const SNOENGEL_FALL = 3;
const INVENTAR_REKKE = 7;
const MARINPARTIET = 2;
/** Missing one day between two daily trips is forgiven. */
const MAKS_DAGER_I_REKKA = 2;

const tom = (): Fremgang => ({
  turer: 0, topper: 0, fall: 0, snudd: 0, snuddPaaRad: 0, besteMoh: 0, besteStil: 0, rekke: 0, prestasjoner: [],
});

/** Section 0 never counts. A section you fell in isn't finished. */
const fullforteSeksjoner = (r: Resultat): number[] =>
  SEKSJONER.map((s) => s.id).filter((s) => s > 0 && (s < r.seksjon || (s === r.seksjon && r.utfall !== 'falt')));

const KRAV: Record<PrestasjonId, (r: Resultat, f: Fremgang) => boolean> = {
  voksen: (_, f) => f.snuddPaaRad >= VOKSEN_PAA_RAD,
  'forste-topp': (r) => r.utfall === 'topp',
  'mikro-linja': (r) =>
    fullforteSeksjoner(r).some((s) => {
      const riktige = r.logg.filter((l) => l.seksjon === s && l.svar !== undefined);
      return riktige.length > 0 && riktige.every((l) => l.grep === 'mikro');
    }),
  urfjell: (r) => r.logg.filter((l) => l.friksjon === 5).length >= URFJELL_TAK,
  torrskodd: (r) => r.utfall === 'topp' && r.vatt === false,
  'gode-klar': (r) => r.utfall === 'topp' && r.vatt === true,
  'uten-glipp': (r) => r.utfall === 'topp' && r.glipp === 0,
  snoengel: (_, f) => f.fall >= SNOENGEL_FALL,
  sjobein: (r) => {
    const tak = r.logg.filter((l) => l.seksjon === MARINPARTIET);
    return fullforteSeksjoner(r).includes(MARINPARTIET) && tak.length > 0 && tak.every((l) => l.glipp === 0);
  },
  inventar: (_, f) => f.rekke >= INVENTAR_REKKE,
};

export const oppdaterFremgang: OppdaterFremgang = (f, r) => {
  const daglig = r.modus === 'dagens';
  const sist = f.sisteDagens;
  // One counted daily trip per date (and never one from before the last one).
  if (daglig && sist && r.dato <= sist.dato) return { fremgang: f, nye: [], rekord: false };

  const fremgang: Fremgang = {
    ...f,
    turer: f.turer + 1,
    topper: f.topper + (r.utfall === 'topp' ? 1 : 0),
    fall: f.fall + (r.utfall === 'falt' ? 1 : 0),
    snudd: f.snudd + (r.utfall === 'snudde' ? 1 : 0),
    snuddPaaRad: r.utfall === 'snudde' ? f.snuddPaaRad + 1 : 0,
    besteMoh: Math.max(f.besteMoh, r.moh),
    besteStil: Math.max(f.besteStil, r.stil),
  };
  if (daglig) {
    fremgang.rekke = sist && dagerMellom(sist.dato, r.dato) <= MAKS_DAGER_I_REKKA ? f.rekke + 1 : 1;
    fremgang.sisteDagens = {
      dato: r.dato, utfall: r.utfall, moh: r.moh, stil: r.stil,
      ...(r.turNr === undefined ? {} : { turNr: r.turNr }),
    };
  }
  const nye = PRESTASJONER.filter((id) => !f.prestasjoner.includes(id) && KRAV[id](r, fremgang));
  fremgang.prestasjoner = PRESTASJONER.filter((id) => f.prestasjoner.includes(id) || nye.includes(id));
  // The first trip ever beats nothing, so it isn't announced as a record.
  const rekord = f.turer > 0 && (r.moh > f.besteMoh || (r.moh === f.besteMoh && r.stil > f.besteStil));
  return { fremgang, nye, rekord };
};

const erObjekt = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const erAntall = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const TALL = ['turer', 'topper', 'fall', 'snudd', 'snuddPaaRad', 'besteMoh', 'besteStil', 'rekke'] as const;

function lesSisteDagens(x: unknown): Fremgang['sisteDagens'] | null {
  if (!erObjekt(x)) return null;
  const { dato, turNr, utfall, moh, stil } = x;
  if (!erDato(dato) || (utfall !== 'topp' && utfall !== 'snudde' && utfall !== 'falt')) return null;
  if (!erAntall(moh) || !erAntall(stil) || (turNr !== undefined && !erAntall(turNr))) return null;
  return { dato, utfall, moh, stil, ...(turNr === undefined ? {} : { turNr }) };
}

export const lesFremgang: LesFremgang = (raa) => {
  if (!erObjekt(raa) || !TALL.every((navn) => erAntall(raa[navn]))) return tom();
  const p = raa.prestasjoner;
  if (!Array.isArray(p) || !p.every((id) => (PRESTASJONER as readonly unknown[]).includes(id))) return tom();
  const f = tom();
  for (const navn of TALL) f[navn] = raa[navn] as number;
  f.prestasjoner = PRESTASJONER.filter((id) => p.includes(id));
  if (raa.sisteDagens !== undefined) {
    const sist = lesSisteDagens(raa.sisteDagens);
    if (!sist) return tom();
    f.sisteDagens = sist;
  }
  return f;
};

/** Index into Tekster.grader: the highest step reached. */
export const gradIndeks: GradIndeks = (f) => {
  if (f.topper >= 15) return 5;
  if (f.topper >= 5) return 4;
  if (f.topper >= 1) return 3;
  if (f.besteMoh >= SEKSJONER[4]!.fraMoh) return 2;
  return f.besteMoh >= SEKSJONER[2]!.fraMoh ? 1 : 0;
};
