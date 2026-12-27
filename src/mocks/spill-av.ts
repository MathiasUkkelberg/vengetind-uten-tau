// Plays a scripted run through listeners, for scene, figure and sound demos.
import type { Handling, Lytter, Steg, Tilstand, Utfall } from '../contracts';
import { MOCK_BANK } from './bank';
import { lagMockMotor } from './motor';

export interface AvspillingsValg {
  sekunderPerSteg?: number;
  /** How the run ends: all the way up (default), a fall in the third section, or turning back after it. */
  slutt?: Utfall;
}

/** Returns a function that stops the playback. */
export function spillAv(lyttere: readonly Lytter[], valg: AvspillingsValg = {}): () => void {
  const { sekunderPerSteg = 1.2, slutt = 'topp' } = valg;
  const motor = lagMockMotor();
  let tilstand: Tilstand;
  let trekk = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ramme = 0;
  let forrige: number | undefined;

  const send = (s: Steg) => {
    tilstand = s.tilstand;
    for (const h of s.hendelser) for (const l of lyttere) l.hendelse(h, tilstand);
  };

  const neste = (): Handling | undefined => {
    const t = tilstand;
    if (t.fase === 'ferdig') return undefined;
    if (t.fase === 'hylle') {
      if (slutt === 'snudde' && t.seksjon === 2) return { type: 'SNU' };
      return !t.harHvilt && t.pumpe > 25 ? { type: 'HVIL' } : { type: 'KLATRE_VIDERE' };
    }
    if (t.fase === 'velgGrep') return { type: 'VELG_GREP', indeks: (trekk % 3) as 0 | 1 | 2 };
    trekk++;
    if (slutt === 'falt' && t.seksjon === 2) return { type: 'SVAR', tekst: `feil ${trekk}` };
    if (trekk % 7 === 0) return { type: 'SVAR', tekst: `bom ${trekk}` };
    const q = MOCK_BANK.hent(t.aktivt!.sporsmalId)!;
    return { type: 'SVAR', tekst: q.svar[trekk % q.svar.length]!.s };
  };

  const steg = () => {
    const h = neste();
    if (!h) return;
    send(motor.reduser(tilstand, h));
    timer = setTimeout(steg, sekunderPerSteg * 1000);
  };

  const tegn = (ms: number) => {
    const dt = forrige === undefined ? 0 : (ms - forrige) / 1000;
    forrige = ms;
    for (const l of lyttere) l.ramme?.(dt, tilstand);
    ramme = requestAnimationFrame(tegn);
  };

  send(motor.start({ modus: 'fritur', seed: 1, dato: '2026-12-27', figur: 'pal', sekk: [], roligTempo: false }));
  timer = setTimeout(steg, sekunderPerSteg * 1000);
  if (typeof requestAnimationFrame === 'function') ramme = requestAnimationFrame(tegn);

  return () => {
    clearTimeout(timer);
    if (ramme) cancelAnimationFrame(ramme);
  };
}
