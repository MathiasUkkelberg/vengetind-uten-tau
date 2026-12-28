// Runs the sound module against a stand-in AudioContext. Levels are measured in a real browser with demo.html.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Hendelse, Tilstand } from '../contracts';
import { niva } from './bakgrunn';
import { skalatone } from './graf';
import { lagLyd } from './index';

let startet = 0;
let laget: FalskContext[] = [];

/** Accepts every call a Web Audio node gets and counts started sources. */
function node(): unknown {
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
  return {
    gain: param(), frequency: param(), Q: param(), detune: param(), threshold: param(), knee: param(), ratio: param(),
    attack: param(), release: param(),
    connect: (til: unknown) => til,
    disconnect() {},
    start: () => { startet++; },
    stop() {},
  };
}

class FalskContext {
  currentTime = 0;
  sampleRate = 8000;
  state = 'suspended';
  destination = {};
  constructor() { laget.push(this); }
  createGain = node;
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

afterEach(() => vi.unstubAllGlobals());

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

describe('levels follow the state', () => {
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
