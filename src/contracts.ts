// Shared contract between all modules. Owner: advisor. Nobody else edits this file:
// need a change? Say so in your report and the orchestrator routes it.
//
// EXPORT PATHS (named exports only, extensionless imports). `lazy` = dynamic import from main.ts.
//   path                       owner            exports
//   src/engine/index.ts        motor            lagMotor, osloDato, dagensSeed, turNummer,
//                                               kodDuell, lesDuell, gyldigTilstand,
//                                               oppdaterFremgang, lesFremgang, gradIndeks      (Phase 2)
//   src/engine/bot.ts          motor            simuler, simulerSnu (check:balance only, never in the bundle)
//   src/data/balance.json      motor            shape: Balanse
//   src/data/bank.ts           motor            lagBank (pure, works in Node)
//   src/data/lastbank.ts       motor            lastBank (browser: fetches the question files)
//   src/data/lansering.ts      kvalitet         LANSERINGSDATO = 'YYYY-MM-DD' (daily trip number 1)
//   src/data/tekster.json      lyd-tekst        shape: Tekster
//   src/matching/index.ts      sporsmal-marin   matcher, normaliser
//   src/terrain/index.ts       terreng          lastTerreng                    (lazy)
//   src/terrain/skyline.ts     terreng          SKYLINE (generated, ≤ 15 kB, no fetch, no three)
//   src/scene/index.ts         scene            lagScene                       (lazy, imports three)
//   src/scene/silhuett.ts      scene            lagSilhuett (2D view: loading, no WebGL; no three)
//   src/figures/index.ts       figur            lagFigurer: LagSceneLag        (lazy)
//   src/fx/index.ts            figur            lagEffekter: LagSceneLag       (lazy)
//   src/audio/index.ts         lyd-tekst        lagLyd                         (lazy, before first tap)
//   src/styles/index.css       design           tokens, fonts and all components
//   src/styles/delebilde.ts    design           lagDelebilde                   (lazy)
//   src/ui/lagring.ts          ui               localStorage `vut:v1`, statistics (internal to ui)
//   src/ui/deling.ts           ui               share text (internal to ui)
//   src/main.ts                ui               wiring, the only requestAnimationFrame loop
//   src/mocks/                 kvalitet         lagMockMotor, lagMockTerreng, MOCK_BANK, spillAv

import type { Camera, Group } from 'three';

export type GrepType = 'jugg' | 'list' | 'mikro';
export type Kategori = 'fjell' | 'ski' | 'klatring' | 'trening' | 'marin' | 'norge' | 'natur';
export type Friksjon = 1 | 2 | 3 | 4 | 5;
export type Utstyr = 'kalk' | 'proteinshake' | 'formelsamling' | 'skifeller' | 'termos';
export type Figur = 'pal' | 'bendik' | 'sunniva' | 'turid';
export type Modus = 'dagens' | 'fritur' | 'duell';
export type Kvalitet = 'lav' | 'hoy';

// ---------- Facts everybody shares ----------
export interface Seksjon { id: number; navn: string; fraI: number; tilI: number; fraMoh: number; tilMoh: number }

/** From inputs/terrain/rute.json. The terrain tests assert that the two agree. */
export const SEKSJONER: readonly Seksjon[] = [
  { id: 0, navn: 'Anmarsjen', fraI: 0, tilI: 71, fraMoh: 526, tilMoh: 622 },
  { id: 1, navn: 'Gymbro-svaene', fraI: 71, tilI: 124, fraMoh: 622, tilMoh: 883 },
  { id: 2, navn: 'Marinpartiet', fraI: 124, tilI: 181, fraMoh: 883, tilMoh: 1223 },
  { id: 3, navn: 'Skulderpressen', fraI: 181, tilI: 243, fraMoh: 1223, tilMoh: 1488 },
  { id: 4, navn: 'Eggen', fraI: 243, tilI: 277, fraMoh: 1488, tilMoh: 1662 },
  { id: 5, navn: 'Toppstøtet', fraI: 277, tilI: 300, fraMoh: 1662, tilMoh: 1852 },
];
export const TOPP_MOH = 1852;
/** Game minute 0 is 05:00. */
export const START_KLOKKE_MIN = 5 * 60;

/** Altitude banked by turning back on the ledge at the end of `seksjon`. */
export const snuMoh = (seksjon: number): number => SEKSJONER[seksjon].tilMoh;
/** Altitude after a fall in `seksjon`: the ledge below the last one. 1 → 526, 2 → 622. You can't fall in 0. */
export const fallMoh = (seksjon: number): number => SEKSJONER[Math.max(0, seksjon - 1)].fraMoh;
/**
 * Phase 2 rule, replaces fallMoh: the section you land at the start of after a fall. `hyller` = balanse.fallHyller.
 * With 2: falls in 1–5 land at 526, 526, 622, 883, 1223. Use it for the text, `resultat.moh` and the picture alike.
 * fallMoh is removed when nobody imports it any more.
 */
