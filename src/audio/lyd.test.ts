// Runs the sound module against a stand-in AudioContext. Levels are measured in a real browser with demo.html.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Hendelse, Tilstand } from '../contracts';
import { niva } from './bakgrunn';
import { skalatone } from './graf';
import { lagLyd } from './index';

let startet = 0;
let laget: FalskContext[] = [];

/** Like WebKit: a number that is not finite is a TypeError. */
function krevEndelig(...xs: unknown[]): void {
  if (xs.some((x) => x !== undefined && !Number.isFinite(x))) throw new TypeError('The provided value is non-finite');
}

interface FalskParam { value: number; mal: number | undefined }
interface FalskNode { gain: FalskParam }

function param() {
  let verdi = 0;
  const p = {
    mal: undefined as number | undefined,
    get value() { return verdi; },
    set value(v: number) { krevEndelig(v); verdi = v; },
    setValueAtTime: (...a: number[]) => krevEndelig(...a),
    linearRampToValueAtTime: (...a: number[]) => krevEndelig(...a),
    exponentialRampToValueAtTime: (...a: number[]) => krevEndelig(...a),
    setTargetAtTime: (...a: number[]) => { krevEndelig(...a); p.mal = a[0]; },
  };
  return p;
}

/** Accepts every call a Web Audio node gets and counts started sources. */
function node() {
  return {
    gain: param(), frequency: param(), Q: param(), detune: param(), threshold: param(), knee: param(), ratio: param(),
    attack: param(), release: param(),
    connect: (til: unknown) => til,
    disconnect() {},
    start: (...a: number[]) => { krevEndelig(...a); startet++; },
    stop: (...a: number[]) => krevEndelig(...a),
  };
}

class FalskContext {
  currentTime = 0;
  sampleRate = 8000;
  state = 'suspended';
  destination = {};
  gains: FalskNode[] = [];
  constructor() { laget.push(this); }
  createGain = () => { const n = node(); this.gains.push(n); return n; };
  createOscillator = node;
  createBiquadFilter = node;
  createBufferSource = node;
  createDynamicsCompressor = node;
  createWaveShaper = node;
  createBuffer = (_k: number, n: number) => ({ getChannelData: () => new Float32Array(n) });
  resume = () => { this.state = 'running'; return Promise.resolve(); };
  suspend = () => { this.state = 'suspended'; return Promise.resolve(); };
  close = () => { this.state = 'closed'; return Promise.resolve(); };
}

const tilstand = (o: Partial<Tilstand> = {}): Tilstand =>
  ({ fase: 'svarer', seksjon: 1, moh: 700, pumpe: 20, minutter: 0, uvaerMin: 230, vatt: false, logg: [], ...o }) as Tilstand;

const HENDELSER = [
  { type: 'turStartet' }, { type: 'grepValgt' }, { type: 'riktig', friksjon: 5 }, { type: 'glipp', kostnad: 10 },
  { type: 'glipp', kostnad: 0 }, { type: 'brukt' }, { type: 'byttet' },
  ...(['kalk', 'proteinshake', 'formelsamling', 'skifeller', 'termos'] as const).map((utstyr) => ({ type: 'utstyrBrukt', utstyr })),
  { type: 'protestGodtatt', reddet: true }, { type: 'seksjonBonus' }, { type: 'uvaerNaermerSeg' }, { type: 'uvaerTraff' },
  { type: 'hylleNadd' }, { type: 'hvilte', termos: false }, { type: 'videre' },
  ...(['topp', 'snudde', 'falt'] as const).map((utfall) => ({ type: 'ferdig', resultat: { utfall } })),
] as unknown as Hendelse[];

