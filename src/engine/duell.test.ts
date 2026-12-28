import { describe, expect, it } from 'vitest';
import type { DuellData } from '../contracts';
import { kodDuell, lesDuell } from './duell';
import { mulberry32 } from './rng';

const data: DuellData = { seed: 4294967295, dato: '2026-12-27', utfall: 'snudde', moh: 1488, stil: 640, figur: 'sunniva' };
/** A code with a correct check field, so only the value itself can be what's refused. */
const med = (endring: Partial<DuellData>) => lesDuell(kodDuell({ ...data, ...endring }));

describe('duel codes', () => {
  it('survives the round trip, URL-safe and short', () => {
    for (const d of [data, { ...data, seed: 0, utfall: 'topp', moh: 1852, stil: 3050, figur: 'turid' }] as DuellData[]) {
      const kode = kodDuell(d);
      expect(kode).toMatch(/^1-[0-9a-z-]+$/);
      expect(kode.length).toBeLessThanOrEqual(60);
      expect(encodeURIComponent(kode)).toBe(kode);
      expect(lesDuell(kode)).toStrictEqual(d);
    }
  });

  it('only accepts altitudes the ending can have', () => {
    const lovlig = (utfall: DuellData['utfall']) =>
      [526, 622, 883, 1223, 1488, 1662, 1852, 700, 0].filter((moh) => med({ utfall, moh, stil: 100 }));
    expect(lovlig('topp')).toEqual([1852]);
    expect(lovlig('snudde')).toEqual([622, 883, 1223, 1488, 1662]);
    expect(lovlig('falt')).toEqual([526, 622, 883, 1223]);
  });

  it('refuses impossible values', () => {
    expect(med({ stil: 100_000 })).toBeNull();
    expect(med({ stil: -5 })).toBeNull();
    expect(med({ stil: 1.5 })).toBeNull();
    expect(med({ dato: '1999-01-01' })).toBeNull();
    expect(med({ figur: 'gunnvor' as 'pal' })).toBeNull();
    expect(med({ utfall: 'fløy' as 'topp' })).toBeNull();
  });

  it('turns 200 and more corrupt codes into null, never an exception', () => {
    const god = kodDuell(data);
    const tegn = '0123456789abcdefghijklmnopqrstuvwxyz-.#<>% æ';
    const U = mulberry32(1);
    const trekk = () => tegn[Math.floor(U() * tegn.length)]!;
    const odelagte = [
      '', ' ', '1', '1-', '2' + god.slice(1), god + '0', god + '-', ' ' + god, god.toUpperCase(), god.replace('-', '-0'),
      '<script>alert(1)</script>', 'x'.repeat(5000), '1-' + 'z'.repeat(58), '1-zzzzzzz-zzzz-0-zzz-zzzz-0-zzzzzzz',
    ];
    // Every single changed character, every truncation, then random noise.
    for (let i = 0; i < god.length; i++) {
      let t = trekk();
      while (t === god[i]) t = trekk();
      odelagte.push(god.slice(0, i) + t + god.slice(i + 1), god.slice(0, i));
    }
    while (odelagte.length < 400) odelagte.push(Array.from({ length: Math.floor(U() * 70) }, trekk).join(''));
    expect(odelagte.length).toBeGreaterThanOrEqual(200);
    for (const kode of odelagte) expect(lesDuell(kode), kode).toBeNull();
    for (const annet of [undefined, null, 7, {}, []]) expect(lesDuell(annet as unknown as string)).toBeNull();
  });
});