export const fallSeksjon = (seksjon: number, hyller: number): number => Math.max(0, seksjon - hyller);
export const landingMoh = (seksjon: number, hyller: number): number => SEKSJONER[fallSeksjon(seksjon, hyller)].fraMoh;
/** Fractional index into the 301 route points, which are evenly spaced in distance. */
export const ruteIndeks = (seksjon: number, andel: number): number => {
  const s = SEKSJONER[seksjon];
  return s.fraI + (s.tilI - s.fraI) * Math.min(1, Math.max(0, andel));
};
/**
 * Local metres (x = east, y = north, moh) → Three.js: X = east, Y = moh, Z = −north. 1 unit = 1 metre, no exaggeration.
 * Seen from the north (camera at negative Z looking towards +Z) east is on the LEFT. A mirrored mountain is a bug.
 */
export const tilScene = (x: number, y: number, moh: number): [number, number, number] => [x, moh, -y];

/** Shared animation lengths in ms, so ui, scene, figures and sound land together. Reduced motion: at most 150. */
export const VARIGHET = { flytt: 700, glipp: 350, hylle: 900, fall: 2600, topp: 3000 } as const;

// ---------- Content ----------
export interface Svar { s: string; f: Friksjon; a?: string[] }
export interface Sporsmal {
  id: string;            // "marin-012", never reused
  kategori: Kategori;    // same as the file name
  grep: GrepType;
  tekst: string;         // max 70 characters
  svar: Svar[];
  feil?: string[];       // tempting wrong answers that must never fuzzy-match
  kilde: string;
  /**
   * 'YYYY-MM-DD', first/last day the question may be drawn. No `fra` = since launch.
   * After launch new questions get tomorrow's date and retired ones get `til` = today. That is the whole
   * "frozen list" mechanism: today's trip and old duel links never change.
   */
  fra?: string;
  til?: string;
}
export interface Bank {
  versjon: string;                                // short hash of ids, fra and til
  sporsmal: readonly Sporsmal[];
  hent(id: string): Sporsmal | undefined;
}
/** Pure. Validates unknown JSON and drops invalid questions (check:content is where they fail loudly). */
export type LagBank = (raa: readonly unknown[]) => Bank;
/** Rejects if any file fails: with a file missing, players would get different trips. ui shows a retry button. */
export type LastBank = () => Promise<Bank>;

export type MatchResultat =
  | { type: 'riktig' | 'nesten'; svar: Svar }     // nesten = typo accepted, show the correct spelling
  | { type: 'brukt' }
  | { type: 'feil' };
/** `brukt` holds the `Svar.s` values already used on this question in this run. Never throws, whatever the text. */
export type Matcher = (tekst: string, q: Sporsmal, brukt: ReadonlySet<string>) => MatchResultat;
/** The folded form used for comparing. The engine uses it to see that the same text was sent twice. */
export type Normaliser = (tekst: string) => string;

// ---------- Balance ----------
export interface GrepBalanse { steg: number; pumpPerSek: number; minutter: number; hvilBase: number; hvilPerFriksjon: number }
export interface Balanse {
  seksjonSteg: readonly number[];
  grep: Record<GrepType, GrepBalanse>;
  mikroFriksjonBonus: number; glippPump: number; byttGrepPump: number; maksPump: number; anmarsjMaksPump: number;
  hvil: { pump: number; minutter: number };
  uvaer: { tidligstMin: number; senestMin: number; pumpFaktor: number; friksjonTap: number };
  sekk: { antall: number; kalkPump: number };
  stil: { perFriksjonSteg: number; utenGlippSeksjon: number; mikroLinja: number; snu: number; topp: number; fallFaktor: number };
  roligTempoFaktor: number;
  /** One entry per section, multiplies pump per second: steeper higher up. Missing = 1. Slips and Bytt grep are not scaled. */
  seksjonPumpFaktor?: readonly number[];
  /** How many ledges a fall costs, see landingMoh. Missing = 1. */
  fallHyller?: number;
  /** Room a Protest leaves after reviving a fall: pump is at most maksPump − protestPusterom. Missing = 0, no cap. */
  protestPusterom?: number;
  /** One entry per section: relative chance of drawing each category. Missing = 1. */
  kategoriVekt?: readonly Partial<Record<Kategori, number>>[];
}

// ---------- Terrain ----------
export interface RutePunkt { x: number; y: number; moh: number; distanse: number; helning: number }
/**
 * What `terreng` hands to `scene`: plain typed arrays in memory. The file format in public/terrain/ is terreng's own
 * business. Triangles are counter-clockwise seen from above, so normals point up. Vertices are already in Three.js
 * axes (see tilScene). 'omland' has a hole where 'topp' lies, and the seam is closed with a skirt.
 */
