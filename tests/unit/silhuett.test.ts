import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const svg = readFileSync(new URL('../../public/img/silhuett-nord.svg', import.meta.url), 'utf8');
const whole = svg.match(/<path fill="[^"]+" d="([^"]+)"/)![1]!;
const points = [...whole.matchAll(/L([\d.]+) ([\d.]+)/g)].map((m) => ({ x: Number(m[1]) / 760, y: Number(m[2]) }));
const highest = (from: number, to: number) =>
  points.filter((p) => p.x >= from && p.x <= to).reduce((a, b) => (b.y < a.y ? b : a));

describe('north skyline from the Kartverket data', () => {
  it('has the sharp summit slightly right of centre', () => {
    const summit = highest(0, 1);
    expect(summit.x).toBeGreaterThan(0.5);
    expect(summit.x).toBeLessThan(0.56);
  });

  it('has the shoulder to the left and lower, so the view is not mirrored', () => {
    const shoulder = highest(0.36, 0.45);
    const opposite = highest(0.61, 0.66);
    expect(shoulder.y - highest(0, 1).y).toBeGreaterThan(40);
    expect(opposite.y).toBeLessThan(shoulder.y); // broken ridge stays high on the right
  });
});
