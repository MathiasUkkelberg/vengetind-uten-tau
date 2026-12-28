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
  const holder = () => vert.klatrer.getObjectByName('figur')!;
  const synlige = () => holder().children.filter((o) => o.visible).map((o) => o.name);
  return { vert, lag, teller, kjor, bilde, holder, synlige };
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
    const { vert, kjor, teller, holder } = oppsett(true);
    kjor(0.5, ferdig('falt'));
    const rammer = teller.rammer;
    vert.klatrer.position.set(10, 500, -20);
    kjor(0.1, ferdig('falt'));
    expect(teller.rammer).toBeGreaterThan(rammer);
    const drive = holder().getObjectByName('snodrive')!;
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

const FIGURER = ['pal', 'bendik', 'sunniva', 'turid'] as const;

const medGlipp = (t: Tilstand, glipp: number): Tilstand => ({
  ...t, fase: 'svarer',
  logg: [{ sporsmalId: 'x', seksjon: t.seksjon, grep: 'jugg', kategori: 'fjell', glipp, avvist: [], byttet: false }],
});

/** The scene's camera, roughly: behind and a little above, looking at the climber. */
function seFra(o: ReturnType<typeof oppsett>, skala = 1) {
  const kam = o.vert.kamera as PerspectiveCamera;
  o.vert.klatrer.scale.setScalar(skala);
  kam.far = 100000;
  kam.position.set(0, 1 * skala, 8 * skala);
  kam.lookAt(0, 0.5 * skala, 0);
  kam.updateProjectionMatrix();
  return { ...o, flatt: () => Object.assign(o.vert, { terreng: { ...o.vert.terreng, plasser: undefined, hoyde: () => 0 } }) };
}

describe('the four climbers', () => {
  it('hangs, moves, falls and comes to rest as each of them', () => {
    for (const figur of FIGURER) {
      const t: Tilstand = { ...start, figur, fase: 'svarer' };
      const o = oppsett();
      o.kjor(0.2, t);
      expect(o.synlige(), figur).toEqual([`klatrer-${figur}`]);
      const hvile = o.bilde();
      o.lag.hendelse({ type: 'riktig' } as Hendelse, t);
      o.kjor(0.2, t);
      expect(o.bilde(), figur).not.toBe(hvile);
      const falt: Tilstand = { ...ferdig('falt'), figur };
      o.lag.hendelse(hendFerdig('falt'), falt);
      o.kjor(5, falt);
      expect(o.synlige().sort(), figur).toEqual([`klatrer-${figur}`, 'snodrive']);
      const rammer = o.teller.rammer;
      o.kjor(0.5, falt);
      expect(o.teller.rammer, figur).toBe(rammer);
      o.lag.avslutt();
      expect(o.vert.klatrer.children, figur).toHaveLength(0);
    }
  });

  it('swaps the model in the middle of a run', () => {
    const o = oppsett();
    o.kjor(0.2, start);
    o.kjor(0.2, { ...start, figur: 'bendik' });
    expect(o.holder().children.map((c) => c.name)).toEqual(['klatrer-bendik']);
  });

  it('turns the drift towards a camera that has swung to the side', () => {
    const o = oppsett(true);
    o.vert.kamera.position.set(10, 2, 10);
    o.kjor(0.2, ferdig('falt'));
    expect(o.holder().rotation.y).toBeCloseTo(Math.PI / 4, 2);
    o.kjor(0.2, start);
    expect(o.holder().rotation.y).toBe(0);
  });

  it('gets up again when a protest saves a fall, also before the fump', () => {
    const o = oppsett();
    o.kjor(0.2, start);
    o.lag.hendelse(hendFerdig('falt'), ferdig('falt'));
    o.kjor(0.8, ferdig('falt'));
    o.lag.hendelse({ type: 'protestGodtatt', tekst: 'x', reddet: true }, start);
    expect(o.synlige()).toEqual(['klatrer-pal']);
    o.kjor(0.1, start);
    const paaVeiOpp = o.bilde();
    o.kjor(2, start);
    expect(o.bilde()).not.toBe(paaVeiOpp);
    const rammer = o.teller.rammer;
    o.kjor(0.5, start);
    expect(o.teller.rammer).toBe(rammer);
  });
});

