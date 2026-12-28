// The audio graph and the two building blocks every sound is made of: a tone and a burst of noise.
// Everything is synthesised; there are no samples. Takes any BaseAudioContext, so it can be rendered offline.

/** Highest sample the output can ever have: -1.4 dBFS. */
export const TAK = 0.85;

/** AudioParams throw on NaN and Infinity, so every number is checked before anything is made. */
export const endelig = (...tall: number[]): boolean => tall.every(Number.isFinite);

export interface Graf {
  ctx: BaseAudioContext;
  effekter: GainNode;
  musikk: GainNode;
  /** 0 when muted. */
  hoved: GainNode;
  stoy: AudioBuffer;
}

/** Straight up to 0.6, then a soft knee that never passes TAK. The shaper clamps inputs outside -1..1 to the ends. */
function kurve(): Float32Array<ArrayBuffer> {
  const n = 1025;
  const k = new Float32Array(n);
  const kne = 0.6;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= kne ? a : kne + (TAK - kne) * Math.tanh((a - kne) / (TAK - kne));
    k[i] = Math.sign(x) * Math.min(TAK, y);
  }
  return k;
}

export function lagGraf(ctx: BaseAudioContext): Graf {
  const effekter = ctx.createGain();
  const musikk = ctx.createGain();
  const hoved = ctx.createGain();

  // Phone speakers only rattle below this.
  const lavkutt = ctx.createBiquadFilter();
  lavkutt.type = 'highpass';
  lavkutt.frequency.value = 55;

  const demper = ctx.createDynamicsCompressor();
  demper.threshold.value = -14;
  demper.knee.value = 8;
  demper.ratio.value = 6;
  demper.attack.value = 0.004;
  demper.release.value = 0.2;

  // Last in line, without oversampling, so the ceiling is exact.
  const grense = ctx.createWaveShaper();
  grense.curve = kurve();

  effekter.connect(hoved);
  musikk.connect(hoved);
  hoved.connect(lavkutt).connect(demper).connect(grense).connect(ctx.destination);

  const stoy = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
  const data = stoy.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  return { ctx, effekter, musikk, hoved, stoy };
}

export interface Konvolutt {
  t: number;              // start, context seconds
  varighet: number;
  styrke: number;         // peak gain
  anslag?: number;        // attack seconds
  ut?: AudioNode;         // default: effects bus
}

/** Attack, then an exponential decay to silence at t + varighet. */
function konvolutt(g: Graf, o: Konvolutt): GainNode {
  const v = g.ctx.createGain();
  const anslag = Math.min(o.anslag ?? 0.008, o.varighet / 2);
  v.gain.setValueAtTime(0.0001, o.t);
  v.gain.linearRampToValueAtTime(o.styrke, o.t + anslag);
  v.gain.exponentialRampToValueAtTime(0.0001, o.t + o.varighet);
  v.connect(o.ut ?? g.effekter);
  return v;
}

export interface Tone extends Konvolutt {
  f: number;
  til?: number;           // glide to this frequency
  form?: OscillatorType;
  /** Depth in Hz and rate in Hz. */
  vibrato?: readonly [number, number];
}

export function tone(g: Graf, o: Tone): void {
  if (!endelig(o.t, o.varighet, o.styrke, o.anslag ?? 0, o.f, o.til ?? 0, ...(o.vibrato ?? []))) return;
  const slutt = o.t + o.varighet;
  const osc = g.ctx.createOscillator();
  osc.type = o.form ?? 'sine';
  osc.frequency.setValueAtTime(o.f, o.t);
  if (o.til) osc.frequency.exponentialRampToValueAtTime(o.til, slutt);
  if (o.vibrato) {
    const lfo = g.ctx.createOscillator();
    const dybde = g.ctx.createGain();
    lfo.frequency.value = o.vibrato[1];
    dybde.gain.value = o.vibrato[0];
    lfo.connect(dybde).connect(osc.frequency);
    lfo.start(o.t);
    lfo.stop(slutt);
  }
  osc.connect(konvolutt(g, o));
  osc.start(o.t);
  osc.stop(slutt + 0.02);
}

export interface Sus extends Konvolutt {
  f: number;              // filter frequency
  til?: number;
  q?: number;
  filter?: BiquadFilterType;
}

/** Filtered noise. */
export function sus(g: Graf, o: Sus): void {
  if (!endelig(o.t, o.varighet, o.styrke, o.anslag ?? 0, o.f, o.til ?? 0, o.q ?? 1)) return;
  const slutt = o.t + o.varighet;
  const kilde = g.ctx.createBufferSource();
  kilde.buffer = g.stoy;
  kilde.loop = true;
  const filter = g.ctx.createBiquadFilter();
  filter.type = o.filter ?? 'bandpass';
  filter.Q.value = o.q ?? 1;
  filter.frequency.setValueAtTime(o.f, o.t);
  if (o.til) filter.frequency.exponentialRampToValueAtTime(o.til, slutt);
  kilde.connect(filter).connect(konvolutt(g, o));
  kilde.start(o.t, Math.random() * 1.5);
  kilde.stop(slutt + 0.02);
}

/** D with a raised fourth and a lowered seventh, the scale an overtone flute gives. Step 0 = D4, 7 = D5. */
const SKALA = [0, 2, 4, 6, 7, 9, 10] as const;
export function skalatone(steg: number): number {
  const oktav = Math.floor(steg / 7);
  const trinn = SKALA[((steg % 7) + 7) % 7]!;
  return 293.66 * 2 ** (oktav + trinn / 12);
}

/** A plucked string-like note: bright start, soft tail. */
export function klunk(g: Graf, t: number, f: number, styrke: number, varighet = 0.45, ut?: AudioNode): void {
  tone(g, { t, f, varighet, styrke, form: 'triangle', anslag: 0.004, ut });
  tone(g, { t, f: f * 2.005, varighet: varighet * 0.45, styrke: styrke * 0.35, anslag: 0.003, ut });
}
