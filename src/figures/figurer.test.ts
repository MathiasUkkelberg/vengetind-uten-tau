import { Group, Mesh, PerspectiveCamera, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import type { Hendelse, Resultat, SceneVert, Tilstand, Utfall } from '../contracts';
import { lagMockMotor, lagMockTerreng } from '../mocks';
import { lagFigurer } from './index';

const start = lagMockMotor().start({
  modus: 'fritur', seed: 1, dato: '2026-12-27', figur: 'pal', sekk: [], roligTempo: false,
}).tilstand;

const ferdig = (utfall: Utfall): Tilstand => ({ ...start, fase: 'ferdig', resultat: { utfall } as Resultat });
const hendFerdig = (utfall: Utfall): Hendelse => ({ type: 'ferdig', resultat: { utfall } as Resultat });

function oppsett(rolig = false) {
  const teller = { rammer: 0 };
  const vert: SceneVert = {
    verden: new Group(),
    klatrer: new Group(),
    kamera: new PerspectiveCamera(),
    terreng: lagMockTerreng(),
    redusertBevegelse: rolig,
    kvalitet: 'lav',
    beOmRamme: () => void teller.rammer++,
  };
  const lag = lagFigurer(vert);
  const kjor = (sekunder: number, t: Tilstand | null) => {
    for (let i = 0; i < sekunder * 60; i++) lag.ramme(1 / 60, t);
  };
  /** Rotations and positions of everything under the anchor. */
  const bilde = () => {
    const ut: number[] = [];
    vert.klatrer.traverse((o) => ut.push(o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.z));
    return ut.map((v) => v.toFixed(4)).join();
  };
  const synlige = () => vert.klatrer.children.filter((o) => o.visible).map((o) => o.name);
  return { vert, lag, teller, kjor, bilde, synlige };
}

describe('figurer', () => {
  it('stops asking for frames when nothing moves', () => {
    for (const t of [null, start]) {
      const { teller, kjor } = oppsett();
      kjor(1, t);
      const for_ = teller.rammer;
      kjor(1, t);
      expect(teller.rammer).toBe(for_);
    }
  });

  it('shakes when pumped, but not with reduced motion', () => {
    const pumpet = { ...start, fase: 'svarer', pumpe: 90 } as Tilstand;
    const vanlig = oppsett();
    vanlig.kjor(1, pumpet);
    const a = vanlig.bilde();
    vanlig.kjor(0.05, pumpet);
    expect(vanlig.bilde()).not.toBe(a);

    const rolig = oppsett(true);
    rolig.kjor(1, pumpet);
    const b = rolig.bilde();
    const rammer = rolig.teller.rammer;
    rolig.kjor(0.5, pumpet);
    expect(rolig.bilde()).toBe(b);
    expect(rolig.teller.rammer).toBe(rammer);
  });

  it('animates every event and settles again', () => {
    const hendelser = [
      { type: 'riktig' }, { type: 'glipp' }, { type: 'byttet' }, { type: 'hvilte' },
    ] as Hendelse[];
    for (const h of hendelser) {
      const { lag, teller, kjor, bilde } = oppsett();
      kjor(1, start);
      const hvile = bilde();
      lag.hendelse(h, start);
      kjor(0.2, start);
      expect(bilde(), h.type).not.toBe(hvile);
      kjor(2, start);
      const rammer = teller.rammer;
      kjor(0.5, start);
      expect(teller.rammer, h.type).toBe(rammer);
    }
  });

  it('falls into a drift and ends with the climber popping up', () => {
    const { lag, kjor, synlige, teller } = oppsett();
    kjor(0.5, start);
    lag.hendelse(hendFerdig('falt'), ferdig('falt'));
    kjor(2.28, ferdig('falt'));
    expect(synlige()).toEqual(['snodrive']); // gone into the hole
    kjor(2, ferdig('falt'));
    expect(synlige().sort()).toEqual(['klatrer-pal', 'snodrive']);
    const rammer = teller.rammer;
    kjor(0.5, ferdig('falt'));
    expect(teller.rammer).toBe(rammer);
  });

  it('keeps the drift by the anchor when the scene moves it afterwards', () => {
    const { vert, kjor, teller } = oppsett(true);
    kjor(0.5, ferdig('falt'));
    const rammer = teller.rammer;
    vert.klatrer.position.set(10, 500, -20);
    kjor(0.1, ferdig('falt'));
    expect(teller.rammer).toBeGreaterThan(rammer);
    const drive = vert.klatrer.children.find((o) => o.name === 'snodrive')!;
    expect(drive.position.y).toBeGreaterThanOrEqual(-0.9);
    expect(drive.position.y).toBeLessThanOrEqual(0.2);
  });

  it('catches up from Tilstand alone, and clears the drift after a protest or new run', () => {
    const { lag, kjor, synlige } = oppsett();
    kjor(0.2, ferdig('falt'));
    expect(synlige().sort()).toEqual(['klatrer-pal', 'snodrive']);
    kjor(0.2, start);
    expect(synlige()).toEqual(['klatrer-pal']);
    lag.hendelse(hendFerdig('falt'), ferdig('falt'));
    lag.hendelse({ type: 'turStartet', figur: 'pal' }, start);
    kjor(0.2, start);
    expect(synlige()).toEqual(['klatrer-pal']);
  });

  it('reaches the same resting pose live and when loaded late', () => {
    for (const t of [{ ...start, fase: 'hylle' } as Tilstand, ferdig('topp'), ferdig('snudde')]) {
      const sent = oppsett();
      sent.kjor(0.1, t);
      const live = oppsett();
      live.kjor(0.5, start);
      live.kjor(3, t);
      const tall = (s: string) => s.split(',').map(Number);
      const a = tall(sent.bilde());
      tall(live.bilde()).forEach((v, i) => expect(v).toBeCloseTo(a[i]!, 1));
    }
  });

  it('disposes everything on avslutt', () => {
    const { vert, lag, kjor } = oppsett();
    lag.hendelse(hendFerdig('falt'), ferdig('falt'));
    kjor(0.2, ferdig('falt'));
    const alle = new Set<BufferGeometry>();
    vert.klatrer.traverse((o) => {
      if (o instanceof Mesh) alle.add(o.geometry as BufferGeometry);
    });
    let kastet = 0;
    for (const g of alle) g.addEventListener('dispose', () => kastet++);
    lag.avslutt();
    expect(alle.size).toBeGreaterThan(10);
    expect(kastet).toBe(alle.size);
    expect(vert.klatrer.children).toHaveLength(0);
  });
});
