// The theme of VENGETIND UTEN TAU, composed for this game. A sparse tune in three over a drone, in the
// overtone-flute scale (see skalatone). One layer is added per section of the mountain.
import { klunk, skalatone, tone, type Graf } from './graf';

/** Seconds per beat. */
const SLAG = 0.78;

/** [scale step, beats]; null = rest. Step 0 = D4. Two phrases of four bars and two empty bars to breathe. */
type Note = readonly [number | null, number];
const TEMA: readonly Note[] = [
  [4, 1.5], [5, 0.5], [4, 1],
  [3, 1], [2, 1], [1, 1],
  [2, 2], [0, 1],
  [1, 3],
  [4, 1], [6, 1], [5, 1],
  [7, 2], [4, 1],
  [3, 0.5], [4, 0.5], [2, 1], [1, 1],
  [0, 3],
  [null, 6],
];

export function lagMusikk(g: Graf) {
  // The music sits well behind the effects.
  const ut = g.ctx.createGain();
  ut.gain.value = 0.45;
  ut.connect(g.musikk);
  // The drone: two slightly detuned saws per note, well filtered. Always running, faded by layer.
  const bordun = (f: number) => {
    const filter = g.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    const v = g.ctx.createGain();
    v.gain.value = 0;
    filter.connect(v).connect(ut);
    for (const skjev of [-4, 4]) {
      const o = g.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = skjev;
      o.connect(filter);
      o.start();
    }
    return v;
  };
  const grunn = bordun(skalatone(-7));
  const kvint = bordun(skalatone(-3));

  let neste = 0;
  let note = 0;
  let slag = 0;     // beats played since the start, to find the bar lines

  /** Layer 1: a soft flute. */
  const floyte = (t: number, steg: number, lengde: number) => {
    const f = skalatone(steg);
    tone(g, { t, f, varighet: lengde * 1.05, styrke: 0.2, anslag: 0.07, vibrato: [f * 0.008, 5], ut });
    tone(g, { t, f: f * 2, varighet: lengde * 0.6, styrke: 0.03, anslag: 0.05, ut });
  };

  return {
    oppdater(lag: number, nu: number, horisont: number): void {
      grunn.gain.setTargetAtTime(lag > 0 ? 0.07 : 0, nu, 1.2);
      kvint.gain.setTargetAtTime(lag > 1 ? 0.045 : 0, nu, 1.2);
      if (lag === 0) {
        neste = 0;
        note = 0;
        slag = 0;
        return;
      }
      if (neste < nu || neste > nu + horisont + 5) neste = nu + 0.05;
      while (neste < nu + horisont) {
        const [steg, slagtall] = TEMA[note]!;
        const lengde = slagtall * SLAG;
        if (steg !== null) {
          floyte(neste, steg, lengde);
          // Layer 5: a second voice a sixth below. Layer 6: a high bell on the long notes.
          if (lag >= 5) tone(g, { t: neste, f: skalatone(steg - 5), varighet: lengde, styrke: 0.08, anslag: 0.1, form: 'triangle', ut });
          if (lag >= 6 && slagtall >= 1.5) klunk(g, neste, skalatone(steg + 7), 0.08, 1.8, ut);
        }
        // Accompaniment on every beat that starts inside this note, with the slightly uneven gait of a springar.
        for (let i = Math.ceil(slag); i < slag + slagtall; i++) {
          const t = neste + (i - slag) * SLAG;
          const takt = i % 3;
          if (lag >= 3 && takt === 0) klunk(g, t, skalatone(-7), 0.2, 0.9, ut);
          if (lag >= 3 && takt === 2) klunk(g, t + 0.06, skalatone(-3), 0.13, 0.7, ut);
          if (lag >= 4) klunk(g, t + SLAG / 2, skalatone(takt === 1 ? 2 : 4), 0.07, 0.4, ut);
        }
        neste += lengde;
        slag += slagtall;
        note = (note + 1) % TEMA.length;
      }
    },
  };
}
