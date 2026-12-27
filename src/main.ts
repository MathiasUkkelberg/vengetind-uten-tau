// Wiring, and the only requestAnimationFrame loop. Owner: ui.
import './styles/index.css';
import { lagApp } from './ui/app';
import { finn } from './ui/dom';

const app = lagApp(finn('.app'), new URLSearchParams(location.search));

/** The engine takes any dt; after a stall it must not dump seconds of pump on the player. */
const MAKS_DT = 0.25;
let forrige: number | undefined;

function ramme(ms: number): void {
  requestAnimationFrame(ramme);
  const dt = forrige === undefined ? 0 : Math.min(MAKS_DT, Math.max(0, (ms - forrige) / 1000));
  forrige = ms;
  app.ramme(dt);
}
requestAnimationFrame(ramme);
