// Loaded lazily from main.ts. Terrengdata © Kartverket (CC BY 4.0).
import type { LastTerreng, Terreng } from '../contracts';
import { dekod, pakkUt } from './pakke';
import { lagTerreng } from './terreng';

let lastet: Promise<Terreng> | undefined;

async function hent(): Promise<Terreng> {
  const svar = await fetch(`${import.meta.env.BASE_URL}terrain/hoyder.bin`);
  if (!svar.ok) throw new Error(`terrain: HTTP ${svar.status}`);
  return lagTerreng(dekod(await pakkUt(new Uint8Array(await svar.arrayBuffer()))));
}

export const lastTerreng: LastTerreng = () =>
  (lastet ??= hent().catch((feil: unknown) => {
    lastet = undefined; // let ui try again
    throw feil;
  }));
