// The five items and Protest (phase-2.md, criterion 4), and the double taps a phone gives them.
import type { Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import type { Tilstand } from '../../src/contracts';
import { expect, test } from './fixtures';
import {
  Klatrer, aapneFri, app, felt, frysPumpetid, grep, hovedknapp, knapp, lagret, lastPaaNytt, moh, pumpe, send, skud,
  sporsmalId, start, tull, velg,
} from './hjelper';

const view = '&visning=2d';
const ting = (page: Page, u: string) => page.locator(`.sekk-ting[data-utstyr="${u}"]`);
const glipp = (page: Page) => page.locator('.melding[data-type="glipp"]');

const mappe = new URL('../../src/data/sporsmal/', import.meta.url);
const svarene = new Map<string, string[]>(
  readdirSync(mappe)
    .flatMap((f) => JSON.parse(readFileSync(new URL(f, mappe), 'utf8')) as { id: string; svar: { s: string }[] }[])
    .map((q) => [q.id, q.svar.map((s) => s.s)]),
);

/** Chooses the two items in the setup dialog and starts a Fritur from there. */
async function medSekk(page: Page, valg: [string, string]) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`./?seed=1${view}`);
  await expect(knapp(page, 'start')).toBeEnabled();
  await knapp(page, 'oppsett').click();
  const dialog = page.locator('[data-dialog="oppsett"]');
  const boks = (u: string) => dialog.locator(`input[data-utstyr="${u}"]`);
  for (const u of ['kalk', 'proteinshake']) await boks(u).uncheck();
  for (const u of valg) await boks(u).check();
  await expect(boks('kalk'), 'two items is all the pack takes').toBeDisabled();
  await dialog.locator('[data-modus="fritur"]').check();
  await dialog.locator('[data-handling="start"]').click();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  expect((await lagret(page)).sekk).toEqual(valg);
}

for (const fra of ['the start screen', 'the setup dialog']) {
  test(`@misbruk a double tap on Klatre in ${fra} does not open a hold`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`./?seed=1${view}`);
    await expect(knapp(page, 'start')).toBeEnabled();
    const dialog = fra === 'the setup dialog';
    if (dialog) await knapp(page, 'oppsett').click();
    await page.locator(`${dialog ? '[data-dialog="oppsett"]' : '[data-skjerm="start"]'} [data-handling="start"]`).dblclick();
    await expect(app(page)).toHaveAttribute('data-fase', /velgGrep|svarer/);
    await expect(app(page), 'the second tap picked a hold').toHaveAttribute('data-fase', 'velgGrep', { timeout: 1000 });
  });
}

test('@sekk kalk takes pump off once, even on a double tap', async ({ page }) => {
  await start(page, view);
  await expect(ting(page, 'kalk')).toHaveAttribute('aria-disabled', 'true'); // nothing to take off yet
  await velg(page, 0);
  for (let n = 0; n < 4; n++) await send(page, tull(n));
  await expect.poll(() => pumpe(page)).toBeGreaterThanOrEqual(40);
  await ting(page, 'kalk').dblclick();
  await expect.poll(() => pumpe(page)).toBeLessThanOrEqual(22);
  expect(await pumpe(page), 'used once, not twice').toBeGreaterThanOrEqual(15);
  await expect(ting(page, 'kalk')).toBeHidden();
  await expect(ting(page, 'proteinshake'), 'the double tap must not reach the next item').not.toHaveAttribute('aria-pressed', 'true');
});

test('@sekk the protein shake pays for one slip', async ({ page }) => {
  await start(page, view);
  await velg(page, 0);
  await ting(page, 'proteinshake').click();
  await expect(ting(page, 'proteinshake')).toHaveAttribute('aria-pressed', 'true');
  await send(page, tull(0));
  await expect(glipp(page)).toBeVisible();
  expect(await pumpe(page), 'the first slip is free').toBeLessThan(8);
  await expect(ting(page, 'proteinshake')).toBeHidden();
  await send(page, tull(1));
  await expect.poll(() => pumpe(page)).toBeGreaterThanOrEqual(12);
});

test('@sekk formula book gives a first letter, skins give free new holds', async ({ page }) => {
  await medSekk(page, ['formelsamling', 'skifeller']);
  await velg(page, 0);
  const id = await sporsmalId(page);
  await ting(page, 'formelsamling').click();
  const hint = page.locator('[data-skjerm="klatring"] .hint');
  await expect(hint).toContainText(/«.»/);
  const bokstav = (await hint.textContent())!.match(/«(.)»/)![1]!;
  expect(svarene.get(id)!.some((s) => s.toUpperCase().startsWith(bokstav)), `no answer to ${id} starts with ${bokstav}`).toBe(true);

  const forPumpe = await pumpe(page);
  await ting(page, 'skifeller').click();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  expect(await pumpe(page), 'Bytt grep would cost 10').toBeLessThan(forPumpe + 5);
  await velg(page, 0);
  expect(await sporsmalId(page)).not.toBe(id);
  await expect(ting(page, 'skifeller')).toBeHidden();
});

