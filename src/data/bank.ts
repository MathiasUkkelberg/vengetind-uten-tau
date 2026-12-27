// Stub from Phase 0 (kvalitet). The owner replaces this file. Owner: motor.
import type { LagBank, Sporsmal } from '../contracts';

export const lagBank: LagBank = (raa) => {
  const sporsmal = raa.filter((q): q is Sporsmal => typeof q === 'object' && q !== null && 'id' in q);
  return { versjon: 'stubb', sporsmal, hent: (id) => sporsmal.find((q) => q.id === id) };
};
