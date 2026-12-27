// Stub from Phase 0 (kvalitet). The owner replaces this file. Owner: terreng.
import type { Skyline } from '../contracts';

export const SKYLINE: Skyline = {
  bredde: 760,
  hoyde: 470,
  fjell: 'M0 470L0 330L300 230L330 240L400 120L520 220L760 320L760 470Z',
  rygger: [],
  rute: Array.from({ length: 301 }, (_, i) => [460 - (60 * i) / 300, 470 - (350 * i) / 300] as const),
};
