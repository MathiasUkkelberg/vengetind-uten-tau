// The 2D view: the skyline from the north, the route and a moving dot. It is the loading view, the `?visning=2d`
// game view and the fallback without WebGL. No three, no CSS file: it must work before anything else has loaded.
import { VARIGHET, type LagSilhuett, type Rektangel, type Tilstand } from '../contracts';
import { lesSyn, myk, type Syn } from './felles';

const NS = 'http://www.w3.org/2000/svg';
/** Far larger than any view, so sky and ground never end inside the container. */
const STOR = 20000;
let antall = 0;

function lag<K extends keyof SVGElementTagNameMap>(
  navn: K, attr: Record<string, string | number> = {}, forelder?: Element,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, navn);
  for (const [k, v] of Object.entries(attr)) el.setAttribute(k, String(v));
  forelder?.appendChild(el);
  return el;
}

/**
 * Low ground on both sides, however wide the container is: the outermost stretch of the skyline, mirrored back
 * and forth. Mirroring keeps the profile unbroken, and the summit is never repeated.
 */
export function flanker(fjell: string, bredde: number, hoyde: number): string[] {
  const punkter = [...fjell.matchAll(/[ML]\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/g)]
    .map((m) => [Number(m[1]), Number(m[2])] as const)
    .filter(([, y]) => y < hoyde);
  const UTE = 8000;
  const side = (kant: 0 | 1) => {
    const x0 = kant * bredde;
    const retning = kant ? 1 : -1;
    // Distance inwards from the edge, and height.
    const stykke = punkter
      .map(([x, y]) => [Math.abs(x - x0), y] as const)
      .filter(([a]) => a <= bredde * 0.17)
      .sort((a, b) => a[0] - b[0]);
    const lengde = stykke.at(-1)?.[0] ?? 0;
    if (lengde <= 0) return '';
    const ut: string[] = [`M${x0 - retning} ${hoyde}`, `L${x0 - retning} ${stykke[0]![1]}`];
    const fot = stykke[0]![1];
    for (let n = 0; n * lengde < UTE; n++) {
      // Every other piece is reversed, so the profile never breaks. It flattens out with distance.
      for (const [a, y] of n % 2 ? [...stykke].reverse() : stykke) {
        const d = n * lengde + (n % 2 ? lengde - a : a);
        const demp = Math.max(0.15, 1 - d / (lengde * 5));
        ut.push(`L${x0 + retning * d} ${fot + (y - fot) * demp}`);
      }
    }
    ut.push(`L${x0 + retning * (Math.ceil(UTE / lengde) * lengde)} ${hoyde}Z`);
    return ut.join('');
  };
  return [side(0), side(1)].filter(Boolean);
}