export interface TerrengNett {
  navn: 'omland' | 'topp';
  posisjoner: Float32Array;     // xyz per vertex
  indekser: Uint32Array;
  helning: Uint8Array;          // degrees 0–90 per vertex
  ao: Uint8Array;               // 0 = dark, 255 = fully open, per vertex
  vann?: Uint8Array;            // 1 = lake or fjord, per vertex
}
/**
 * A spot beside the route, found in the height data. 'hylle' = flattest ground near the end of the section, room for two.
 * 'geit' = steep rock 30–120 m from the route and visible from the north, where only Gunnvor can stand.
 */
export interface Plass { hva: 'hylle' | 'geit'; seksjon: number; x: number; y: number; moh: number }
export interface Terreng {
  /** Phase 2: one 'hylle' for sections 0–4 and one 'geit' for sections 1–5. Missing in the mock: use posisjon(). */
  plasser?: readonly Plass[];
  seksjoner: readonly Seksjon[];
  punkter: readonly RutePunkt[];
  /** Position on the route by distance. seksjon 0–5, andel 0–1 within the section. Interpolates. */
  posisjon(seksjon: number, andel: number): RutePunkt;
  /**
   * Terrain height at local metres relative to the summit: bilinear, 5 m grid where it exists, clamped at the edges.
   * Place things in 3D with this. RutePunkt.moh is smoothed and ends at 1849. Text on screen always uses Tilstand.moh.
   */
  hoyde(x: number, y: number): number;
  /** Built on first call, then cached. 'lav' ≤ 150k triangles in total, 'hoy' ≤ 300k. */
  nett(kvalitet: Kvalitet): readonly TerrengNett[];
}
export type LastTerreng = () => Promise<Terreng>;

/** View from the north, same camera as inputs/terrain/preview_nord.png. East is left, so the shoulder is on the left. */
export interface Skyline {
  bredde: number; hoyde: number;                  // viewBox "0 0 bredde hoyde"
  fjell: string;                                  // closed SVG path of the silhouette
  rygger: readonly string[];                      // open paths for inner ridges (may be empty)
  rute: readonly (readonly [number, number])[];   // the 301 route points projected; index with ruteIndeks()
}

// ---------- Engine ----------
/**
 * An offer is always one jugg (0), one list (1) and one mikro (2), in that order.
 * It is keyed on (seed, dato, seksjon, steg, omkast).
 */
export interface GrepTilbud { indeks: 0 | 1 | 2; grep: GrepType; kategori: Kategori; sporsmalId: string }
export type Fase = 'velgGrep' | 'svarer' | 'hylle' | 'ferdig';
export type Utfall = 'topp' | 'snudde' | 'falt';

/** Created on VELG_GREP and updated in place (immutably): the last entry belongs to `aktivt` while fase is 'svarer'. */
export interface TakLogg {
  sporsmalId: string; seksjon: number; grep: GrepType; kategori: Kategori;
  svar?: string; friksjon?: Friksjon;             // set on a correct answer; friksjon is the effective value
  glipp: number;                                  // slips that cost something (not shake, not refunded)
  avvist: string[];                               // every rejected text, for the review list
  byttet: boolean;
}
export interface Protest { sporsmalId: string; svar: string }
export interface Resultat {
  utfall: Utfall; moh: number; stil: number;
  seksjon: number;                                // where the run ended
  tak: number;                                    // correct answers
  glipp: number;
  seed: number; dato: string; modus: Modus; turNr?: number; figur: Figur; roligTempo: boolean;
  vatt?: boolean;                                 // had the storm arrived when the run ended? Always set from Phase 2
  logg: TakLogg[]; protester: Protest[];
}
/**
 * Plain JSON, always: no Set, Map, Date, function or class. That is what makes reload and duels work.
 * An ending never changes `moh`, `stil`, `seksjon` or `steg` here. fallMoh, the halving, +100 and +500 exist only in
 * `resultat`, so PROTEST can resume after a fall by removing `resultat`.
 */
