// The mountain behind the interface: the 2D silhouette first, the 3D scene when (and if) it arrives.
import type { FjellVisning, LagSceneLag, Rektangel, Terreng } from '../contracts';
import { lagSilhuett } from '../scene/silhuett';
import { SKYLINE } from '../terrain/skyline';
import { trygtLag, type lagLyttere } from './lyttere';

export function lagFjell(
  app: HTMLElement,
  element: HTMLElement,
  lyttere: ReturnType<typeof lagLyttere>,
  redusertBevegelse: boolean,
) {
  // The static image in index.html: shown whenever neither view has anything of its own on screen.
  const reserve = element.querySelector('img');
  let visning: FjellVisning | undefined;
  let flate: Rektangel | undefined;

  const bruk = (ny: FjellVisning, vedFeil?: () => void) => {
    visning = ny;
    lyttere.legg(ny, vedFeil);
    if (flate) settFriFlate(flate);
  };

  const visReserve = () => {
    element.replaceChildren(...(reserve ? [reserve] : []));
  };

  function vis2d(): void {
    app.dataset.visning = '2d';
    element.replaceChildren();
    try {
      bruk(lagSilhuett({ element, skyline: SKYLINE, redusertBevegelse }), visReserve);
    } catch (feil) {
      console.warn('silhuett feilet', feil);
    }
    if (!element.firstElementChild) visReserve();
  }

  async function last3d(mock: (() => Promise<Terreng>) | undefined): Promise<boolean> {
    let gamle: Element[] | undefined;
    try {
      const [terrengModul, sceneModul, figurer, effekter] = await Promise.all([
        mock ? undefined : import('../terrain/index'),
        import('../scene/index'),
        import('../figures/index').catch(() => undefined),
        import('../fx/index').catch(() => undefined),
      ]);
      const terreng = await (mock ?? terrengModul!.lastTerreng)();
      const lag: LagSceneLag[] = [];
      if (figurer) lag.push(trygtLag(figurer.lagFigurer));
      if (effekter) lag.push(trygtLag(effekter.lagEffekter));
      gamle = [...element.children];
      const scene = await sceneModul.lagScene({ element, terreng, lag, redusertBevegelse, kvalitet: 'auto' });
      // The canvas covers the silhouette from now on: give the scene its free area first, then drop the drawing.
      const forrige = visning;
      app.dataset.visning = '3d';
      bruk(scene, vis2d);
      if (forrige) lyttere.fjern(forrige);
      for (const barn of gamle) barn.remove();
      return true;
    } catch (feil) {
      console.warn('3D er ikke tilgjengelig, beholder silhuetten', feil);
      // Whatever a half-started scene left behind (a canvas) goes away again.
      for (const barn of [...element.children]) if (gamle && !gamle.includes(barn)) barn.remove();
      return false;
    }
  }

  function settFriFlate(r: Rektangel): void {
    flate = r;
    try {
      visning?.settFriFlate(r);
    } catch (feil) {
      console.warn('settFriFlate feilet', feil);
    }
  }

  return { vis2d, last3d, settFriFlate };
}
