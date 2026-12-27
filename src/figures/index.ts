// The climber on SceneVert.klatrer. The resting pose follows Tilstand (so it can catch up mid-run);
// Hendelse starts the short animations on top. The scene moves the anchor (also down the route after a fall);
// this only moves the body, and puts the drift right by wherever the anchor ends up.
// Phase 1: always Pudder-Pål.
import { Vector3 } from 'three';
import { VARIGHET, type Hendelse, type LagSceneLag, type SceneVert, type Tilstand } from '../contracts';
import { HELNING, lagDrive, type Drive } from './drive';
import { MIDJE, lagPal } from './modell';
import {
  DRA, HENG, HVILE, OPPDUKKET, RIST, RISTHVILE, SLIPP, SNUDD, SPRELL, STREKK, TOPP,
  bland, blandet, kopi, speil, type Positur,
} from './positurer';

type Grunn = 'heng' | 'hvile' | 'topp' | 'snudd' | 'falt';
type Navn = 'strekk' | 'slipp' | 'rist' | 'risthvile' | 'jubel' | 'vink' | 'fall' | 'fikle';

const SEKUNDER: Record<Navn, number> = {
  strekk: VARIGHET.flytt / 1000,
  slipp: (VARIGHET.glipp + 200) / 1000,
  rist: 0.9,
  risthvile: 0.9,
  jubel: VARIGHET.topp / 1000,
  vink: VARIGHET.hylle / 1000,
  fall: VARIGHET.fall / 1000 + 0.2,
  fikle: 1.1,
};
const ROLIG_SEK = 0.14;
/** The body hangs this far out from the anchor, so limbs don't disappear into the rock. */
const UT = 0.12;

/** Seconds into the fall. The scene's anchor arrives at 80 % of VARIGHET.fall: that is the fump. */
const FALL = { slipper: 0.25, treff: (VARIGHET.fall * 0.8) / 1000, borte: 2.22, opp: 2.36 } as const;

const klem = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mykt = (v: number) => {
  const t = klem(v);
  return t * t * (3 - 2 * t);
};
/** Two sines that never line up: looks like trembling, is cheap and deterministic. */
const stoy = (t: number, fase: number) => Math.sin(t * 31 + fase) * 0.65 + Math.sin(t * 47 + fase * 2.3) * 0.35;

const grunnAv = (t: Tilstand | null): Grunn => {
  if (!t) return 'heng';
  if (t.fase === 'hylle') return 'hvile';
  if (t.fase !== 'ferdig') return 'heng';
  const u = t.resultat?.utfall;
  return u === 'topp' ? 'topp' : u === 'snudde' ? 'snudd' : u === 'falt' ? 'falt' : 'heng';
};

