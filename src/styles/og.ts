// Draws the real 3D mountain behind the name, for the link preview. Not part of the game. Owner: design.
//   1. VUT_PORT=5185 npx vite
//   2. Screenshot /vengetind-uten-tau/src/styles/og.html at 1200x630 once `window.klar` is true.
//   3. Save as public/img/og.jpg, at most 200 kB.
// Re-shoot when the look of the scene changes.
import './index.css';
import { lagScene } from '../scene/index';
import { lastTerreng } from '../terrain';
import { t } from '../ui/tekst';

document.querySelector('.og em')!.textContent = t('start.undertekst');

const element = document.querySelector<HTMLElement>('.fjell')!;
const visning = await lagScene({
  element, terreng: await lastTerreng(), lag: [], redusertBevegelse: true, kvalitet: 'hoy',
});
// The mountain goes right of the name.
visning.settFriFlate({ x: 480, y: 40, bredde: 700, hoyde: 560 });
for (let i = 0; i < 60; i++) visning.ramme(0.05, null);
await document.fonts.ready;
requestAnimationFrame(() => {
  visning.ramme(0.05, null);
  Object.assign(window, { klar: true });
});
