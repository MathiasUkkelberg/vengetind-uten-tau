// Stub from Phase 0 (kvalitet). The owner replaces this file. Owner: motor.
import type { DagensSeed, GyldigTilstand, KodDuell, LagMotor, LesDuell, OsloDato, TurNummer } from '../contracts';
import { lagMockMotor } from '../mocks';

export const lagMotor: LagMotor = lagMockMotor;
export const osloDato: OsloDato = (epokeMs) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(epokeMs);
export const dagensSeed: DagensSeed = (dato) => Number(dato.replaceAll('-', '')) >>> 0;
export const turNummer: TurNummer = (dato, lansering) =>
  Math.max(1, Math.round((Date.parse(dato) - Date.parse(lansering)) / 86_400_000) + 1);
export const kodDuell: KodDuell = () => '';
export const lesDuell: LesDuell = () => null;
export const gyldigTilstand: GyldigTilstand = () => null;
