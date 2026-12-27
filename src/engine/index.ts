// The engine as ui sees it (export table in src/contracts.ts). bot.ts is deliberately not exported from here.
import type { GyldigTilstand, KodDuell, LesDuell } from '../contracts';

export { lagMotor } from './motor';
export { dagensSeed, osloDato, turNummer } from './dato';

// Phase 2: duel links and resuming a saved run. Until then no link is made or accepted and nothing is resumed.
export const kodDuell: KodDuell = () => '';
export const lesDuell: LesDuell = () => null;
export const gyldigTilstand: GyldigTilstand = () => null;
