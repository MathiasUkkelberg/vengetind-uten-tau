// Drives the game through the hooks in the contract only: data-handling, data-fase, data-sporsmal-id and friends.
// Never against visible wording. Valid answers come from the question files, looked up by id.
import { readFileSync, readdirSync } from 'node:fs';
import type { Page, TestInfo } from '@playwright/test';
import type { Fremgang, Sporsmal, Tilstand } from '../../src/contracts';
import type { Lagret } from '../../src/ui/lagring';
import { expect } from './fixtures';

const mappe = new URL('../../src/data/sporsmal/', import.meta.url);
const bank = new Map<string, Sporsmal>(
  readdirSync(mappe)
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => JSON.parse(readFileSync(new URL(f, mappe), 'utf8')) as Sporsmal[])
    .map((q) => [q.id, q]),
);

const screens = process.env.VUT_SCREENS ?? 'test-results/screens';
const prefix = process.env.VUT_URL ? 'live-' : '';
export const skud = (page: Page, info: TestInfo, navn: string) =>
  page.screenshot({ path: `${screens}/${prefix}${navn}-${info.project.name}.png` });

export const app = (page: Page) => page.locator('.app');
export const fase = (page: Page) => app(page).getAttribute('data-fase');
export const felt = (page: Page) => page.locator('.svarfelt');
export const knapp = (page: Page, handling: string) => page.locator(`[data-handling="${handling}"]`);
export const grep = (page: Page, indeks: number) => page.locator(`.grep[data-indeks="${indeks}"]`);
export const pumpe = async (page: Page) => Number(await page.locator('.hud-pumpe').getAttribute('aria-valuenow'));
export const sporsmalId = async (page: Page) =>
  (await page.locator('.sporsmal').getAttribute('data-sporsmal-id')) ?? '';

export async function aapne(page: Page, query = '', { rolig = true } = {}) {
  if (rolig) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`./?seed=1${query}`);
  await expect(app(page)).toHaveAttribute('data-fase', 'start');
  await expect(knapp(page, 'start')).toBeEnabled();
}

export async function start(page: Page, query = '', valg?: { rolig?: boolean }) {
  await aapne(page, query, valg);
  await knapp(page, 'start').click();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
}

export async function velg(page: Page, indeks: number) {
  await grep(page, indeks).click();
  await expect(app(page)).toHaveAttribute('data-fase', 'svarer');
}

export async function send(page: Page, tekst: string) {
  await felt(page).fill(tekst);
  await felt(page).press('Enter');
}

export class Klatrer {
  private brukt = new Map<string, number>();
  constructor(readonly page: Page) {}

  /** The next accepted answer for the open question that this run has not used. */
  async riktigSvar(): Promise<string> {
    await expect(this.page.locator('.sporsmal')).toHaveAttribute('data-sporsmal-id', /\S/);
    const id = await sporsmalId(this.page);
    const q = bank.get(id);
    if (!q) throw new Error(`question "${id}" is not in src/data/sporsmal`);
    const n = this.brukt.get(id) ?? 0;
    this.brukt.set(id, n + 1);
    const svar = q.svar[n % q.svar.length]!;
    return svar.s;
  }

  async svarRiktig() {
    const id = await sporsmalId(this.page);
    const tekst = await this.riktigSvar();
    await send(this.page, tekst);
    await expect(app(this.page), `"${tekst}" was not accepted on ${id}`).not.toHaveAttribute('data-fase', 'svarer');
  }

  /** Answers correctly until a ledge or the end. `velger` picks the hold size for move number n. */
  async tilHylle(velger: (n: number) => number = () => 0, mellom?: () => Promise<void>) {
    for (let n = 0; n < 12; n++) {
      if ((await fase(this.page)) !== 'velgGrep') return;
      await velg(this.page, velger(n));
      await mellom?.();
      await this.svarRiktig();
    }
    throw new Error('no ledge after 12 correct answers');
  }

  async videre() {
    await knapp(this.page, 'videre').click();
    await expect(app(this.page)).toHaveAttribute('data-fase', 'velgGrep');
  }
}

/** Wrong answers that no matcher should accept, all different (the same one twice is free). */
export const tull = (n: number) => `xqzv ${'q'.repeat(n + 1)}${n}`;

/**
 * Stops the pump that builds with time (the game believes the tab is in the background), so a test that answers wrong
 * until the fall gets there by slips alone, however slow the machine is.
 */
export const frysPumpetid = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  });

/** The altitude shown in the HUD. */
export const moh = (page: Page) => page.locator('.hud-moh span').first();

type Innhold = Lagret & { fremgang: Fremgang; dagens: { tilstand: Tilstand }; annen: { tilstand: Tilstand } };

/** What the game has stored on the device (`vut:v1`). */
export const lagret = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('vut:v1') ?? '{}') as Innhold);

/** Call before leaving a page: a navigation aborts fonts still loading, and the guard counts that as a failure. */
export async function rolet(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}

export async function lastPaaNytt(page: Page) {
  await rolet(page);
  await page.reload();
}

/** Opens without `?seed=`, which always starts a new run: resuming, Dagens tur and duels need this. */
export async function aapneFri(page: Page, hash = '') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // A URL that only differs in the hash would not load the page again.
  if (page.url() !== 'about:blank') await rolet(page);
  await page.goto('about:blank');
  await page.goto(`./?visning=2d${hash}`);
  await expect(app(page)).toHaveAttribute('data-fase', 'start');
  await expect(knapp(page, 'start').first()).toBeEnabled();
}

/** The main button on the start screen (dialogs have their own `start`). */
export const hovedknapp = (page: Page) => page.locator('[data-skjerm="start"] [data-handling="start"]');

/** From the first set of holds: up two ledges, then turn back. */
export async function snuPaaAndreHylle(klatrer: Klatrer) {
  await klatrer.tilHylle();
  await klatrer.videre();
  await klatrer.tilHylle((n) => n % 3);
  await knapp(klatrer.page, 'snu').click();
  await expect(app(klatrer.page)).toHaveAttribute('data-utfall', 'snudde');
}