export interface Tilstand {
  modus: Modus; seed: number; dato: string; turNr?: number; figur: Figur; roligTempo: boolean;
  fase: Fase;
  /** On a ledge this is the section just finished. KLATRE_VIDERE adds one and sets steg to 0. */
  seksjon: number;
  steg: number;                                   // steps done in this section, never above seksjonSteg[seksjon]
  omkast: number;                                 // rerolls on this exact spot; back to 0 when steg or seksjon changes
  moh: number;                                    // integer, linear in steg between fraMoh and tilMoh
  pumpe: number;                                  // 0–100, fractional
  minutter: number;                               // game minutes since 05:00
  uvaerMin: number;                               // integer, from the seed
  vatt: boolean;                                  // minutter > uvaerMin
  tilbud: GrepTilbud[];
  aktivt?: GrepTilbud;                            // set while 'svarer', kept after a fall so PROTEST can resume
  sekk: Utstyr[];                                 // items not used yet
  proteinshakeAktiv: boolean;                     // the next slip costs nothing
  hint?: string;                                  // first letter from Formelsamling, for the open question
  harHvilt: boolean;                              // on this ledge
  harProtestert: boolean;
  /**
   * Last rejected answer on the open question. `pumpe` = what it really added after clamping (0 with the shake).
   * Cleared by a correct answer, BYTT_GREP, Skifeller, VELG_GREP and PROTEST. So a fall caused by Bytt can't be protested.
   */
  sisteGlipp?: { tekst: string; pumpe: number; brukteProteinshake: boolean };
  stil: number;
  logg: TakLogg[]; protester: Protest[]; resultat?: Resultat;
}

/**
 * Anything invalid in the current fase is a no-op: same tilstand reference, no events, never an exception.
 * VELG_GREP      velgGrep → svarer.
 * SVAR           svarer. Correct: pump falls by hvilBase + hvilPerFriksjon × friksjon, steps are added, minutes are
 *                charged, in that order. Empty text is a no-op. Text already used or rejected here gives 'brukt', free.
 * BYTT_GREP      svarer. +byttGrepPump, 0 minutes, omkast + 1.
 * BRUK           kalk: velgGrep/svarer · proteinshake: any time before 'ferdig' · formelsamling: svarer ·
 *                skifeller: svarer, BYTT_GREP for free · termos: hylle, −hvil.pump, 0 minutes, does not use up Hvil.
 *                An item that would do nothing (kalk at pump 0) is a no-op and stays in the pack.
 * PROTEST        svarer, or ferdig after a fall, while sisteGlipp is set and harProtestert is false.
 *                Gives back exactly sisteGlipp.pumpe (and the shake). After a fall the run resumes in 'svarer'; if pump
 *                would still be at maksPump after the refund, it is a no-op and the protest isn't spent.
 *                Otherwise a revived run also gets pump capped at maksPump − protestPusterom. No cap while still climbing.
 * HVIL/SNU/KLATRE_VIDERE  hylle.
 * TIKK           svarer only. dt in seconds, any size ≥ 0; the engine does not clamp it, ui does. Moves pump, never minutes.
 */
export type Handling =
  | { type: 'VELG_GREP'; indeks: 0 | 1 | 2 }
  | { type: 'SVAR'; tekst: string }
  | { type: 'BYTT_GREP' }
  | { type: 'BRUK'; utstyr: Utstyr }
  | { type: 'PROTEST' }
  | { type: 'HVIL' } | { type: 'KLATRE_VIDERE' } | { type: 'SNU' }
  | { type: 'TIKK'; dt: number };
/**
 * Order within one action: riktig → seksjonBonus → uvaerNaermerSeg/uvaerTraff → hylleNadd | grepVist | ferdig.
 * start() gives turStartet, then grepVist. ui also sends turStartet itself after resuming a saved run.
 */
export type Hendelse =
  | { type: 'turStartet'; figur: Figur }
  | { type: 'grepVist'; tilbud: GrepTilbud[] }
  | { type: 'grepValgt'; tilbud: GrepTilbud; sporsmal: Sporsmal }
  | {
      type: 'riktig'; tilbud: GrepTilbud; svar: Svar; nesten: boolean;
      friksjon: Friksjon;                         // effective: after Mikro bonus and storm penalty
      stil: number; steg: number;                 // steg = steps really moved (≤ the size of the hold)
      seksjon: number; fraAndel: number; tilAndel: number; fraMoh: number; tilMoh: number;
    }
  | { type: 'glipp'; tekst: string; kostnad: number; pumpe: number }   // kostnad 0 = the shake took it
  | { type: 'brukt'; tekst: string }
  | { type: 'byttet'; gratis: boolean }                                // followed by grepVist (or ferdig)
  | { type: 'pumpeTerskel'; niva: 50 | 80 | 95 }                       // upward crossings, only the highest per action
  | { type: 'utstyrBrukt'; utstyr: Utstyr; hint?: string }
  | { type: 'protestGodtatt'; tekst: string; reddet: boolean }         // reddet = the run resumed after a fall
  | { type: 'seksjonBonus'; bonus: 'utenGlipp' | 'mikroLinja'; stil: number }
  | { type: 'uvaerNaermerSeg'; minutterIgjen: number }                 // when 90, 60 and 30 minutes are passed
  | { type: 'uvaerTraff' }
  | { type: 'hylleNadd'; seksjon: number; moh: number }
  | { type: 'hvilte'; termos: boolean; pumpe: number }
  | { type: 'videre'; seksjon: number }                                // followed by grepVist
  | { type: 'ferdig'; resultat: Resultat };

