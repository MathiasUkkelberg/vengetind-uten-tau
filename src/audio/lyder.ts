// One function per sound. Each schedules itself from `t` on the effects bus (or `ut`).
import { endelig, klunk, skalatone, sus, tone, type Graf } from './graf';

/** A short knock on stone. */
function stein(g: Graf, t: number, styrke: number, f = 1400, ut?: AudioNode): void {
  sus(g, { t, f, q: 3, varighet: 0.06, styrke: styrke * 2, anslag: 0.002, ut });
  tone(g, { t, f: f * 0.22, til: f * 0.1, varighet: 0.08, styrke, form: 'triangle', anslag: 0.002, ut });
}

/** Loose pebbles rattling down. */
function smaastein(g: Graf, t: number, antall: number): void {
  for (let i = 0; i < antall; i++) stein(g, t + i * 0.07 + Math.random() * 0.05, 0.16 * (1 - i / (antall + 1)), 900 + Math.random() * 2200);
}

export function kalk(g: Graf, t: number, styrke = 0.3): void {
  sus(g, { t, f: 3800, til: 1100, q: 0.6, varighet: 0.32, styrke, anslag: 0.03 });
}

export function start(g: Graf, t: number): void {
  kalk(g, t, 0.2);
  [0, 4, 7].forEach((s, i) => klunk(g, t + 0.06 + i * 0.11, skalatone(s), 0.2));
}

export function velg(g: Graf, t: number): void {
  sus(g, { t, f: 2200, til: 900, q: 2, varighet: 0.13, styrke: 0.22 });
  stein(g, t + 0.1, 0.16, 1100);
}

/** The tone climbs with the friction; 4 and 5 add a heavier hit on the rock. */
export function riktig(g: Graf, t: number, friksjon: number): void {
  kalk(g, t, 0.2);
  stein(g, t + 0.02, 0.24);
  const steg = [0, 2, 4, 7, 9][friksjon - 1] ?? 0;
  klunk(g, t + 0.06, skalatone(steg), 0.3, 0.5);
  klunk(g, t + 0.16, skalatone(steg + 2), 0.24, 0.55);
  if (friksjon >= 4) {
    tone(g, { t: t + 0.02, f: 170, til: 62, varighet: 0.3, styrke: 0.5 });
    sus(g, { t: t + 0.02, f: 700, til: 250, filter: 'lowpass', varighet: 0.28, styrke: 0.4 });
    klunk(g, t + 0.27, skalatone(steg + 4), 0.22, 0.7);
  }
  if (friksjon === 5) klunk(g, t + 0.38, skalatone(steg + 7), 0.2, 0.9);
}

export function glipp(g: Graf, t: number): void {
  sus(g, { t, f: 2600, til: 450, q: 1.2, varighet: 0.32, styrke: 1.1, anslag: 0.02 });
  tone(g, { t: t + 0.02, f: 300, til: 115, varighet: 0.3, styrke: 0.42, form: 'sawtooth' });
  smaastein(g, t + 0.12, 5);
}

/** A slip the protein shake swallows. */
export function gratisGlipp(g: Graf, t: number): void {
  sus(g, { t, f: 1500, til: 600, q: 2, varighet: 0.18, styrke: 0.25 });
  tone(g, { t: t + 0.1, f: 260, til: 520, varighet: 0.16, styrke: 0.2 });
}

export function brukt(g: Graf, t: number): void {
  for (const d of [0, 0.11]) tone(g, { t: t + d, f: 210, til: 160, varighet: 0.08, styrke: 0.28, form: 'triangle' });
}

export function byttet(g: Graf, t: number): void {
  for (let i = 0; i < 3; i++) stein(g, t + i * 0.08, 0.15, 800 + i * 350);
}

export function proteinshake(g: Graf, t: number): void {
  for (let i = 0; i < 7; i++) {
    const f = 280 + Math.random() * 260;
    tone(g, { t: t + i * 0.07, f, til: f * 1.7, varighet: 0.07, styrke: 0.2 });
  }
}

export function formelsamling(g: Graf, t: number): void {
  for (const d of [0, 0.16]) sus(g, { t: t + d, f: 2500, til: 6000, filter: 'highpass', varighet: 0.13, styrke: 0.22, anslag: 0.05 });
}

export function skifeller(g: Graf, t: number): void {
  sus(g, { t, f: 600, til: 4200, q: 1.5, varighet: 0.3, styrke: 0.3, anslag: 0.15 });
  sus(g, { t: t + 0.26, f: 4200, til: 700, q: 1.5, varighet: 0.3, styrke: 0.25, anslag: 0.05 });
}

export function termos(g: Graf, t: number): void {
  tone(g, { t, f: 520, til: 140, varighet: 0.09, styrke: 0.35 });
  // Pouring: the pitch of the noise rises as the cup fills.
  sus(g, { t: t + 0.15, f: 500, til: 1900, q: 6, varighet: 0.8, styrke: 0.3, anslag: 0.1 });
}

export function protest(g: Graf, t: number): void {
  stein(g, t, 0.3, 1000);
  stein(g, t + 0.14, 0.3, 1000);
  [4, 7, 9].forEach((s, i) => klunk(g, t + 0.3 + i * 0.09, skalatone(s), 0.22));
}

export function bonus(g: Graf, t: number): void {
  [7, 9, 11, 14].forEach((s, i) => klunk(g, t + i * 0.08, skalatone(s), 0.17, 0.5));
}