const start = () => {
  vi.stubGlobal('AudioContext', FalskContext);
  startet = 0;
  laget = [];
  return lagLyd();
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('lyd', () => {
  it('makes nothing before the first tap', () => {
    const lyd = start();
    lyd.hendelse(HENDELSER[0]!, tilstand());
    lyd.ramme!(0.016, null);
    lyd.settDempet(false);
    lyd.settVolum('musikk', 0.5);
    expect(laget).toHaveLength(0);
  });

  it('makes one context however often it is unlocked', () => {
    const lyd = start();
    lyd.laasOpp();
    lyd.laasOpp();
    expect(laget).toHaveLength(1);
    expect(laget[0]!.state).toBe('running');
  });

  it('has a sound for every event', () => {
    const lyd = start();
    lyd.laasOpp();
    for (const h of HENDELSER) {
      const for_ = startet;
      lyd.hendelse(h, tilstand());
      expect(startet, `${h.type} ${JSON.stringify(h)}`).toBeGreaterThan(for_);
    }
  });

  it('is silent and suspended when muted, also when muted before the first tap', () => {
    vi.useFakeTimers();
    const lyd = start();
    lyd.settDempet(true);
    lyd.laasOpp();
    expect(laget[0]!.state).toBe('suspended');
    const for_ = startet;
    lyd.hendelse(HENDELSER[2]!, tilstand());
    lyd.ramme!(0.016, tilstand({ pumpe: 90 }));
    expect(startet).toBe(for_);
    lyd.settDempet(false);
    expect(laget[0]!.state).toBe('running');
    lyd.settDempet(true);
    vi.advanceTimersByTime(200);
    expect(laget[0]!.state).toBe('suspended');
    vi.useRealTimers();
  });

  it('stops with a hidden tab and comes back', () => {
    const dok = { hidden: false, lytter: () => {}, addEventListener(_: string, f: () => void) { this.lytter = f; }, removeEventListener() {} };
    vi.stubGlobal('document', dok);
    const lyd = start();
    lyd.laasOpp();
    dok.hidden = true;
    dok.lytter();
    expect(laget[0]!.state).toBe('suspended');
    dok.hidden = false;
    dok.lytter();
    expect(laget[0]!.state).toBe('running');
    lyd.avslutt!();
    expect(laget[0]!.state).toBe('closed');
  });

  it('does nothing without Web Audio', () => {
    const lyd = lagLyd();
    expect(() => {
      lyd.laasOpp();
      lyd.hendelse(HENDELSER[0]!, tilstand());
      lyd.ramme!(0.016, null);
      lyd.avslutt!();
    }).not.toThrow();
  });
});

describe('lyd never throws into the page', () => {
  const dokument = () => ({ hidden: false, lytter: () => {}, addEventListener(_: string, f: () => void) { this.lytter = f; }, removeEventListener() {} });

  it('skips a broken clock and recovers from it', () => {
    vi.useFakeTimers();
    const dok = dokument();
    vi.stubGlobal('document', dok);
    const lyd = start();
    lyd.laasOpp();
    const ctx = laget[0]!;
    const [effekter, musikk, hoved] = ctx.gains as [FalskNode, FalskNode, FalskNode];
    const hard = tilstand({ pumpe: 90 });

    [NaN, Infinity].forEach((ødelagt, i) => {
      ctx.currentTime = 10 * i + 1;
      lyd.hendelse(HENDELSER.at(-1)!, hard);      // a fall in progress
      lyd.settDempet(true);
      expect(hoved.gain.mal).toBe(0);

      ctx.currentTime = ødelagt;
      const for_ = startet;
      expect(() => {
        lyd.settDempet(false);
        lyd.settVolum('effekter', 0.5 - i / 10);
        lyd.settVolum('musikk', 0.3 - i / 10);
        lyd.laasOpp();
        for (const h of HENDELSER) lyd.hendelse(h, hard);
        lyd.ramme!(0.016, hard);
        lyd.ramme!(0.016, null);
        dok.hidden = true;
        dok.lytter();
        dok.hidden = false;
        dok.lytter();
        vi.advanceTimersByTime(500);
      }).not.toThrow();
      expect(startet).toBe(for_);

      ctx.currentTime = 10 * i + 5;
      lyd.ramme!(0.016, hard);
      expect(startet, 'heartbeat is back').toBeGreaterThan(for_);
      expect(hoved.gain.mal).toBe(1);
      expect(effekter.gain.mal).toBeCloseTo((0.5 - i / 10) ** 2);
      expect(musikk.gain.mal).toBeCloseTo((0.3 - i / 10) ** 2);
      const etter = startet;
      lyd.hendelse(HENDELSER[2]!, hard);
      expect(startet).toBeGreaterThan(etter);
    });
    vi.useRealTimers();
  });

  it('starts over when the clock goes back', () => {
    const lyd = start();
    lyd.laasOpp();
    const hard = tilstand({ pumpe: 90 });
    laget[0]!.currentTime = 100;
    lyd.ramme!(0.016, hard);
    laget[0]!.currentTime = 1;
    const for_ = startet;
    lyd.ramme!(0.016, hard);
    expect(startet).toBeGreaterThan(for_);
  });

  it('builds again after the graph failed once', () => {
    let feil = true;
    class Skjor extends FalskContext {
      createDynamicsCompressor = () => {
        if (feil) throw new Error('nei');
        return node();
      };
    }
    const lyd = start();
    vi.stubGlobal('AudioContext', Skjor);
    expect(() => lyd.laasOpp()).not.toThrow();
    expect(laget[0]!.state).toBe('closed');
    feil = false;
    lyd.laasOpp();
    expect(laget).toHaveLength(2);
    lyd.hendelse(HENDELSER[0]!, tilstand());
    expect(startet).toBeGreaterThan(0);
  });

  it('swallows a context that throws on resume, suspend and close', () => {
    vi.useFakeTimers();
    const dok = dokument();
    vi.stubGlobal('document', dok);
    const lyd = start();
    lyd.laasOpp();
    const ctx = laget[0]!;
    const nei = () => { throw new Error('nei'); };
    Object.assign(ctx, { resume: nei, suspend: nei, close: nei, state: 'interrupted' });
    expect(() => {
      lyd.laasOpp();
      lyd.settDempet(true);
      vi.advanceTimersByTime(200);
      lyd.settDempet(false);
      dok.hidden = true;
      dok.lytter();
      dok.hidden = false;
      dok.lytter();
      lyd.avslutt!();
    }).not.toThrow();
    vi.useRealTimers();
  });
});

describe('levels follow the state', () => {
  it('stays finite for a state with broken numbers', () => {
    for (const o of [{ uvaerMin: 0 }, { minutter: NaN }, { moh: NaN }, { moh: Infinity }, { pumpe: Infinity }, { seksjon: NaN }]) {
      const n = niva(tilstand(o));
      expect(Object.values(n).every(Number.isFinite), `${Object.entries(o)} ${JSON.stringify(n)}`).toBe(true);
    }
  });
  it('adds heartbeat from pump 50, faster as it fills, and not on a ledge', () => {
    expect(niva(tilstand({ pumpe: 49 })).puls).toBe(0);
    const halv = niva(tilstand({ pumpe: 50 })).puls;
    expect(halv).toBeGreaterThan(niva(tilstand({ pumpe: 95 })).puls);
    expect(niva(tilstand({ pumpe: 80, fase: 'hylle' })).puls).toBe(0);
  });
  it('raises the wind with altitude and adds rain in the storm', () => {
    expect(niva(tilstand({ moh: 1800 })).vind).toBeGreaterThan(niva(tilstand({ moh: 600 })).vind);
    expect(niva(tilstand()).regn).toBe(0);
    expect(niva(tilstand({ vatt: true, minutter: 240 })).regn).toBeGreaterThan(0);
  });
  it('gives one music layer per section and only wind after a fall', () => {
    expect([0, 3, 5].map((seksjon) => niva(tilstand({ seksjon })).lag)).toEqual([1, 4, 6]);
    expect(niva(tilstand({ resultat: { utfall: 'falt' } as never })).lag).toBe(0);
  });
  it('plays in D with a raised fourth', () => {
    expect(skalatone(0)).toBeCloseTo(293.66, 2);
    expect(skalatone(3)).toBeCloseTo(293.66 * Math.SQRT2, 2);
    expect(skalatone(-7)).toBeCloseTo(146.83, 2);
  });
});