export const lagSilhuett: LagSilhuett = ({ element, skyline, redusertBevegelse }) => {
  const { bredde, hoyde, fjell, rygger, rute } = skyline;
  const id = `vut-silhuett-${++antall}`;
  const svg = lag('svg', { 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'xMidYMid meet' });
  svg.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block';

  const defs = lag('defs', {}, svg);
  const overgang = (navn: string, y1: number, y2: number, stopp: [number, string, number?][]) => {
    const g = lag('linearGradient', { id: `${id}-${navn}`, gradientUnits: 'userSpaceOnUse', x1: 0, x2: 0, y1, y2 }, defs);
    for (const [o, farge, a] of stopp) lag('stop', { offset: o, 'stop-color': farge, 'stop-opacity': a ?? 1 }, g);
  };
  overgang('himmel', 0, hoyde * 0.75, [[0, '#9db0c6'], [1, '#d3d6de']]);
  overgang('fjell', 0, hoyde, [[0.2, '#eef2f3'], [0.55, '#a9b0bb'], [1, '#5b616b']]);
  // Placed at the front of the clouds on every draw: clear there, dense further west.
  const vest = lag('linearGradient', { id: `${id}-vest`, gradientUnits: 'userSpaceOnUse', y1: 0, y2: 0 }, defs);
  for (const [o, a] of [[0, 0], [0.4, 0.7], [1, 0.95]]) {
    lag('stop', { offset: o!, 'stop-color': '#2f3742', 'stop-opacity': a! }, vest);
  }

  lag('rect', { x: -STOR, y: -STOR, width: 2 * STOR, height: 2 * STOR, fill: `url(#${id}-himmel)` }, svg);
  // West is to the right in the north view: the clouds come in from there, behind the mountain.
  const skyer = lag('rect', { x: bredde, y: -STOR, width: STOR, height: 2 * STOR, fill: `url(#${id}-vest)` }, svg);

  for (const d of [fjell, ...flanker(fjell, bredde, hoyde)]) lag('path', { d, fill: `url(#${id}-fjell)` }, svg);
  for (const d of rygger) {
    lag('path', {
      d, fill: 'none', stroke: '#23262b', 'stroke-opacity': 0.35, 'stroke-width': 1.5,
      'vector-effect': 'non-scaling-stroke',
    }, svg);
  }
  lag('rect', { x: -STOR, y: hoyde - 3, width: 2 * STOR, height: STOR, fill: '#5b616b' }, svg);
  const morke = lag('rect', { x: -STOR, y: -STOR, width: 2 * STOR, height: 2 * STOR, fill: '#23262b', opacity: 0 }, svg);

  const punktliste = (p: readonly (readonly [number, number])[]) => p.map(([x, y]) => `${x},${y}`).join(' ');
  const strek = (farge: string, w: number, extra: Record<string, string | number> = {}) =>
    lag('polyline', {
      fill: 'none', stroke: farge, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'vector-effect': 'non-scaling-stroke', ...extra,
    }, svg);
  strek('#23262b', 2, { points: punktliste(rute), 'stroke-opacity': 0.45, 'stroke-dasharray': '3 5' });
  const kant = strek('#23262b', 5, { 'stroke-opacity': 0.7 });
  const fylt = strek('#c9d63f', 3);
  const prikk = lag('circle', { fill: '#c9d63f', stroke: '#23262b', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }, svg);

  // Stays set after avslutt: a 3D canvas in the same container may depend on it.
  // Never on `.fjell`: its stylesheet may still be loading, and an inline value would then win over it.
  if (!element.classList.contains('fjell') && getComputedStyle(element).position === 'static') {
    element.style.position = 'relative';
  }
  element.appendChild(svg);

  const punkt = (i: number): [number, number] => {
    const n = rute.length - 1;
    const k = Math.max(0, Math.min(n - 1, Math.floor(i)));
    const [ax, ay] = rute[k]!;
    const [bx, by] = rute[k + 1]!;
    const f = Math.max(0, Math.min(1, i - k));
    return [ax + (bx - ax) * f, ay + (by - ay) * f];
  };

  let fri: Rektangel | undefined;
  let syn: Syn = lesSyn(null);
  let spill = false;
  let vist = 0;
  let fra = 0;
  let e = 1;
  let varighet: number = VARIGHET.flytt;
  let uvaer = 0;
  let nokkel = '';
  let storrelse = '';

  /** viewBox units so that the wanted part of the drawing lands in the free area; the rest is sky and ground. */
  function utsnitt(W: number, H: number): void {
    const r = fri && fri.bredde > 0 && fri.hoyde > 0 ? fri : { x: 0, y: 0, bredde: W, hoyde: H };
    // Short strip (keyboard open): follow the dot with the way ahead above it. Otherwise the whole mountain.
    const stripe = spill && r.hoyde < 220 && r.hoyde / r.bredde < 0.6;
    let cx = bredde * 0.55;
    let cy = hoyde * 0.55;
    let vis = bredde * 0.64;
    let visH = hoyde * 0.85;
    if (stripe) {
      const [px, py] = punkt(vist);
      const [fx, fy] = punkt(Math.min(300, vist + 35));
      vis = 190;
      visH = 100;
      cx = (px + fx) / 2;
      cy = Math.min(py - visH * 0.2, (py + fy) / 2);
    }
    const skala = Math.min(r.bredde / vis, r.hoyde / visH);
    const x = cx - (r.x + r.bredde / 2) / skala;
    // A tall container shows sky above the summit rather than blank ground below the mountain.
    const y = stripe ? cy - (r.y + r.hoyde / 2) / skala : Math.max(cy - (r.y + r.hoyde / 2) / skala, hoyde - H / skala);
    svg.setAttribute('viewBox', `${x} ${y} ${W / skala} ${H / skala}`);
    prikk.setAttribute('r', String(7 / skala));
  }

  function tegn(): void {
    const W = element.clientWidth || bredde;
    const H = element.clientHeight || hoyde;
    const hel = Math.floor(vist);
    const [x, y] = punkt(vist);
    const d = punktliste([...rute.slice(0, hel + 1), [x, y]]);
    fylt.setAttribute('points', d);
    kant.setAttribute('points', d);
    prikk.setAttribute('cx', String(x));
    prikk.setAttribute('cy', String(y));
    prikk.style.display = spill ? '' : 'none';
    const front = bredde * (1.15 - 1.3 * uvaer);
    skyer.setAttribute('x', String(front));
    vest.setAttribute('x1', String(front));
    vest.setAttribute('x2', String(front + bredde * 0.6));
    skyer.setAttribute('opacity', String(Math.min(1, uvaer * 1.6)));
    morke.setAttribute('opacity', String(uvaer * 0.28));
    utsnitt(W, H);
  }

  function oppdater(dt: number, t: Tilstand | null): void {
    const nytt = lesSyn(t);
    const snu = !spill || !t || (nytt.indeks < syn.indeks && nytt.utfall !== 'falt');
    if (nytt.indeks !== syn.indeks || snu) {
      fra = snu ? nytt.indeks : vist;
      if (snu) vist = nytt.indeks;
      varighet = redusertBevegelse ? 150 : nytt.utfall === 'falt' ? VARIGHET.fall : VARIGHET.flytt;
      e = snu ? 1 : 0;
    }
    syn = nytt;
    spill = t !== null;
    if (e < 1) {
      e = Math.min(1, e + (dt * 1000) / varighet);
      vist = fra + (syn.indeks - fra) * myk(e);
    }
    uvaer = redusertBevegelse ? syn.uvaer : uvaer + (syn.uvaer - uvaer) * Math.min(1, dt * 2 || 1);
    if (Math.abs(uvaer - syn.uvaer) < 0.005) uvaer = syn.uvaer;
    storrelse = `${element.clientWidth}x${element.clientHeight}`;
    const n = `${spill} ${vist.toFixed(2)} ${uvaer.toFixed(3)} ${storrelse} ${fri ? Object.values(fri).join() : ''}`;
    if (n !== nokkel) {
      nokkel = n;
      tegn();
    }
  }

  oppdater(0, null);

  let ferdig = false;
  return {
    hendelse() {},
    ramme(dt, t) {
      if (!ferdig) oppdater(dt, t);
    },
    settFriFlate(r) {
      fri = { ...r };
      nokkel = '';
      if (!ferdig) tegn();
    },
    avslutt() {
      if (ferdig) return;
      ferdig = true;
      svg.remove();
    },
  };
};