/** Distant rumble: the storm is on its way. */
export function varsel(g: Graf, t: number): void {
  sus(g, { t, f: 260, til: 140, q: 0.8, varighet: 1.8, styrke: 0.8, anslag: 0.5 });
  sus(g, { t: t + 0.5, f: 180, til: 110, q: 0.8, varighet: 1.4, styrke: 0.6, anslag: 0.3 });
}

export function torden(g: Graf, t: number): void {
  sus(g, { t, f: 3000, til: 500, filter: 'lowpass', varighet: 0.35, styrke: 0.55, anslag: 0.005 });
  sus(g, { t: t + 0.1, f: 420, til: 90, filter: 'lowpass', varighet: 2.4, styrke: 0.6, anslag: 0.12 });
}

export function hylle(g: Graf, t: number): void {
  [0, 2, 4, 7].forEach((s, i) => klunk(g, t + i * 0.13, skalatone(s - 7), 0.24, 1.1));
}

export function hvil(g: Graf, t: number): void {
  sus(g, { t, f: 1000, til: 500, q: 0.9, varighet: 1.3, styrke: 0.22, anslag: 0.45 });
  tone(g, { t: t + 0.2, f: skalatone(-7), varighet: 1.4, styrke: 0.14, anslag: 0.3 });
}

export function videre(g: Graf, t: number): void {
  stein(g, t, 0.2);
  klunk(g, t + 0.03, skalatone(0), 0.22, 0.3);
  klunk(g, t + 0.16, skalatone(4), 0.24, 0.5);
}

export function topp(g: Graf, t: number): void {
  const melodi: readonly (readonly [number, number])[] = [[0, 0], [4, 0.2], [7, 0.4], [8, 0.75], [9, 0.95], [11, 1.15], [14, 1.5]];
  for (const [s, d] of melodi) {
    klunk(g, t + d, skalatone(s), 0.25, d === 1.5 ? 2 : 0.6);
    tone(g, { t: t + d, f: skalatone(s - 7), varighet: d === 1.5 ? 2 : 0.4, styrke: 0.12, form: 'triangle' });
  }
  for (const s of [-7, -3, 0]) tone(g, { t: t + 1.5, f: skalatone(s), varighet: 2.2, styrke: 0.1, anslag: 0.2 });
}

export function snudd(g: Graf, t: number): void {
  [7, 6, 4, 2, 0].forEach((s, i) => klunk(g, t + i * 0.22, skalatone(s), 0.22, i === 4 ? 1.6 : 0.5));
  tone(g, { t: t + 0.88, f: skalatone(-7), varighet: 1.8, styrke: 0.18, anslag: 0.15 });
}

/** The whistle down, then the fump `treff` seconds later, when the climber reaches the snowdrift. */
export function fall(g: Graf, t: number, treff: number, ut: AudioNode): void {
  if (treff > 0.5) {
    tone(g, { t, f: 1400, til: 320, varighet: treff, styrke: 0.16, anslag: 0.2, vibrato: [14, 7], ut });
    sus(g, { t, f: 500, til: 2200, q: 0.8, varighet: treff + 0.05, styrke: 0.3, anslag: treff * 0.85, ut });
  }
  fump(g, t + treff, ut);
}

export function fump(g: Graf, t: number, ut?: AudioNode): void {
  tone(g, { t, f: 150, til: 48, varighet: 0.45, styrke: 0.7, anslag: 0.006, ut });
  // The part a phone speaker can actually play.
  sus(g, { t, f: 900, til: 180, filter: 'lowpass', varighet: 0.5, styrke: 0.75, anslag: 0.008, ut });
  sus(g, { t: t + 0.12, f: 5000, til: 2500, filter: 'highpass', varighet: 0.55, styrke: 0.1, anslag: 0.08, ut });
}

/**
 * Gunnvor: "mæ-æ-æ?" The voice is a sawtooth through two vowel formants, chopped by a fast wobble,
 * and the last syllable goes up, because she has an opinion.
 */
export function geit(g: Graf, t: number, ut: AudioNode = g.effekter): void {
  if (!endelig(t)) return;
  const stavelse = (start: number, varighet: number, fra: number, til: number, styrke: number) => {
    const slutt = start + varighet;
    const osc = g.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(fra, start);
    osc.frequency.exponentialRampToValueAtTime(til, slutt);

    const skjelv = g.ctx.createGain();
    skjelv.gain.value = 0.65;
    const lfo = g.ctx.createOscillator();
    const dybde = g.ctx.createGain();
    lfo.frequency.value = 11;
    dybde.gain.value = 0.35;
    lfo.connect(dybde).connect(skjelv.gain);

    const v = g.ctx.createGain();
    v.gain.setValueAtTime(0.0001, start);
    v.gain.linearRampToValueAtTime(styrke, start + 0.04);
    v.gain.setValueAtTime(styrke, slutt - 0.07);
    v.gain.exponentialRampToValueAtTime(0.0001, slutt);

    for (const [f, q] of [[850, 4], [1900, 6]] as const) {
      const formant = g.ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.value = f;
      formant.Q.value = q;
      osc.connect(formant).connect(skjelv);
    }
    skjelv.connect(v).connect(ut);
    osc.start(start);
    lfo.start(start);
    osc.stop(slutt + 0.02);
    lfo.stop(slutt + 0.02);
  };
  stavelse(t, 0.42, 390, 340, 0.55);
  stavelse(t + 0.52, 0.3, 350, 470, 0.45);
}