export interface Oppsett {
  modus: Modus;
  seed: number;                                   // uint32
  dato: string;                                   // 'YYYY-MM-DD' in Oslo; a duel uses the date from the link
  turNr?: number;                                 // only for 'dagens'
  figur: Figur;
  sekk: readonly Utstyr[];                        // 0 to balanse.sekk.antall different items; extras are dropped
  roligTempo: boolean;
}
export interface Steg { tilstand: Tilstand; hendelser: Hendelse[] }
export interface Motor {
  start(oppsett: Oppsett): Steg;
  reduser(t: Tilstand, h: Handling): Steg;
}
export type LagMotor = (avh: { bank: Bank; matcher: Matcher; normaliser: Normaliser; balanse: Balanse }) => Motor;

/** One row of check:balance. summitRate is a fraction 0–1, not percent. */
export interface BalanseRad {
  profile: 'nybegynner' | 'middels' | 'god' | 'ekspert';
  strategy: 'bareJugg' | 'bareList' | 'bareMikro' | 'taktisk';
  runs: number; summitRate: number;
}
/** src/engine/bot.ts. Synchronous, `antall` runs per row, own seeded RNG. */
export type Simuler = (antall: number) => BalanseRad[];

/**
 * Is the ledge a real choice? For the ledge after `seksjon`: the share of visits (0–1) where turning back gives a
 * higher expected altitude than climbing on with the best later choices. Method and limits: ops/specs/phase-2.md.
 */
export interface SnuRad { profile: BalanseRad['profile']; seksjon: number; snuBest: number }
/** Also in src/engine/bot.ts. */
export type SimulerSnu = (antall: number) => SnuRad[];

/** 'YYYY-MM-DD' in Europe/Oslo for a given instant. ui passes Date.now(); the engine never reads the clock. */
export type OsloDato = (epokeMs: number) => string;
export type DagensSeed = (dato: string) => number;
/** Whole days since `lansering` + 1, never below 1. */
export type TurNummer = (dato: string, lansering: string) => number;

export interface DuellData { seed: number; dato: string; utfall: Utfall; moh: number; stil: number; figur: Figur }
/** Value for `#duell=…`, versioned and URL-safe. No names or free text in the link. */
export type KodDuell = (d: DuellData) => string;
/** Untrusted input. null for anything malformed or out of range, never an exception. */
export type LesDuell = (kode: string) => DuellData | null;
/** Checks a saved run. null = throw it away (corrupt, older format, or a question that no longer exists). */
export type GyldigTilstand = (raa: unknown, bank: Bank) => Tilstand | null;

// ---------- Progress (Phase 2, src/engine/fremgang.ts, pure; ui stores it) ----------
/** Order and ids as in tekster.json. Exact conditions: ops/specs/phase-2.md. */
export const PRESTASJONER = [
  'voksen', 'forste-topp', 'mikro-linja', 'urfjell', 'torrskodd', 'gode-klar', 'uten-glipp', 'snoengel', 'sjobein', 'inventar',
] as const;
export type PrestasjonId = (typeof PRESTASJONER)[number];
/** Plain JSON. A daily trip is counted once per `dato`; a second result for the same date changes nothing. */
export interface Fremgang {
  turer: number; topper: number; fall: number; snudd: number;
  snuddPaaRad: number;
  besteMoh: number; besteStil: number;
  /** Daily trips in a row. Exactly one missed day between two trips is forgiven, two or more start again at 1. */
  rekke: number;
  /** The last counted daily trip. The start screen compares `dato` with today. */
  sisteDagens?: { dato: string; turNr?: number; utfall: Utfall; moh: number; stil: number };
  prestasjoner: PrestasjonId[];
}
/** Never mutates. `nye` = achievements earned by this run, in PRESTASJONER order. */
export type OppdaterFremgang = (f: Fremgang, r: Resultat) => { fremgang: Fremgang; nye: PrestasjonId[]; rekord: boolean };
/** Untrusted input from localStorage. Anything malformed gives an empty Fremgang, never an exception. */
export type LesFremgang = (raa: unknown) => Fremgang;
/** Index 0–5 into Tekster.grader. */
export type GradIndeks = (f: Fremgang) => number;

// ---------- Listeners ----------
/** Tante Turid overtakes you on these ledges. ui picks her line and figur shows her from the same rule. */
export const turidPaaHylle = (seksjon: number, figur: Figur): boolean => figur !== 'turid' && seksjon % 2 === 1;
/** Gunnvor turns up when somebody keeps missing on the same hold, and looks down after a fall. */
export const gunnvorSer = (t: Tilstand): boolean =>
  t.resultat?.utfall === 'falt' || (t.fase === 'svarer' && (t.logg[t.logg.length - 1]?.glipp ?? 0) >= 3);
