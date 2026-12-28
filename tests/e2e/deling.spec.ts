// Sharing and duels. The share sheet and the clipboard are stubs that record what the game hands them.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { Klatrer, aapneFri, app, hovedknapp, knapp, lagret, sporsmalId, start, velg } from './hjelper';

const view = '&visning=2d';

interface Delt {
  delt: { text: string; filer: { type: string; size: number }[] }[];
  kopiert: string[];
  feil?: string;
}
declare global {
  interface Window {
    __d: Delt;
  }
}

const stubb = (page: Page) =>
  page.addInitScript(() => {
    window.__d = { delt: [], kopiert: [] };
    const sett = (navn: string, value: unknown) => Object.defineProperty(navigator, navn, { configurable: true, value });
    sett('canShare', () => true);
    sett('share', (data: ShareData) => {
      window.__d.delt.push({ text: data.text ?? '', filer: (data.files ?? []).map((f) => ({ type: f.type, size: f.size })) });
      return window.__d.feil ? Promise.reject(new DOMException('nei', window.__d.feil)) : Promise.resolve();
    });
    sett('clipboard', { writeText: async (t: string) => void window.__d.kopiert.push(t) });
  });

const delt = (page: Page) => page.evaluate(() => window.__d);

/** A finished Fritur on seed 1, on the result screen. Returns the id of the first question. */
async function ferdigTur(page: Page): Promise<string> {
  await stubb(page);
  await start(page, view);
  const klatrer = new Klatrer(page);
  await velg(page, 0);
  const id = await sporsmalId(page);
  await klatrer.svarRiktig();
  await klatrer.videre();
  await klatrer.tilHylle((n) => n % 3);
  await knapp(page, 'snu').click();
  await expect(app(page)).toHaveAttribute('data-utfall', 'snudde');
  return id;
}

test('@deling shares spoiler-free text and a picture, or copies it', async ({ page }) => {
  await ferdigTur(page);
  await expect(knapp(page, 'lagre-bilde')).toBeVisible({ timeout: 15_000 });
  await knapp(page, 'del').dblclick();
  const d = await delt(page);
  expect(d.delt).toHaveLength(1);
  const { text, filer } = d.delt[0]!;
  expect(filer).toHaveLength(1);
  expect(filer[0]!.type).toBe('image/png');
  expect(filer[0]!.size).toBeGreaterThan(10_000);
  const linjer = text.split('\n');
  expect(linjer[0]).toContain('VENGETIND UTEN TAU');
  expect(linjer[1]).toContain('883 moh');
  expect(linjer.at(-1)).toMatch(/^https?:\/\/[^#?]+\/vengetind-uten-tau\/$/);
  expect(linjer).toHaveLength(4);
  for (const rad of await page.locator('.resultat-rad').all()) {
    expect(text, 'a question in the share text is a spoiler').not.toContain(await rad.locator('p').first().innerText());
  }

  await knapp(page, 'kopier').click();
  expect((await delt(page)).kopiert).toEqual([text]);

  // Closing the share sheet does nothing; a refusal falls back to copying.
  await page.evaluate(() => (window.__d.feil = 'AbortError'));
  await knapp(page, 'del').click();
  await expect.poll(async () => (await delt(page)).delt.length).toBe(2);
  expect((await delt(page)).kopiert).toHaveLength(1);
  await page.evaluate(() => (window.__d.feil = 'NotAllowedError'));
  await knapp(page, 'del').click();
  await expect.poll(async () => (await delt(page)).kopiert.length).toBe(2);

  const [nedlasting] = await Promise.all([page.waitForEvent('download'), knapp(page, 'lagre-bilde').click()]);
  expect(nedlasting.suggestedFilename()).toBe('vengetind-uten-tau.png');
});

test('@duell a challenge link gives the same mountain and a verdict', async ({ page }) => {
  const id = await ferdigTur(page);
  await knapp(page, 'utfordre').click();
  const tekst = (await delt(page)).delt.at(-1)!.text;
  const kode = tekst.match(/#duell=(\S+)$/)?.[1];
  expect(kode, `no duel link in ${tekst}`).toBeTruthy();
  expect(kode!.length).toBeLessThanOrEqual(60);

  await aapneFri(page, `#duell=${kode}`);
  await expect(app(page)).toHaveAttribute('data-modus', 'duell');
  await expect(page.locator('.start-tur')).toContainText('883');
  await hovedknapp(page).click();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  expect(new URL(page.url()).hash, 'the link is used up').toBe('');
  expect((await lagret(page)).annen.tilstand).toMatchObject({ modus: 'duell', seed: 1 });
  await velg(page, 0);
  expect(await sporsmalId(page), 'same seed, same first question').toBe(id);
  const klatrer = new Klatrer(page);
  await klatrer.svarRiktig();
  await klatrer.videre();
  await klatrer.tilHylle();
  await knapp(page, 'snu').click();
  await expect(page.locator('.resultat-duell')).toContainText('883');
});

test('@duell a tampered link is refused, and the game goes on', async ({ page }) => {
  page.on('dialog', (d) => {
    throw new Error(`injected script ran: ${d.message()}`);
  });
  await ferdigTur(page);
  await knapp(page, 'utfordre').click();
  const ekte = (await delt(page)).delt.at(-1)!.text.match(/#duell=(\S+)$/)![1]!;
  const deler = ekte.split('-');
  deler[5] = (parseInt(deler[5]!, 36) + 1).toString(36); // one more stil, without a new check field
  for (const kode of [deler.join('-'), 'x', '', 'A'.repeat(5000), '<img src=x onerror=alert(1)>', '%E0%A4%A']) {
    await aapneFri(page, `#duell=${kode}`);
    await expect(app(page), kode.slice(0, 40)).not.toHaveAttribute('data-modus', 'duell');
    await expect(page.locator('.start-tur')).not.toBeEmpty();
    expect(await page.locator('img[src="x"]').count()).toBe(0);
    const bredde = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(bredde).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
  await hovedknapp(page).click();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
});

test('@duell a link opened during a run waits for the start screen', async ({ page }) => {
  await ferdigTur(page);
  await knapp(page, 'utfordre').click();
  const kode = (await delt(page)).delt.at(-1)!.text.match(/#duell=(\S+)$/)![1]!;
  await aapneFri(page); // ?seed= would beat the duel link
  await hovedknapp(page).click();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  await page.evaluate((k) => (location.hash = `duell=${k}`), kode);
  await velg(page, 0);
  await expect(app(page)).not.toHaveAttribute('data-modus', 'duell');
  const klatrer = new Klatrer(page);
  await klatrer.svarRiktig();
  await klatrer.videre();
  await klatrer.tilHylle();
  await knapp(page, 'snu').click();
  await knapp(page, 'til-start').click();
  await expect(app(page)).toHaveAttribute('data-modus', 'duell');
});
