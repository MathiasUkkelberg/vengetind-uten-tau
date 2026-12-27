// Made-up questions for development. Never imported by production code.
import type { Bank, Friksjon, GrepType, Kategori, Sporsmal } from '../contracts';

const q = (id: string, grep: GrepType, tekst: string, svar: string[]): Sporsmal => ({
  id,
  kategori: id.split('-')[0] as Kategori,
  grep,
  tekst,
  svar: svar.map((s, i) => ({ s, f: ((i % 5) + 1) as Friksjon })),
  kilde: 'mock',
});

const sporsmal: Sporsmal[] = [
  q('natur-901', 'jugg', 'Nevn en farge', ['rød', 'blå', 'grønn', 'gul', 'lilla']),
  q('fjell-901', 'jugg', 'Nevn en ting i sekken', ['kart', 'kompass', 'matpakke', 'lue', 'vindsekk']),
  q('trening-901', 'jugg', 'Nevn en kroppsdel', ['arm', 'fot', 'kne', 'albue', 'ankel']),
  q('ski-901', 'list', 'Nevn en årstid', ['vinter', 'sommer', 'vår', 'høst']),
  q('marin-901', 'list', 'Nevn en himmelretning', ['nord', 'sør', 'øst', 'vest']),
  q('norge-901', 'list', 'Nevn en ukedag', ['mandag', 'fredag', 'lørdag', 'søndag', 'torsdag']),
  q('klatring-901', 'mikro', 'Nevn en side av en terning', ['en', 'to', 'tre', 'fire', 'fem', 'seks']),
  q('marin-902', 'mikro', 'Nevn en side på en båt', ['babord', 'styrbord']),
  q('natur-902', 'mikro', 'Nevn en fase for vann', ['is', 'damp', 'vann']),
];

export const MOCK_BANK: Bank = { versjon: 'mock', sporsmal, hent: (id) => sporsmal.find((s) => s.id === id) };
