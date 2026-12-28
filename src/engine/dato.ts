// Calendar helpers for the daily trip. The engine never reads the clock: ui passes the instant in.
import type { DagensSeed, OsloDato, TurNummer } from '../contracts';
import { hash32 } from './rng';

const oslo = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Oslo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const osloDato: OsloDato = (epokeMs) => {
  const del = Object.fromEntries(oslo.formatToParts(epokeMs).map((p) => [p.type, p.value]));
  return `${del.year}-${del.month}-${del.day}`;
};

export const dagensSeed: DagensSeed = (dato) => hash32(dato);

export const turNummer: TurNummer = (dato, lansering) =>
  Math.max(1, Math.round((Date.parse(dato) - Date.parse(lansering)) / 86_400_000) + 1);

/** A real calendar date written 'YYYY-MM-DD', between 2000 and 2099. */
export function erDato(x: unknown): x is string {
  if (typeof x !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(x)) return false;
  const tid = Date.parse(x);
  return !Number.isNaN(tid) && new Date(tid).toISOString().startsWith(x);
}

/** Whole days from `fra` to `til`, negative if `til` is earlier. */
export const dagerMellom = (fra: string, til: string): number => Math.round((Date.parse(til) - Date.parse(fra)) / 86_400_000);
