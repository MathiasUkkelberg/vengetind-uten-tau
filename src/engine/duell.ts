// Duel codes: `#duell=1-<seed>-<day>-<ending>-<moh>-<stil>-<figure>-<check>`, numbers in base 36. The link is untrusted:
// lesDuell returns null for anything that isn't exactly what kodDuell would have written. No names, no free text.
import {
  SEKSJONER, TOPP_MOH, landingMoh, snuMoh,
  type Balanse, type DuellData, type KodDuell, type LesDuell, type Utfall,
} from '../contracts';
import balanseFil from '../data/balance.json';
import { erDato } from './dato';
import { hash32 } from './rng';

const b: Balanse = balanseFil;
const VERSJON = '1';
const MAKS_LENGDE = 60;
const UTFALL: readonly Utfall[] = ['topp', 'snudde', 'falt'];
const FIGURER: readonly DuellData['figur'][] = ['pal', 'bendik', 'sunniva', 'turid'];
const DOGN = 86_400_000;
const FORM = /^1-([0-9a-z]{1,7})-([0-9a-z]{1,4})-([012])-([0-9a-z]{1,3})-([0-9a-z]{1,4})-([0-3])-([0-9a-z]{1,7})$/;

/** Altitudes an ending can have: where you can turn back, or where a fall can put you. */
function muligeMoh(utfall: Utfall): number[] {
  if (utfall === 'topp') return [TOPP_MOH];
  if (utfall === 'snudde') return SEKSJONER.slice(0, -1).map((s) => snuMoh(s.id));
  return SEKSJONER.slice(1).map((s) => landingMoh(s.id, b.fallHyller ?? 1));
}

/** More stil than the best possible trip with this ending gives is a forged link. */
function maksStil(utfall: Utfall): number {
  const storsteGrep = Math.max(...Object.values(b.grep).map((g) => g.steg));
  // Every step of a section, plus what the last hold can reach past the ledge: stil counts the whole hold.
  const steg = b.seksjonSteg.reduce((sum, n) => sum + n - 1 + storsteGrep, 0);
  const tak = steg * 5 * b.stil.perFriksjonSteg;
  const bonus = (b.seksjonSteg.length - 1) * (b.stil.utenGlippSeksjon + b.stil.mikroLinja);
  const sum = tak + bonus;
  if (utfall === 'topp') return sum + b.stil.topp;
  if (utfall === 'snudde') return sum + b.stil.snu;
  return Math.round(sum * b.stil.fallFaktor);
}

export const kodDuell: KodDuell = (d) => {
  const kropp = [
    VERSJON,
    (d.seed >>> 0).toString(36),
    Math.round(Date.parse(d.dato) / DOGN).toString(36),
    UTFALL.indexOf(d.utfall),
    d.moh.toString(36),
    d.stil.toString(36),
    FIGURER.indexOf(d.figur),
  ].join('-');
  return `${kropp}-${hash32(`duell:${kropp}`).toString(36)}`;
};

export const lesDuell: LesDuell = (kode) => {
  if (typeof kode !== 'string' || kode.length > MAKS_LENGDE) return null;
  const treff = FORM.exec(kode);
  if (!treff) return null;
  const [, seedTekst, dagTekst, utfallNr, mohTekst, stilTekst, figurNr] = treff;
  const seed = parseInt(seedTekst!, 36);
  const tid = new Date(parseInt(dagTekst!, 36) * DOGN);
  if (seed > 0xffffffff || Number.isNaN(tid.getTime())) return null;
  const dato = tid.toISOString().slice(0, 10);
  const utfall = UTFALL[Number(utfallNr)]!;
  const moh = parseInt(mohTekst!, 36);
  const stil = parseInt(stilTekst!, 36);
  if (!erDato(dato) || !muligeMoh(utfall).includes(moh) || stil > maksStil(utfall)) return null;
  const data: DuellData = { seed, dato, utfall, moh, stil, figur: FIGURER[Number(figurNr)]! };
  // Re-encoding catches a wrong check field and every other spelling of the same numbers (leading zeros).
  return kodDuell(data) === kode ? data : null;
};
