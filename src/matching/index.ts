// Stub from Phase 0 (kvalitet). The owner replaces this file. Owner: sporsmal-marin.
import type { Matcher, Normaliser } from '../contracts';

export const normaliser: Normaliser = (tekst) => tekst.trim().toLowerCase();

export const matcher: Matcher = (tekst, q, brukt) => {
  const t = normaliser(tekst);
  const svar = q.svar.find((s) => [s.s, ...(s.a ?? [])].some((form) => normaliser(form) === t));
  if (!svar) return { type: 'feil' };
  return brukt.has(svar.s) ? { type: 'brukt' } : { type: 'riktig', svar };
};
