import { Group, InstancedMesh, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import type { Hendelse, Kvalitet, Resultat, SceneVert, Tilstand } from '../contracts';
import { lagMockMotor, lagMockTerreng } from '../mocks';
import { lagEffekter, TAK } from './index';

const start = lagMockMotor().start({
  modus: 'fritur', seed: 1, dato: '2026-12-27', figur: 'bendik', sekk: ['kalk'], roligTempo: false,
}).tilstand;
const storm: Tilstand = { ...start, vatt: true };
const fallt: Tilstand = { ...start, fase: 'ferdig', resultat: { utfall: 'falt' } as Resultat };

const riktig = { type: 'riktig', friksjon: 5 } as Hendelse;
const fall = { type: 'ferdig', resultat: { utfall: 'falt' } } as Hendelse;
const kalk = { type: 'utstyrBrukt', utstyr: 'kalk' } as Hendelse;

function oppsett(rolig = false, kvalitet: Kvalitet = 'lav') {
  const teller = { rammer: 0 };
  const valg = { kvalitet };
  const vert: SceneVert = {
    verden: new Group(),
    klatrer: new Group(),
    kamera: new PerspectiveCamera(),
    terreng: lagMockTerreng(),
    redusertBevegelse: rolig,
    get kvalitet() {
      return valg.kvalitet;
    },
    beOmRamme: () => void teller.rammer++,
  };
  vert.klatrer.scale.setScalar(60);
  vert.kamera.position.set(0, 100, 500);
  const lag = lagEffekter(vert);
  const kjor = (sekunder: number, t: Tilstand | null) => {
    for (let i = 0; i < sekunder * 60; i++) lag.ramme(1 / 60, t);
  };
  const mesh = (navn: string) => vert.verden.getObjectByName(navn) as InstancedMesh;
  const antall = () => (mesh('fx-sverm')?.count ?? 0) + (mesh('fx-vaer')?.count ?? 0);
  return { vert, lag, teller, valg, kjor, mesh, antall };
}

describe('effekter', () => {
  it('bursts on every event, then goes quiet', () => {
    for (const h of [riktig, kalk, fall, { type: 'glipp', kostnad: 12 } as Hendelse]) {
      const o = oppsett();
      o.kjor(0.2, start);
      expect(o.teller.rammer).toBe(0);
      o.lag.hendelse(h, start);
      let mest = 0;
      for (let i = 0; i < 180; i++) {
        o.kjor(1 / 60, start);
        mest = Math.max(mest, o.antall());
      }
      expect(mest, h.type).toBeGreaterThan(5);
      o.kjor(3, start);
      expect(o.antall(), h.type).toBe(0);
      const rammer = o.teller.rammer;
      o.kjor(0.5, start);
      expect(o.teller.rammer, h.type).toBe(rammer);
    }
  });

  it('waits with the fump until the climber has landed', () => {
    const o = oppsett();
    o.lag.hendelse(fall, fallt);
    o.kjor(1.8, fallt);
    expect(o.antall()).toBe(0);
    o.kjor(0.4, fallt);
    expect(o.antall()).toBeGreaterThan(50);
  });

  it('never has more than 400 particles on lav, the drift chunks included', () => {
    const o = oppsett(false, 'hoy');
    const mas = () => {
      for (let i = 0; i < 20; i++) o.lag.hendelse(kalk, storm);
      o.lag.hendelse(fall, storm);
    };
    mas();
    o.kjor(0.4, storm);
    o.valg.kvalitet = 'lav';
    mas();
    let mest = 0;
    for (let i = 0; i < 300; i++) {
      o.kjor(1 / 60, storm);
      // Old bursts from 'hoy' have died within two seconds.
      if (i > 150) mest = Math.max(mest, o.antall());
    }
    mas();
    for (let i = 0; i < 150; i++) {
      o.kjor(1 / 60, storm);
      mest = Math.max(mest, o.antall());
    }
    expect(mest).toBeGreaterThan(150);
    expect(mest + 14).toBeLessThanOrEqual(400);
    expect(TAK.lav.sverm + TAK.lav.sno + TAK.lav.vind + 14).toBeLessThanOrEqual(400);
  });

  it('snows while it is wet, also for a resumed run, and rests on the result screen', () => {
    const o = oppsett();
    o.kjor(2, storm);
    expect(o.mesh('fx-vaer').count).toBe(TAK.lav.sno + TAK.lav.vind);
    const etterpaa: Tilstand = { ...fallt, vatt: true };
    o.kjor(14, etterpaa);
    const rammer = o.teller.rammer;
    o.kjor(0.5, etterpaa);
    expect(o.mesh('fx-vaer').visible).toBe(false);
    expect(o.teller.rammer).toBe(rammer);
    o.kjor(2, storm);
    o.kjor(0.1, null);
    expect(o.antall()).toBe(0);
  });

  it('clears the air on a protest that saves the run', () => {
    const o = oppsett();
    o.lag.hendelse(fall, fallt);
    o.kjor(0.5, fallt);
    o.lag.hendelse({ type: 'protestGodtatt', tekst: 'x', reddet: true }, start);
    o.kjor(3, start);
    expect(o.antall()).toBe(0);
  });

  it('does nothing at all with reduced motion', () => {
    const o = oppsett(true);
    for (const h of [riktig, kalk, fall]) o.lag.hendelse(h, storm);
    o.kjor(3, storm);
    expect(o.antall()).toBe(0);
    expect(o.teller.rammer).toBe(0);
  });

  it('leaves nothing behind', () => {
    const o = oppsett();
    let kastet = 0;
    for (const m of [o.mesh('fx-sverm'), o.mesh('fx-vaer')]) {
      m.addEventListener('dispose', () => kastet++);
      m.geometry.addEventListener('dispose', () => kastet++);
      (m.material as { addEventListener(t: 'dispose', f: () => void): void }).addEventListener('dispose', () => kastet++);
    }
    o.lag.hendelse(riktig, storm);
    o.kjor(1, storm);
    o.lag.avslutt();
    expect(kastet).toBe(6);
    expect(o.vert.verden.children).toHaveLength(0);
    const rammer = o.teller.rammer;
    o.kjor(0.5, storm);
    expect(o.teller.rammer).toBe(rammer);
  });
});