test('@sekk the thermos rests on the ledge, once', async ({ page }) => {
  await medSekk(page, ['termos', 'skifeller']);
  await velg(page, 0);
  for (let n = 0; n < 4; n++) await send(page, tull(n));
  await new Klatrer(page).svarRiktig();
  await expect(app(page)).toHaveAttribute('data-fase', 'hylle');
  const termos = page.locator('.hylle-valg [data-utstyr="termos"]');
  const forPumpe = await pumpe(page);
  expect(forPumpe).toBeGreaterThan(10);
  await termos.dblclick();
  await expect.poll(() => pumpe(page)).toBeLessThan(forPumpe);
  await expect(termos).toHaveCount(0);
  expect((await lagret(page)).annen.tilstand.sekk).toEqual(['skifeller']);
});

test('@protest takes the slip back, once per run', async ({ page }) => {
  await start(page, view);
  await velg(page, 0);
  await send(page, tull(0));
  await expect.poll(() => pumpe(page)).toBeGreaterThanOrEqual(12);
  await page.locator('.melding [data-handling="protest"]').dblclick();
  await expect.poll(() => pumpe(page)).toBeLessThan(8);
  await expect(app(page)).toHaveAttribute('data-fase', 'svarer');
  await send(page, tull(1));
  await expect(glipp(page)).toBeVisible();
  await expect(page.locator('[data-handling="protest"]')).toHaveCount(0);
});

test('@protest saves a fall, which then does not count in the statistics', async ({ page }, info) => {
  await start(page, view);
  const klatrer = new Klatrer(page);
  await klatrer.tilHylle();
  await klatrer.videre();
  await velg(page, 0);
  const id = await sporsmalId(page);
  await frysPumpetid(page);
  for (let n = 0; n < 12 && (await app(page).getAttribute('data-fase')) === 'svarer'; n++) await send(page, tull(n));
  await expect(app(page)).toHaveAttribute('data-utfall', 'falt');
  expect((await lagret(page)).fremgang).toMatchObject({ turer: 1, fall: 1 });

  await page.locator('[data-skjerm="resultat"] [data-handling="protest"]').dblclick();
  await expect(app(page)).toHaveAttribute('data-fase', 'svarer');
  expect(await sporsmalId(page)).toBe(id);
  await expect(felt(page), 'the keyboard must stay up after a double tap').toBeFocused();
  expect((await lagret(page)).fremgang?.turer ?? 0).toBe(0);

  await klatrer.svarRiktig();
  await klatrer.tilHylle();
  await knapp(page, 'snu').click();
  expect((await lagret(page)).fremgang).toMatchObject({ turer: 1, fall: 0, snudd: 1 });
  // The contested answer goes to GitHub only if the player taps the link, so it is never tapped here.
  const meld = page.locator('[data-handling="meld-fra"]');
  await expect(meld).toHaveAttribute('href', /^https:\/\/github\.com\/MathiasUkkelberg\/vengetind-uten-tau\/issues\/new\?title=/);
  await expect(meld).toHaveAttribute('rel', /noopener/);
  expect(decodeURIComponent((await meld.getAttribute('href'))!)).toContain(id);
  await skud(page, info, 'protest-resultat');
});

test('@tastatur items, Protest and sound leave the cursor in the answer field', async ({ page, hasTouch }) => {
  await start(page, view);
  await velg(page, 0);
  await send(page, tull(0));
  // A tap moves focus a moment after it resolves, so wait for what the tap did before looking.
  const trykk = async (velger: string, virket: () => Promise<void>) => {
    const el = page.locator(velger);
    await (hasTouch ? el.tap() : el.click());
    await virket();
    expect(await felt(page).evaluate((e) => e === document.activeElement), `${velger} took focus`).toBe(true);
  };
  await trykk('[data-handling="protest"]', () => expect(page.locator('[data-handling="protest"]')).toHaveCount(0));
  await send(page, tull(1));
  await page.waitForTimeout(800); // past the guard after a protest, which would hide what is tested next
  await trykk('.sekk-ting[data-utstyr="kalk"]', () => expect(ting(page, 'kalk')).toBeHidden());
  await trykk('.lydknapp', () => expect(page.locator('.lydknapp')).toHaveAttribute('aria-pressed', 'false'));
  await expect(grep(page, 0)).toBeHidden();
});

