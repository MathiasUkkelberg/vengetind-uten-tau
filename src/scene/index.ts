// The 3D view. Loaded lazily by ui; rejects without WebGL, and ui then keeps the silhouette.
import { Group, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import {
  VARIGHET, type Hendelse, type Kvalitet, type LagScene, type Rektangel, type SceneLag, type SceneVert,
  type Tilstand,
} from '../contracts';
import { hopper, lesSyn, myk, type Syn } from './felles';
import { lagFjell, ytterkant, type Fjell } from './fjell3d';
import { lagHimmel } from './himmel';
import {
  bland, fallKamera, folgKamera, klatrerSted, lagBane, medPanel, naerhet, sidestill, startKamera,
  toppKamera, vidKamera,
  type Kamera, type Landskap, type Sete,
} from './kamera';
import { DEL, lagRute, type Rute } from './rute';
import { lagSkyhav, SKY_BOLGE } from './skyhav';

type Bilde = 'start' | 'folg' | 'vid' | 'fall' | 'topp';

/** One slow turn at the summit, then the picture stands still and nothing more is drawn. */
const RUNDT_SEK = 30;
/** The clouds come to rest this far below the top, after this long. */
const SKY_SYNK = 240;
const SKY_SEK = 7;

export const lagScene: LagScene = async ({ element, terreng, lag, redusertBevegelse, kvalitet }) => {
  // Ask for the context ourselves: three logs console.error when it can't get one.
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('scene: WebGL2 er ikke tilgjengelig');

  const opprydding: (() => void)[] = [];
  const rydd = () => {
    for (const f of opprydding.splice(0).reverse()) {
      try {
        f();
      } catch (e) {
        console.warn('scene: opprydding', e);
      }
    }
  };

  try {
    const telefon = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;
    let niva: Kvalitet = kvalitet === 'auto' ? (telefon ? 'lav' : 'hoy') : kvalitet;
    let maksPiksler = telefon || kvalitet === 'lav' ? 1.5 : 2;

    const renderer = new WebGLRenderer({ canvas, context: gl, antialias: true });
    opprydding.push(() => {
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    });
    canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block';
    canvas.setAttribute('aria-hidden', 'true');
    // Never on `.fjell`: its stylesheet may still be loading, and an inline value would then win over it.
    if (!element.classList.contains('fjell') && getComputedStyle(element).position === 'static') {
      element.style.position = 'relative';
    }

    const scene = new Scene();
    const verden = new Group();
    const klatrer = new Group();
    verden.add(klatrer);
    scene.add(verden);
    const kamera = new PerspectiveCamera(38, 1, 8, 45000);

    let nett = terreng.nett(niva);
    const himmel = lagHimmel(verden, ytterkant(nett));
    opprydding.push(() => himmel.avslutt());
    scene.add(himmel.dome);
    scene.fog = himmel.taake;
    let fjell: Fjell = lagFjell(nett, himmel);
    opprydding.push(() => fjell.avslutt());
    verden.add(fjell.gruppe);
    let rute: Rute = lagRute(terreng, nett);

    // Route: a faint line for the whole way, and a kartlav line with a dark edge that fills in.
    // All three are `transparent` so that renderOrder, not three's two passes, decides which is on top.
    const materialer = [
      new LineMaterial({ color: 0x23262b, linewidth: 2, transparent: true, opacity: 0.5, depthWrite: false }),
      new LineMaterial({ color: 0x23262b, linewidth: 6.5, transparent: true, depthWrite: false }),
      new LineMaterial({ color: 0xc9d63f, linewidth: 3.5, transparent: true, depthWrite: false }),
    ];
    let linjer: Line2[] = [];
    const lagLinjer = () => {
      for (const l of linjer) {
        l.geometry.dispose();
        l.removeFromParent();
      }
      const punkter = rute.punkter.flatMap(([x, y, z]) => [x, y + 4, z]);
      linjer = materialer.map((m, i) => {
        const g = new LineGeometry();
        g.setPositions(punkter);
        const l = new Line2(g, m);
        l.renderOrder = i + 1;
        l.frustumCulled = false;
        verden.add(l);
        return l;
      });
    };
    lagLinjer();
    opprydding.push(() => {
      for (const l of linjer) l.geometry.dispose();
      for (const m of materialer) m.dispose();
    });

    const landskap: Landskap = {
      bakke: (x, z) => terreng.hoyde(x, -z),
      rute: (i) => rute.ved(i),
      // A getter: the top moves a little when the quality drops and the route is laid again.
      get topp() {
        return rute.ved(300);
      },
    };
    const skyhav = lagSkyhav(verden, himmel);
    opprydding.push(() => skyhav.avslutt());
    let bane: Sete[] | undefined;
    const hentBane = () => (bane ??= lagBane(landskap));

    // ---------- State ----------
    let skitten = true;
    let ute = false; // avslutt has run
    let bredde = 0;
    let hoyde = 0;
    let fri: Rektangel | undefined;
    let syn: Syn = lesSyn(null);
    let spill = false;
    let bilde: Bilde = 'start';
    let vist = 0;
    let iFra = 0;
    let iE = 1;
    let iTid: number = VARIGHET.flytt;
    let kam: Kamera | undefined;
    let kamFra: Kamera | undefined;
    // The free rectangle as last drawn, and where its current glide began. It moves together with the camera.
    let rVist: Rektangel | undefined;
    let rFra: Rektangel | undefined;
    let kE = 1;
    let kTid = 0;
    let fallFra = 0;
    let rundt = 0;
    let synk = 0; // 0–1: how far the clouds have sunk at the summit
    let uvaer = 0;
    let lysMoh = syn.moh;
    let lysTegnet = '';
    let malNokkel = '';
    let mal: Kamera | undefined;
    let forrigeTegnet = false;
    let tregt = 0;

    const vert: SceneVert = {
      verden, klatrer, kamera, terreng, redusertBevegelse,
      get kvalitet() {
        return niva;
      },
      beOmRamme() {
        skitten = true;
      },
    };

    const lagene: (SceneLag | undefined)[] = [];
    /** A layer that throws is dropped: the mountain must survive a broken climber. */
    const hver = (f: (l: SceneLag) => void) => {
      lagene.forEach((l, i) => {
        if (!l) return;
        try {
          f(l);
        } catch (e) {
          console.warn('scene: et lag feilet og er koblet fra', e);
          lagene[i] = undefined;
        }
      });
    };
    opprydding.push(() => hver((l) => l.avslutt()));
    for (const lagLaget of lag) {
      try {
        lagene.push(lagLaget(vert));
      } catch (e) {
        console.warn('scene: et lag kunne ikke lages', e);
      }
    }

    const observator = typeof ResizeObserver === 'function' ? new ResizeObserver(() => (skitten = true)) : undefined;
    observator?.observe(element);
    opprydding.push(() => observator?.disconnect());
    const tapt = (e: Event) => e.preventDefault();
    const tilbake = () => (skitten = true);
    canvas.addEventListener('webglcontextlost', tapt);
    canvas.addEventListener('webglcontextrestored', tilbake);
    opprydding.push(() => {
      canvas.removeEventListener('webglcontextlost', tapt);
      canvas.removeEventListener('webglcontextrestored', tilbake);
    });

    const flate = (): Rektangel =>
      fri && fri.bredde >= 40 && fri.hoyde >= 40 ? fri : { x: 0, y: 0, bredde: bredde || 1, hoyde: hoyde || 1 };

    function bildeFor(s: Syn, t: Tilstand | null): Bilde {
      if (!t) return 'start';
      if (s.utfall === 'topp') return 'topp';
      if (s.utfall === 'falt') return 'fall';
      if (s.utfall === 'snudde' || s.paHylle) return 'vid';
      return 'folg';
    }

    /** The panel is docked beside the mountain rather than under it. */
    const tilSiden = (): boolean => fri !== undefined && fri.x + fri.bredde < bredde - 200;

    function malFor(aspekt: number, naer: number): Kamera {
      const side = tilSiden();
      if (bilde === 'topp') {
        const k = toppKamera(landskap, hentBane(), rundt);
        return side ? sidestill(k, landskap.topp, [], aspekt, 0.3, 0.5) : k;
      }
      const i = bilde === 'start' ? 0 : bilde === 'fall' ? fallFra : vist;
      const n = `${bilde} ${aspekt.toFixed(3)} ${naer.toFixed(2)} ${side} ${i.toFixed(2)}`;
      if (n !== malNokkel || !mal) {
        malNokkel = n;
        mal =
          bilde === 'start' ? startKamera(aspekt)
          : bilde === 'fall' ? fallKamera(landskap, hentBane(), fallFra, syn.indeks, aspekt, naer)
          : bilde === 'vid' ? medLedge(vidKamera(landskap, hentBane(), syn.indeks, aspekt, naer), aspekt, side)
          : medPanel(folgKamera(landskap, hentBane(), vist, aspekt), landskap, vist, aspekt, side);
      }
      return mal;
    }

    /** Docked panel: the climber sits towards it on the ledge too. Under a panel the wide shot is framed already. */
    const medLedge = (k: Kamera, aspekt: number, side: boolean): Kamera =>
      side ? medPanel(k, landskap, syn.indeks, aspekt, true) : k;

    /** Glide from where the camera is now. */
    function overgang(ms: number): void {
      if (redusertBevegelse || !kam) {
        kE = 1;
        return;
      }
      kamFra = kam;
      rFra = rVist;
      kE = 0;
      kTid = ms;
    }

    function folgMed(dt: number, t: Tilstand | null): void {
      const nytt = lesSyn(t);
      const nyttBilde = bildeFor(nytt, t);
      // A new run, a run loaded half way, or a Protest that undid a fall: no climbing through the mountain.
      const snu = !t || hopper(syn, nytt, spill);
      if (Math.abs(nytt.indeks - syn.indeks) > 0.001 || (snu && nytt.indeks !== vist)) {
        if (snu) {
          vist = nytt.indeks;
          iE = 1;
        } else {
          iFra = vist;
          iE = 0;
          iTid = redusertBevegelse ? 150 : nytt.utfall === 'falt' ? VARIGHET.fall * 0.8 : VARIGHET.flytt;
        }
        skitten = true;
      }
      if (nyttBilde !== bilde) {
        if (nyttBilde === 'fall') fallFra = vist;
        if (nyttBilde === 'topp') {
          rundt = 0;
          synk = redusertBevegelse ? 1 : 0;
        }
        overgang(
          nyttBilde === 'fall' ? VARIGHET.fall
          : nyttBilde === 'topp' ? VARIGHET.topp
          : nyttBilde === 'vid' || bilde === 'vid' ? VARIGHET.hylle
          : bilde === 'start' ? 1300 : VARIGHET.flytt,
        );
        bilde = nyttBilde;
        skitten = true;
      }
      syn = nytt;
      spill = t !== null;

      if (iE < 1) {
        iE = Math.min(1, iE + (dt * 1000) / iTid);
        const e = syn.utfall === 'falt' ? iE * iE : myk(iE);
        vist = iFra + (syn.indeks - iFra) * e;
        skitten = true;
      }
      if (kE < 1) {
        kE = Math.min(1, kE + (dt * 1000) / kTid);
        skitten = true;
      }
      if (bilde === 'topp' && synk < 1) {
        synk = Math.min(1, synk + dt / SKY_SEK);
        skitten = true;
      }
      if (bilde === 'topp' && !redusertBevegelse && kE >= 1 && rundt < Math.PI * 2) {
        rundt = Math.min(Math.PI * 2, rundt + (dt * Math.PI * 2) / RUNDT_SEK);
        skitten = true;
      }
      const e = redusertBevegelse ? 1 : Math.min(1, dt * 1.6);
      if (Math.abs(syn.uvaer - uvaer) > 0.001 || Math.abs(syn.moh - lysMoh) > 0.5) {
        uvaer += (syn.uvaer - uvaer) * (snu ? 1 : e);
        lysMoh += (syn.moh - lysMoh) * (snu ? 1 : e);
        skitten = true;
      } else {
        uvaer = syn.uvaer;
        lysMoh = syn.moh;
      }
    }

    function plasserKlatrer(k: Kamera, r: Rektangel): void {
      klatrer.visible = bilde !== 'start';
      const sted = klatrerSted(landskap, vist, k, r.hoyde);
      klatrer.scale.setScalar(sted.skala);
      klatrer.rotation.y = sted.dreining;
      klatrer.position.set(sted.x, sted.y, sted.z);
    }

    function still(): void {
      const tilFlate = flate();
      const goal = malFor(tilFlate.bredde / tilFlate.hoyde, naerhet(tilFlate.hoyde));
      let k = kE < 1 && kamFra ? bland(kamFra, goal, myk(kE)) : goal;
      // The field of view belongs to a rectangle, so the two have to change at the same pace.
      let r = tilFlate;
      if (kE < 1 && rFra) {
        const e = myk(kE);
        const m = (a: number, b: number) => a + (b - a) * e;
        r = {
          x: m(rFra.x, r.x), y: m(rFra.y, r.y),
          bredde: m(rFra.bredde, r.bredde), hoyde: m(rFra.hoyde, r.hoyde),
        };
      }
      rVist = r;
      // Never inside rock, also half way between two shots.
      const gulv = landskap.bakke(k.x, k.z) + 40;
      if (k.y < gulv) k = { ...k, y: gulv };
      kam = k;
      kamera.position.set(k.x, k.y, k.z);
      kamera.lookAt(
        k.x + Math.sin(k.retning) * Math.cos(k.stigning) * 100,
        k.y + Math.sin(k.stigning) * 100,
        k.z + Math.cos(k.retning) * Math.cos(k.stigning) * 100,
      );
      kamera.fov = (2 * Math.atan(k.tanV) * 180) / Math.PI;
      // The field of view applies to the free rectangle; the rest of the canvas shows what lies around it.
      kamera.setViewOffset(r.bredde, r.hoyde, -r.x + k.skyv * r.bredde, -r.y, bredde, hoyde);
      himmel.dome.position.copy(kamera.position);
      plasserKlatrer(k, r);
      if (bilde === 'topp') {
        // Appears at once below the top, then drops away. Never up to the climber or the camera.
        const fra = landskap.topp[1] - SKY_BOLGE - 6;
        const dekke = redusertBevegelse ? 1 : Math.min(1, synk * 8);
        skyhav.sett(fra - (SKY_SYNK - SKY_BOLGE - 6) * myk(synk), dekke);
      } else {
        skyhav.sett(0, 0);
      }
    }

    function fyllLinje(): void {
      const n = Math.round(vist * DEL);
      for (const l of linjer.slice(1)) {
        l.visible = n > 0 && bilde !== 'start';
        (l.geometry as LineGeometry).instanceCount = n;
      }
    }

    function senkKvalitet(): void {
      tregt = 0;
      if (maksPiksler > 1) {
        maksPiksler = 1;
      } else if (niva === 'hoy') {
        niva = 'lav';
        nett = terreng.nett(niva);
        fjell.avslutt();
        fjell = lagFjell(nett, himmel);
        verden.add(fjell.gruppe);
        rute = lagRute(terreng, nett);
        lagLinjer();
        malNokkel = '';
      }
      skitten = true;
    }

    function tegn(): void {
      const W = element.clientWidth;
      const H = element.clientHeight;
      if (W < 1 || H < 1) return;
      const piksler = Math.min(window.devicePixelRatio || 1, maksPiksler);
      if (W !== bredde || H !== hoyde || renderer.getPixelRatio() !== piksler) {
        bredde = W;
        hoyde = H;
        renderer.setPixelRatio(piksler);
        renderer.setSize(W, H, false);
        for (const m of materialer) m.resolution.set(W, H);
        skitten = true;
      }
      // On the summit the sky opens again as the clouds go down.
      const paHimmelen = bilde === 'topp' ? uvaer * (1 - 0.65 * myk(synk)) : uvaer;
      const lys = `${lysMoh.toFixed(0)} ${paHimmelen.toFixed(3)}`;
      if (lys !== lysTegnet) {
        lysTegnet = lys;
        himmel.sett(lysMoh, paHimmelen);
      }
      if (skitten) still();
    }

    function ramme(dt: number, t: Tilstand | null): void {
      if (ute) return;
      const d = Math.min(0.25, Math.max(0, dt));
      folgMed(d, t);
      tegn();
      hver((l) => l.ramme(d, t));
      if (!skitten || !bredde) {
        forrigeTegnet = false;
        return;
      }
      fyllLinje();
      renderer.render(scene, kamera);
      skitten = false;
      // Only frames drawn back to back say anything about speed.
      if (kvalitet === 'auto' && forrigeTegnet && !document.hidden) {
        tregt = dt > 0.034 ? tregt + d : Math.max(0, tregt - d);
        if (tregt > 2) senkKvalitet();
      }
      forrigeTegnet = true;
    }

    element.appendChild(canvas);
    ramme(0, null);
    // Choose the camera seats while the start screen is up, not on the first tap.
    const forbered = setTimeout(hentBane, 250);
    opprydding.push(() => clearTimeout(forbered));

    if (import.meta.env.DEV) {
      Object.assign(canvas, {
        vutInfo: () => ({
          geometrier: renderer.info.memory.geometries,
          teksturer: renderer.info.memory.textures,
          trekanter: renderer.info.render.triangles,
          bilder: renderer.info.render.frame,
          klaring: kam ? kam.y - landskap.bakke(kam.x, kam.z) : 0,
          niva,
          piksler: renderer.getPixelRatio(),
        }),
      });
    }

    return {
      hendelse(h: Hendelse, t: Tilstand) {
        if (ute) return;
        skitten = true;
        hver((l) => l.hendelse(h, t));
      },
      ramme,
      settFriFlate(r: Rektangel) {
        if (ute) return;
        if (fri && r.x === fri.x && r.y === fri.y && r.bredde === fri.bredde && r.hoyde === fri.hoyde) return;
        // The keyboard opening or closing, or a panel changing size: glide from what is on screen now.
        if (fri && spill) overgang(kE < 1 ? Math.min(400, Math.max(250, (1 - kE) * kTid)) : 250);
        fri = { ...r };
        skitten = true;
      },
      avslutt() {
        if (ute) return;
        ute = true;
        rydd();
      },
    };
  } catch (e) {
    rydd();
    throw e;
  }
};