/**
 * Scene, figures, fx and audio all implement this and may all be missing. They must be able to catch up from
 * Tilstand alone, since they load while a run is already going. main.ts wraps every call in try/catch and drops a
 * listener that throws. `t` in ramme is null on the start screen.
 * A fall isn't always the end: `protestGodtatt` with reddet = true puts the climber back on the wall in 'svarer'.
 */
export interface Lytter {
  hendelse(h: Hendelse, t: Tilstand): void;
  ramme?(dt: number, t: Tilstand | null): void;
  avslutt?(): void;
}

// ---------- Mountain view (3D and 2D) ----------
export interface Rektangel { x: number; y: number; bredde: number; hoyde: number }
export interface FjellVisning extends Lytter {
  /** Called every frame by main.ts. Must return cheaply without drawing when nothing has changed. */
  ramme(dt: number, t: Tilstand | null): void;
  /** Part of the container (CSS px) not covered by HUD, panel or keyboard. Keep the climber and the way ahead in it. */
  settFriFlate(r: Rektangel): void;
  avslutt(): void;
}
export interface SceneOppsett {
  element: HTMLElement;                           // the .fjell container; the scene makes its own canvas in it
  terreng: Terreng;
  lag: readonly LagSceneLag[];                    // figures and fx; the scene creates and drives them
  redusertBevegelse: boolean;
  kvalitet: 'auto' | Kvalitet;
}
/** Resolves after the first drawn frame. Rejects without WebGL; ui then keeps the silhouette. */
export type LagScene = (o: SceneOppsett) => Promise<FjellVisning>;
export type LagSilhuett = (o: { element: HTMLElement; skyline: Skyline; redusertBevegelse: boolean }) => FjellVisning;

/** What the scene gives to figures and fx. */
export interface SceneVert {
  readonly verden: Group;                         // world space in metres (tilScene), for things on the mountain
  /**
   * Anchor for the climber, moved by the scene. Local space: origin at the feet, +Y up, +Z away from the rock, and
   * 1 unit = the climber's height. Build models 1 unit tall, facing −Z. The scene picks the scale (about 40 px on screen).
   */
  readonly klatrer: Group;
  readonly kamera: Camera;
  readonly terreng: Terreng;
  readonly redusertBevegelse: boolean;
  readonly kvalitet: Kvalitet;
  /** Rendering is on demand: call this in every frame where your layer still moves. */
  beOmRamme(): void;
}
/** The scene forwards hendelse, ramme (before it draws) and avslutt. Dispose your own geometry and materials. */
export interface SceneLag extends Lytter { ramme(dt: number, t: Tilstand | null): void; avslutt(): void }
export type LagSceneLag = (vert: SceneVert) => SceneLag;

// ---------- Sound ----------
export interface Lyd extends Lytter {
  /** Call synchronously inside a tap handler. Safe to call many times. */
  laasOpp(): void;
  settDempet(dempet: boolean): void;
  settVolum(hva: 'effekter' | 'musikk', volum: number): void;          // 0–1
}
export type LagLyd = () => Lyd;

// ---------- Sharing ----------
/** 1080×1350 PNG. */
export type LagDelebilde = (r: Resultat, skyline: Skyline) => Promise<Blob>;