test('@misbruk double taps on the buttons that change screen or toggle do one thing', async ({ page }) => {
  await medSekk(page, ['termos', 'skifeller']);
  await velg(page, 0);
  await ting(page, 'skifeller').dblclick();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  await page.locator('.lydknapp').dblclick();
  await expect(page.locator('.lydknapp')).toHaveAttribute('aria-pressed', 'false');
  const klatrer = new Klatrer(page);
  await klatrer.tilHylle();
  await knapp(page, 'snu').click();
  await knapp(page, 'igjen').dblclick();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  await klatrer.tilHylle();
  await knapp(page, 'snu').click();
  await knapp(page, 'til-start').dblclick();
  await page.waitForTimeout(800);
  await expect(app(page), 'the second tap started a run').toHaveAttribute('data-fase', 'start');
  await expect(page.locator('dialog[open]'), 'the second tap opened a dialog').toHaveCount(0);
});

/** A wet, late Fritur on the ledge after section 2, with the thermos in the pack. */
const paHyllaVaat: Tilstand = {
  modus: 'fritur', seed: 1, dato: '2026-12-28', figur: 'pal', roligTempo: false, fase: 'hylle',
  seksjon: 2, steg: 5, omkast: 0, moh: 1223, pumpe: 30, minutter: 262, uvaerMin: 220, vatt: true,
  tilbud: [], sekk: ['termos', 'kalk'], proteinshakeAktiv: false, harHvilt: false, harProtestert: false,
  stil: 0, logg: [], protester: [],
};

/**
 * What a finger can't reach without scrolling: a button that sticks out of the screen, or is cut off or covered.
 * Nothing here may scroll, and neither may locator.click() before it: both move hidden overflow, which a finger can't.
 */
const utenforRekkevidde = (page: Page, velgere: string[]) =>
  page.evaluate((alle) => alle.flatMap((velger) => {
    const el = document.querySelector(velger);
    if (!el) return [`${velger} is missing`];
    const r = el.getBoundingClientRect();
    const inne = r.width > 0 && r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5;
    const treffes = [r.top + 3, r.bottom - 3].every((y) => el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
    return inne && treffes ? [] : [`${velger}: ${Math.round(r.top)}-${Math.round(r.bottom)} of ${innerHeight}`];
  }), velgere);

for (const [width, height] of [[320, 568], [360, 512]] as const) {
  test(`@sekk every ledge button is on screen without scrolling at ${width}x${height}`, async ({ page }, info) => {
    test.skip(!info.project.name.endsWith('375x667'), 'sets its own phone size: once per engine is enough');
    await page.setViewportSize({ width, height });
    await aapneFri(page);
    await page.evaluate((tilstand) => {
      localStorage.setItem('vut:v1', JSON.stringify({ hintSett: true, sekk: tilstand.sekk, annen: { tilstand }, sist: 'annen' }));
    }, paHyllaVaat);
    await lastPaaNytt(page);
    await hovedknapp(page).click();
    await expect(app(page)).toHaveAttribute('data-fase', 'hylle');
    const klatrer = new Klatrer(page);
    await klatrer.videre();
    await klatrer.tilHylle();
    await expect(app(page)).toHaveAttribute('data-fase', 'hylle');
    await expect(moh(page)).toHaveText('1488');
    const melding = page.locator('[data-skjerm="hylle"] .melding');
    await expect(melding).toBeVisible();
    // Which question comes last depends on the bank, so the longest kind of answer is written in, and the slab is
    // fitted again by the game itself, as after any change of size.
    await melding.evaluate((el) => (el.firstChild!.textContent = '«Den demokratiske republikken Kongo» sitter'));
    await page.setViewportSize({ width, height: height - 1 });
    await page.setViewportSize({ width, height });
    const linjer = await melding.evaluate((el) => {
      const tekst = document.createRange();
      tekst.selectNodeContents(el);
      return new Set([...tekst.getClientRects()].map((r) => Math.round(r.top / 10))).size;
    });
    expect(linjer, 'the test needs a message of two lines').toBeGreaterThan(1);

    const termos = '.hylle-valg [data-utstyr="termos"]';
    const knapper = ['hvil', 'videre', 'snu'].map((h) => `[data-skjerm="hylle"] [data-handling="${h}"]`);
    await skud(page, info, `hylle-${width}x${height}`);
    await expect.poll(() => utenforRekkevidde(page, [...knapper, termos])).toEqual([]);

    const boks = (await page.locator(termos).boundingBox())!;
    const forTermos = await pumpe(page);
    await page.touchscreen.tap(boks.x + boks.width / 2, boks.y + boks.height / 2);
    await expect(page.locator(termos), 'a finger on the thermos uses it').toHaveCount(0);
    await expect.poll(() => pumpe(page)).toBeLessThan(forTermos);
    await expect.poll(() => utenforRekkevidde(page, knapper)).toEqual([]);
  });
}