export const lagFigurer: LagSceneLag = (vert: SceneVert) => {
  const fig = lagPal();
  vert.klatrer.add(fig.gruppe);
  const rolig = vert.redusertBevegelse;

  const naa = kopi(HENG);
  const vist = kopi(HENG); // naa plus shake
  let grunn: Grunn = 'heng';
  let anim: { navn: Navn; t: number } | undefined;
  let venter: Navn | undefined;
  let hoyreHoyt = true;
  let klokke = 0;
  let stille = 0;
  let skitten = true;
  let forste = true;
  let iTur = false;
  let sistPumpe = 0;
  let dod = false;
  let drive: Drive | undefined;
  const fallTil = new Vector3(0.15, -0.7, 0.65);
  const anker = new Vector3();
  let ankerSkala = 0;

  const heng = () => (hoyreHoyt ? HENG : speil(HENG));
  const side = (p: Positur) => (hoyreHoyt ? p : speil(p));

  const start = (navn: Navn) => {
    anim = { navn, t: 0 };
    skitten = true;
    stille = 0;
    vert.beOmRamme();
  };

  const fjernDrive = () => {
    drive?.avslutt();
    drive = undefined;
    fig.gruppe.visible = true;
  };

  /** Puts the drift a little out from the anchor and just below, resting on the terrain under that spot. */
  const settFallmal = () => {
    if (!drive) {
      drive = lagDrive();
      vert.klatrer.add(drive.gruppe);
    }
    anker.copy(vert.klatrer.position);
    ankerSkala = vert.klatrer.scale.x;
    vert.klatrer.updateWorldMatrix(true, false);
    vert.verden.updateWorldMatrix(true, false);
    const p = vert.verden.worldToLocal(vert.klatrer.localToWorld(new Vector3(0, 0, fallTil.z)));
    const bakke = new Vector3(p.x, vert.terreng.hoyde(p.x, -p.z), p.z);
    const y = vert.klatrer.worldToLocal(vert.verden.localToWorld(bakke)).y;
    fallTil.y = Number.isFinite(y) ? klem(y + 0.68, -0.9, 0.2) : -0.7;
    drive.gruppe.position.copy(fallTil);
  };

  /** The whole fall as a function of time, so catching up is just "jump to the end". */
  const fallPositur = (t: number): { p: Positur; synlig: boolean; skala: number } => {
    const [x, y, z] = [fallTil.x, fallTil.y, fallTil.z];
    // Centre of the body, lying in the plate, expressed as a pose offset.
    const iHullet = kopi(SPRELL);
    iHullet.kropp = [x, y - MIDJE, z + 0.03, 0, -HELNING, 0];

    if (t < FALL.slipper) {
      const k = mykt(t / FALL.slipper);
      const p = blandet(side(SLIPP), SPRELL, k);
      p.kropp = [0, 0.14 * k, UT + 0.25 * k, 0, 0, 0.3 * (1 - k)];
      return { p, synlig: true, skala: 1 };
    }
    if (t < FALL.treff) {
      const k = (t - FALL.slipper) / (FALL.treff - FALL.slipper);
      const igjen = 1 - k;
      const p = kopi(SPRELL);
      // Windmilling arms and bicycling legs that calm down just in time to match the hole.
      p.armH[0] += Math.sin(t * 17) * 1.1 * igjen;
      p.armV[0] += Math.sin(t * 17 + 2.6) * 1.1 * igjen;
      p.beinH[1] = Math.sin(t * 14) * 0.9 * igjen;
      p.beinV[1] = -Math.sin(t * 14) * 0.9 * igjen;
      p.kropp = [
        x * k,
        0.14 + (y - MIDJE - 0.14) * k * k + 0.45 * Math.sin(Math.PI * k) * igjen,
        UT + 0.25 + (z + 0.03 - UT - 0.25) * mykt(k),
        0,
        -HELNING * mykt(k),
        Math.PI * 2 * mykt(k),
      ];
      return { p, synlig: true, skala: 1 };
    }
    if (t < FALL.borte) {
      const k = (t - FALL.treff) / (FALL.borte - FALL.treff);
      iHullet.kropp[1] -= Math.sin(HELNING) * 0.3 * k;
      iHullet.kropp[2] -= Math.cos(HELNING) * 0.3 * k;
      return { p: iHullet, synlig: true, skala: 1 - 0.3 * k };
    }
    const k = klem((t - FALL.opp) / 0.45);
    const p = kopi(OPPDUKKET);
    // Chest deep in the snow: head, shoulders and mittens above, the rest inside.
    const over = -0.3 * (1 - mykt(k)) + Math.sin(Math.PI * k) * 0.08;
    p.kropp = [x, y - MIDJE - 0.14 + over, z + 0.01, Math.PI, 0, 0];
    return { p, synlig: t >= FALL.opp, skala: 1 };
  };

  /** Target pose for this instant. `direkte` = use it as is, don't ease towards it. */
  const mal = (): { p: Positur; direkte: boolean } => {
    if (grunn === 'falt') {
      const t = anim?.navn === 'fall' && !rolig ? anim.t : SEKUNDER.fall;
      settFallmal();
      // The drift swells up just before he needs it.
      const svell = mykt((t - (FALL.treff - 0.6)) / 0.35);
      drive!.gruppe.visible = svell > 0;
      drive!.gruppe.scale.setScalar(Math.max(0.01, svell));
      const f = fallPositur(t);
      fig.gruppe.visible = f.synlig;
      fig.gruppe.scale.setScalar(f.skala);
      drive?.settApen(t >= FALL.treff);
      drive?.klumper(rolig ? -1 : t - FALL.treff);
      return { p: f.p, direkte: true };
    }
    const hvile = grunn === 'hvile' ? HVILE : grunn === 'topp' ? TOPP : grunn === 'snudd' ? SNUDD : heng();
    if (!anim || rolig) return { p: hvile, direkte: rolig };
    const k = anim.t / SEKUNDER[anim.navn];
    switch (anim.navn) {
      case 'strekk': {
        // Starts from the old pose (other hand high), reaches with the new hand, pulls, settles.
        const p = k < 0.35 ? side(STREKK) : k < 0.72 ? side(DRA) : heng();
        return { p, direkte: false };
      }
      case 'slipp':
        return { p: k < 0.6 ? side(SLIPP) : heng(), direkte: false };
      case 'rist': {
        const p = side(kopi(RIST));
        const lem = hoyreHoyt ? p.armV : p.armH;
        lem[0] += Math.sin(anim.t * 24) * 0.25;
        lem[2] += Math.sin(anim.t * 24 + 1.5) * 0.45;
        return { p, direkte: false };
      }
      case 'risthvile': {
        const p = kopi(RISTHVILE);
        p.armH[2] += Math.sin(anim.t * 24) * 0.45;
        p.armV[2] += Math.sin(anim.t * 24 + 2) * 0.45;
        return { p, direkte: false };
      }
      case 'jubel': {
        const p = kopi(TOPP);
        const slutt = 1 - mykt((k - 0.45) / 0.2);
        const hopp = Math.abs(Math.sin(anim.t * Math.PI * 2.2)) * slutt;
        p.kropp[1] += hopp * 0.18;
        p.armH[0] += hopp * 0.35;
        p.armV[0] += hopp * 0.35;
        p.beinH[0] += hopp * 0.3;
        p.beinV[0] += hopp * 0.3;
        return { p, direkte: false };
      }
      case 'vink': {
        const p = kopi(SNUDD);
        p.armH[2] += Math.sin(anim.t * 14) * 0.45;
        return { p, direkte: false };
      }
      case 'fikle': {
        // Idle: Pål pushes his hat back and looks around.
        const p = kopi(hvile);
        const b = Math.sin(Math.PI * k);
        const arm = hoyreHoyt ? p.armV : p.armH;
        arm[0] += 0.75 * b;
        arm[2] += 0.7 * b;
        p.rygg[3] += Math.sin(k * Math.PI * 2) * 0.25;
        return { p, direkte: false };
      }
      default:
        return { p: hvile, direkte: false };
    }
  };

  return {
    hendelse(h: Hendelse, t: Tilstand) {
      switch (h.type) {
        case 'turStartet':
          fjernDrive();
          anim = venter = undefined;
          hoyreHoyt = true;
          forste = true;
          break;
        case 'riktig':
          hoyreHoyt = !hoyreHoyt;
          start('strekk');
          break;
        case 'glipp':
          start('slipp');
          break;
        case 'byttet':
          start('rist');
          break;
        case 'pumpeTerskel':
          if (h.niva === 50 && !anim) start('rist');
          break;
        case 'hvilte':
          start('risthvile');
          break;
        case 'videre':
          anim = venter = undefined;
          break;
        case 'protestGodtatt':
          if (h.reddet) {
            fjernDrive();
            anim = venter = undefined;
          }
          break;
        case 'ferdig':
          if (h.resultat.utfall === 'falt') {
            grunn = 'falt';
            fjernDrive();
            venter = undefined;
            start('fall');
          } else {
            const navn: Navn = h.resultat.utfall === 'topp' ? 'jubel' : 'vink';
            // Let the last move finish first.
            if (anim?.navn === 'strekk') venter = navn;
            else start(navn);
          }
          break;
        default:
          break;
      }
      // A listener added late may only ever see events, so keep the base pose in step here too.
      if (t.fase !== 'ferdig') grunn = grunnAv(t);
      skitten = true;
      vert.beOmRamme();
    },

    ramme(dt: number, t: Tilstand | null) {
      if (dod) return;
      const d = klem(dt, 0, 0.1);
      klokke += d;
      const ny = grunnAv(t);
      if (ny !== grunn) {
        if (grunn === 'falt') {
          fjernDrive();
          anim = undefined;
        }
        grunn = ny;
        skitten = true;
      }
      if (grunn === 'falt' && (!anker.equals(vert.klatrer.position) || ankerSkala !== vert.klatrer.scale.x)) {
        skitten = true;
      }
      if (t === null && iTur) {
        // Back on the start screen.
        forste = true;
        hoyreHoyt = true;
        anim = venter = undefined;
        skitten = true;
      }

      iTur = t !== null;
      const henger = grunn === 'heng' && t !== null;
      const pumpe = henger ? t.pumpe : 0;
      const skjelv = rolig ? 0 : klem((pumpe - 30) / 65) ** 1.3;

      if (anim) {
        anim.t += d;
        if (anim.t >= (rolig ? ROLIG_SEK : SEKUNDER[anim.navn])) {
          anim = undefined;
          skitten = true;
          if (venter) {
            anim = { navn: venter, t: 0 };
            venter = undefined;
          }
        }
      } else if (!rolig && henger && skjelv === 0) {
        stille += d;
        if (stille > 6) {
          stille = 0;
          anim = { navn: 'fikle', t: 0 };
        }
      }

      // Nothing moving: cost nothing and ask for nothing. Without shake, pump still moves colour and posture.
      if (!skitten && !anim && skjelv === 0 && Math.abs(pumpe - sistPumpe) < 2) return;

      const { p, direkte } = mal();
      if (grunn !== 'falt') {
        fig.gruppe.visible = true;
        fig.gruppe.scale.setScalar(1);
      }
      const rest = bland(naa, naa, p, direkte || forste ? 1 : 1 - Math.exp(-d * 15));
      forste = false;
      skitten = rest > 0.003;

      bland(vist, naa, naa, 0);
      if (grunn !== 'falt') vist.kropp[2] += UT;
      // Tired arms sag: readable also without the shake.
      const slitt = klem((pumpe - 45) / 55);
      vist.kropp[1] -= 0.06 * slitt;
      vist.rygg[2] -= 0.45 * slitt;
      vist.armH[2] += 0.25 * slitt;
      vist.armV[2] += 0.25 * slitt;
      if (skjelv > 0) {
        vist.armH[0] += stoy(klokke, 0.3) * 0.11 * skjelv;
        vist.armV[0] += stoy(klokke, 2.1) * 0.11 * skjelv;
        vist.armH[2] += stoy(klokke, 4.0) * 0.34 * skjelv;
        vist.armV[2] += stoy(klokke, 5.7) * 0.34 * skjelv;
        vist.kropp[0] += stoy(klokke, 1.1) * 0.014 * skjelv;
        if (pumpe >= 80) vist.beinH[2] += stoy(klokke, 3.3) * 0.3 * skjelv; // sewing-machine leg
      }
      fig.settPositur(vist);
      fig.settPumpefarge(klem((pumpe - 45) / 50));
      sistPumpe = pumpe;
      vert.beOmRamme();
    },

    avslutt() {
      dod = true;
      fjernDrive();
      fig.avslutt();
    },
  };
};