// ---------- Text: src/data/tekster.json (lyd-tekst writes, ui shows) ----------
/** {name} marks values ui fills in. Phase 2 keys are in TEKST_NOKLER_2. */
export const TEKST_NOKLER = [
  // start
  'start.undertekst', 'start.klatre', 'start.advarsel', 'start.terrengdata', 'start.laster',
  // HUD. {moh} {min} {klokke} {pumpe}
  'hud.moh', 'hud.pumpe', 'hud.uvaerOm', 'hud.uvaerHer', 'hud.klokke',
  // holds
  'grep.jugg', 'grep.list', 'grep.mikro', 'grep.steg.1', 'grep.steg.2', 'grep.steg.3',
  'kategori.fjell', 'kategori.ski', 'kategori.klatring', 'kategori.trening', 'kategori.marin', 'kategori.norge', 'kategori.natur',
  // answering. {svar}
  'svar.etikett', 'svar.send', 'svar.byttGrep', 'svar.riktig', 'svar.nesten', 'svar.glipp', 'svar.brukt', 'svar.spenstig',
  'friksjon.1', 'friksjon.2', 'friksjon.3', 'friksjon.4', 'friksjon.5',
  // ledge. {navn} {moh} {snuMoh} {fallMoh} {min}
  'hylle.tittel', 'hylle.hvil', 'hylle.harHvilt', 'hylle.videre', 'hylle.snu', 'hylle.snuGir', 'hylle.fallGir', 'hylle.neste',
  // result. {moh} {stil} {tak} {glipp}
  'resultat.topp', 'resultat.snudde', 'resultat.falt', 'resultat.moh', 'resultat.stil', 'resultat.tak', 'resultat.glipp',
  'resultat.igjen', 'resultat.gjennomgang', 'resultat.dittSvar', 'resultat.ingenSvar', 'resultat.urfjell',
  // the only three hints in the first move
  'hint.velgGrep', 'hint.svar', 'hint.hylle',
  // pause and errors
  'pause.tittel', 'pause.fortsett', 'feil.lasting', 'feil.provIgjen', 'feil.uten3d',
] as const;
/** Required from Phase 2. A separate list, so the Phase 1 test keeps its meaning. */
export const TEKST_NOKLER_2 = [
  // start. {turNr} {moh}
  'start.dagens', 'start.dagensFerdig', 'start.klatreFritur', 'start.fortsett', 'start.duell', 'start.taDuell', 'start.duellUgyldig',
  'start.oppsett', 'start.statistikk', 'start.innstillinger', 'start.om',
  'lyd.knapp', 'dialog.lukk',
  // setup. {antall} {valgt}
  'oppsett.tittel', 'oppsett.tur', 'oppsett.klatrer', 'oppsett.sekk', 'oppsett.valgt', 'oppsett.laast', 'modus.dagens', 'modus.fritur',
  // climbing. {steg} {pumpe}
  'steg.tilHylla', 'steg.tilToppen', 'hud.trykk', 'hint.riktig', 'hint.sekk', 'navn.trygve', 'navn.turid',
  // pack. {navn} {pump} {hint}
  'sekk.bruk', 'sekk.brukt.kalk', 'sekk.brukt.proteinshake', 'sekk.brukt.formelsamling', 'sekk.brukt.skifeller', 'sekk.brukt.termos',
  // ledge. {navn} {nesteMoh} {prosent}
  'hylle.nesteGir', 'hylle.toppenGir', 'hylle.bratt', 'hylle.vatt', 'hylle.termos',
  // protest. {svar} {id} {sporsmal}
  'protest.knapp', 'protest.forklaring', 'protest.godtatt', 'protest.reddet', 'protest.heng', 'protest.meld',
  'protest.sakTittel', 'protest.sakTekst',
  // result. {navn} {dager} {moh}
  'resultat.sjeldnere', 'resultat.rekord', 'resultat.nyPrestasjon', 'resultat.rekke', 'resultat.fritur', 'resultat.tilStart',
  'duell.vant', 'duell.tapte', 'duell.likt', 'duell.utfordre',
  // sharing. {tur} {turNr} {moh} {utfall} {stil} {tak} {glipp}
  'del.knapp', 'del.kopier', 'del.kopiert', 'del.lagreBilde', 'del.feil', 'del.linje1', 'del.linje2', 'del.linje3',
  'del.tur.dagens', 'del.tur.fritur', 'del.tur.duell', 'del.utfall.topp', 'del.utfall.snudde', 'del.utfall.falt', 'del.rolig',
  // settings, Om, statistics
  'innstillinger.tittel', 'innstillinger.lyd', 'innstillinger.effekter', 'innstillinger.musikk', 'innstillinger.rolig',
  'innstillinger.roligForklaring',
  'om.tittel', 'om.kildekode', 'om.lisenser',
  'statistikk.tittel', 'statistikk.grad', 'statistikk.hoyest', 'statistikk.stil', 'statistikk.turer', 'statistikk.topper',
  'statistikk.rekke', 'statistikk.prestasjoner', 'statistikk.laast', 'statistikk.tomt',
] as const;
export type TekstNokkel = (typeof TEKST_NOKLER)[number] | (typeof TEKST_NOKLER_2)[number];

export const REPLIKK_NOKLER = [
  'start', 'grepValgt', 'riktigLav', 'riktigHoy', 'nesten', 'glipp', 'brukt', 'byttet', 'pumpe50', 'pumpe80', 'pumpe95',
  'hylle', 'hvilte', 'videre', 'uvaerNaermerSeg', 'uvaerTraff', 'marin', 'gunnvor', 'turid', 'topp', 'snudde', 'falt',
] as const;                                       // riktigLav = friksjon 1–3, riktigHoy = 4–5, marin = in Marinpartiet
export type ReplikkNokkel = (typeof REPLIKK_NOKLER)[number];
/** gunnvor never speaks: her lines are stage directions. `figur` limits a line to one climber. */
export interface Replikk { hvem: 'trygve' | 'turid' | 'gunnvor' | 'klatrer'; tekst: string; figur?: Figur }
export interface NavnOgTekst { navn: string; beskrivelse: string }
export interface Tekster {
  ui: Record<TekstNokkel, string>;
  replikker: Record<ReplikkNokkel, readonly Replikk[]>;
  // From Phase 2:
  utstyr: Record<Utstyr, NavnOgTekst>;
  figurer: Record<Figur, NavnOgTekst>;
  grader: readonly string[];                      // 6, see GradIndeks
  prestasjoner: readonly (NavnOgTekst & { id: PrestasjonId })[];
  om: readonly string[];                          // paragraphs in the Om dialog
}

