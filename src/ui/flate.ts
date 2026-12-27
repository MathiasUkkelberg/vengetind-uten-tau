// The one place that reads visualViewport (tests replace it), and the maths for the uncovered part of the mountain.
import type { Rektangel } from '../contracts';

export function folgFlate(app: HTMLElement, endret: () => void): void {
  const mal = () => {
    const vv = window.visualViewport;
    // Never taller than the window (a browser may report early or stale values), and pinch zoom is not a keyboard.
    const hoyde = vv ? Math.min(vv.height * (vv.scale || 1), window.innerHeight) : window.innerHeight;
    app.style.setProperty('--synlig-hoyde', `${Math.round(hoyde)}px`);
    app.style.setProperty('--synlig-topp', `${Math.round(vv?.offsetTop ?? 0)}px`);
    // iOS keeps innerHeight when the keyboard opens; a short visible area needs the compact layout anyway.
    app.dataset.tastatur = hoyde < 500 || window.innerHeight - hoyde > 150 ? 'oppe' : 'nede';
    endret();
  };
  window.visualViewport?.addEventListener('resize', mal);
  window.visualViewport?.addEventListener('scroll', mal);
  window.addEventListener('resize', mal);
  mal();
}

export interface Boks { left: number; top: number; right: number; bottom: number }

/**
 * The part of `beholder` not covered. `topp` and `bunn` cut from above and below. A `panel` cuts from below when it
 * is as wide as the mountain, otherwise from the side it sits on.
 */
export function friFlate(beholder: Boks, dekker: readonly { boks: Boks; side: 'topp' | 'bunn' | 'panel' }[]): Rektangel {
  let { left, top, right, bottom } = beholder;
  for (const { boks, side } of dekker) {
    const bredde = boks.right - boks.left;
    const overlapper = boks.left < right && boks.right > left && boks.top < bottom && boks.bottom > top;
    if (!overlapper || bredde <= 0 || boks.bottom <= boks.top) continue;
    if (side === 'topp') top = Math.min(bottom, boks.bottom);
    else if (side === 'bunn' || bredde >= 0.8 * (beholder.right - beholder.left)) bottom = Math.max(top, boks.top);
    else if (boks.left + boks.right > left + right) right = Math.max(left, boks.left);
    else left = Math.min(right, boks.right);
  }
  return { x: left - beholder.left, y: top - beholder.top, bredde: right - left, hoyde: bottom - top };
}