describe('Tante Turid', () => {
  const hylle: Tilstand = { ...start, fase: 'hylle', seksjon: 1 };
  const turid = (o: ReturnType<typeof oppsett>) =>
    o.vert.klatrer.getObjectByName('gjest-turid') ?? o.vert.verden.getObjectByName('gjest-turid');

  it('walks past on an odd ledge and is then gone', () => {
    const o = seFra(oppsett(), 60);
    o.kjor(2, hylle);
    expect(turid(o)!.visible).toBe(true);
    const x = turid(o)!.position.x;
    o.kjor(1, hylle);
    expect(turid(o)!.position.x).toBeGreaterThan(x);
    o.kjor(12, hylle);
    expect(turid(o)!.visible).toBe(false);
    const rammer = o.teller.rammer;
    o.kjor(0.5, hylle);
    expect(o.teller.rammer).toBe(rammer);
  });

  it('stands still with reduced motion', () => {
    const o = seFra(oppsett(true), 60);
    o.kjor(1, hylle);
    expect(turid(o)!.visible).toBe(true);
    const rammer = o.teller.rammer;
    o.kjor(1, hylle);
    expect(o.teller.rammer).toBe(rammer);
  });

  it('stands still on the summit while the climber is still on the way up', () => {
    const o = seFra(oppsett(), 30);
    o.kjor(0.1, ferdig('topp'));
    const foer = turid(o)!.position.toArray();
    o.vert.klatrer.position.set(200, 50, 10);
    o.kjor(0.5, ferdig('topp'));
    expect(turid(o)!.position.toArray()).toEqual(foer);
  });

  it('waits on the summit, but not for herself, and not on even ledges', () => {
    const o = seFra(oppsett());
    o.kjor(0.2, ferdig('topp'));
    expect(turid(o)!.visible).toBe(true);
    o.kjor(0.2, null);
    expect(turid(o)!.visible).toBe(false);
    for (const t of [{ ...ferdig('topp'), figur: 'turid' as const }, { ...hylle, figur: 'turid' as const }, { ...hylle, seksjon: 2 }]) {
      const egen = seFra(oppsett());
      egen.kjor(3, t);
      expect(turid(egen)).toBeUndefined();
    }
  });
});

describe('Geita Gunnvor', () => {
  const gunnvor = (o: ReturnType<typeof oppsett>) => o.vert.verden.children.find((c) => c.name === 'gunnvor');

  it('turns up after three slips on a hold, scaled with the climber, and leaves again', () => {
    const o = seFra(oppsett(), 60);
    o.flatt();
    o.kjor(0.2, medGlipp(start, 2));
    expect(gunnvor(o)).toBeUndefined();
    o.kjor(0.2, medGlipp(start, 3));
    expect(gunnvor(o)!.visible).toBe(true);
    expect(gunnvor(o)!.scale.x).toBeCloseTo(57);
    o.kjor(3, medGlipp(start, 3));
    const rammer = o.teller.rammer;
    o.kjor(0.5, medGlipp(start, 3));
    expect(o.teller.rammer).toBe(rammer);
    o.kjor(0.1, start);
    expect(gunnvor(o)!.visible).toBe(false);
  });

  it('takes a goat spot from the terrain when it is in the picture', () => {
    const o = seFra(oppsett(), 60);
    o.flatt();
    o.vert.verden.add(o.vert.klatrer);
    Object.assign(o.vert, { terreng: { ...o.vert.terreng, plasser: [{ hva: 'geit', seksjon: 1, x: 100, y: 0, moh: 60 }] } });
    o.kjor(0.2, medGlipp(start, 3));
    expect(gunnvor(o)!.position.toArray()).toEqual([100, 60, -0]);
  });

  it('looks down after a fall, once it has landed', () => {
    const o = seFra(oppsett(), 60);
    o.flatt();
    o.kjor(0.2, start);
    o.lag.hendelse(hendFerdig('falt'), ferdig('falt'));
    o.kjor(1.5, ferdig('falt'));
    expect(gunnvor(o)?.visible ?? false).toBe(false);
    o.kjor(2, ferdig('falt'));
    expect(gunnvor(o)!.visible).toBe(true);
    o.lag.avslutt();
    expect(o.vert.verden.children).not.toContain(gunnvor(o) ?? 'borte');
    expect(gunnvor(o)).toBeUndefined();
  });
});