// ---------- DOM (ui builds it, design styles it, kvalitet tests it) ----------
/** Markup skeleton: ops/specs/phase-1.md. ui sets no colours or sizes; design needs no extra elements. */
export const KLASSER = [
  'app', 'fjell', 'skjerm', 'tittel', 'undertekst', 'bunntekst',
  'hud', 'hud-moh', 'hud-pumpe', 'hud-pumpe-fyll', 'hud-uvaer',
  'panel', 'grep-rad', 'grep', 'grep-form', 'grep-navn', 'grep-steg', 'grep-kategori',
  'sporsmal', 'svarskjema', 'svarfelt', 'melding', 'replikk', 'hint', 'friksjon',
  'hylle', 'hylle-valg', 'hylle-innsats', 'resultat', 'resultat-moh', 'resultat-tall', 'resultat-liste', 'resultat-rad',
  'pause', 'knapp', 'kun-skjermleser',
  // Phase 2, markup in ops/specs/phase-2.md
  'start-tur', 'start-meny', 'lydknapp', 'dialog', 'dialog-innhold', 'valg', 'valg-tekst', 'figur-bilde', 'utstyr-ikon',
  'steg-igjen', 'sekk', 'sekk-ting', 'replikk-hvem', 'protest',
  'innsats-snu', 'innsats-fall', 'innsats-neste', 'innsats-info',
  'resultat-nytt', 'resultat-duell', 'resultat-deling', 'bryter', 'skyver', 'stat-tall', 'prestasjoner', 'prestasjon',
] as const;
export type Klasse = (typeof KLASSER)[number];

/** `<section class="skjerm" data-skjerm="…">`; exactly one is without `hidden`. */
export type SkjermNavn = 'start' | 'klatring' | 'hylle' | 'resultat';
/** `<dialog class="dialog" data-dialog="…">`, opened with showModal() from the start screen. Not a SkjermNavn. */
export type DialogNavn = 'oppsett' | 'statistikk' | 'innstillinger' | 'om';
/** `data-handling` on every control that does something. Playwright finds controls only through this. */
export type HandlingAttr =
  | 'start' | 'velg-grep' | 'svar' | 'bytt-grep' | 'hvil' | 'videre' | 'snu' | 'igjen' | 'fortsett' | 'prov-igjen' | 'lyd'
  // Phase 2. `bruk` carries data-utstyr, the velg-* ones data-modus, data-figur and data-utstyr
  | 'oppsett' | 'statistikk' | 'innstillinger' | 'om' | 'lukk' | 'velg-modus' | 'velg-figur' | 'velg-utstyr'
  | 'bruk' | 'protest' | 'meld-fra' | 'del' | 'kopier' | 'lagre-bilde' | 'utfordre' | 'til-start'
  | 'sett-rolig' | 'sett-effekter' | 'sett-musikk';
/**
 * State on `.app`, set by ui after every action:
 *   data-fase="start|velgGrep|svarer|hylle|ferdig" · data-seksjon="0–5" · data-vatt · data-pumpe="rolig|50|80|95"
 *   data-utfall="topp|snudde|falt" · data-tastatur="oppe|nede" · data-pause · data-visning="3d|2d"
 *   Phase 2: data-modus="dagens|fritur|duell" (also on the start screen: what the main button will start) · data-dempet
 * State on elements: .grep[data-grep][data-indeks] · .knapp[data-variant="primar|sekundar|stille"] · .friksjon[data-f="1–5"]
 *   .melding[data-type="riktig|nesten|glipp|brukt"] · .sporsmal[data-sporsmal-id] · .svarfelt[data-type="glipp"]
 * CSS variables on `.app`: --pumpe 0–1 · --uvaer 0–1 (1 = here) · --synlig-hoyde and --synlig-topp px (visualViewport
 *   height and offsetTop; iOS moves the visible area when the keyboard opens)
 * URL: #duell=<code> offers a duel · ?seed=<uint32> starts Fritur with that seed · ?visning=2d skips Three.js · ?mock uses src/mocks (dev only)
 */
export type AppAttr =
  | 'data-fase' | 'data-seksjon' | 'data-vatt' | 'data-pumpe' | 'data-utfall' | 'data-tastatur' | 'data-pause' | 'data-visning'
  | 'data-modus' | 'data-dempet';
