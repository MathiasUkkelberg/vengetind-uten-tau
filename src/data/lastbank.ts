// Fetches the question files as JSON assets, not as JavaScript, so they stay outside the bundle budget. Owner: motor.
import type { LastBank } from '../contracts';
import { lagBank } from './bank';

const filer = import.meta.glob('./sporsmal/*.json', { query: '?url', import: 'default', eager: true }) as Record<
  string,
  string
>;

/** All or nothing: with a file missing, this player would get a different trip than everybody else. */
export const lastBank: LastBank = async () => {
  const deler = await Promise.all(
    Object.keys(filer)
      .sort()
      .map(async (sti) => {
        const svar = await fetch(filer[sti]!);
        if (!svar.ok) throw new Error(`lastBank: ${sti} ga ${svar.status}`);
        const data: unknown = await svar.json();
        if (!Array.isArray(data)) throw new Error(`lastBank: ${sti} er ikke en liste`);
        return data as unknown[];
      }),
  );
  const bank = lagBank(deler.flat());
  for (const grep of ['jugg', 'list', 'mikro']) {
    if (!bank.sporsmal.some((q) => q.grep === grep)) throw new Error(`lastBank: ingen spørsmål for ${grep}`);
  }
  return bank;
};
