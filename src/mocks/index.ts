// Development mocks of the contract. Production code may only reach these behind import.meta.env.DEV
// (the Phase 0 engine stub is the one exception, until motor replaces it).
export { MOCK_BANK } from './bank';
export { lagMockMotor } from './motor';
export { lagMockTerreng } from './terreng';
export { spillAv, type AvspillingsValg } from './spill-av';
