// Resume after reload, statistics, settings, Om, reduced motion, and a player who edits their own storage.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  Klatrer, aapne, aapneFri, app, hovedknapp, knapp, lagret, lastPaaNytt, moh, pumpe, send, skud, snuPaaAndreHylle, sporsmalId,
  start, tull, velg,
} from './hjelper';

const view = '&visning=2d';

test('@gjenoppta a reload keeps the question, and waiting on the start screen is free', async ({ page }) => {
  await page.clock.install();
  await start(page, view);
  const klatrer = new Klatrer(page);
  await klatrer.tilHylle();
  await klatrer.videre();
  await velg(page, 1);
  await send(page, tull(0));
  const id = await sporsmalId(page);
  const forPumpe = await pumpe(page);
  expect(forPumpe).toBeGreaterThanOrEqual(10);

  await aapneFri(page);
  await expect(page.locator('.sporsmal'), 'the question must not be readable for free').toBeHidden();
  await page.clock.fastForward(60_000);
  await hovedknapp(page).click();
  await expect(app(page)).toHaveAttribute('data-fase', 'svarer');
  expect(await sporsmalId(page)).toBe(id);
  expect(await pumpe(page)).toBeGreaterThanOrEqual(forPumpe);
  expect(await pumpe(page)).toBeLessThanOrEqual(forPumpe + 4);
  await expect(page.locator('.melding[data-type="glipp"]')).toBeVisible();
  await klatrer.svarRiktig();
});

test('@gjenoppta a reload on a ledge does not give a second rest', async ({ page }) => {
  await start(page, view);
  const klatrer = new Klatrer(page);
  await velg(page, 0);
  for (let n = 0; n < 4; n++) await send(page, tull(n));
  await klatrer.svarRiktig();
  await knapp(page, 'hvil').click();
  await expect(knapp(page, 'hvil')).toBeDisabled();
  const etterHvil = await pumpe(page);
  await aapneFri(page);
  await hovedknapp(page).click();
  await expect(app(page)).toHaveAttribute('data-fase', 'hylle');
  // Not toBeDisabled: every button on a new screen is aria-disabled for a moment, which would pass by itself.
  await expect(knapp(page, 'hvil')).toHaveJSProperty('disabled', true);
  expect(await pumpe(page)).toBe(etterHvil);
  await expect(moh(page)).toHaveText('622');
});

const dialog = (page: Page, navn: string) => page.locator(`[data-dialog="${navn}"]`);
async function aapneDialog(page: Page, navn: string) {
  await knapp(page, navn).dblclick();
  await expect(dialog(page, navn)).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).include(`[data-dialog="${navn}"]`).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${navn}: ${v.id}`)).toEqual([]);
}
const lukk = async (page: Page, navn: string) => {
  await dialog(page, navn).locator('[data-handling="lukk"]').click();
  await expect(dialog(page, navn)).toBeHidden();
};

test('@gjenoppta statistics, settings and Om open, and the settings stay after a reload', async ({ page }, info) => {
  await start(page, view);
  await snuPaaAndreHylle(new Klatrer(page));
  await knapp(page, 'til-start').click();

  await aapneDialog(page, 'statistikk');
  await expect(dialog(page, 'statistikk').locator('.stat-tall')).toContainText('883');
  await expect(dialog(page, 'statistikk').locator('.prestasjon')).toHaveCount(10);
  await skud(page, info, 'statistikk');
  await lukk(page, 'statistikk');

  await aapneDialog(page, 'innstillinger');
  await dialog(page, 'innstillinger').locator('[data-handling="sett-rolig"]').check();
  await dialog(page, 'innstillinger').locator('[data-handling="lyd"]').uncheck();
  await lukk(page, 'innstillinger');
  await expect(page.locator('.lydknapp')).toHaveAttribute('aria-pressed', 'false');

  await aapneDialog(page, 'om');
  // Required wording (CLAUDE.md §7), so here the text itself is what is tested.
  await expect(dialog(page, 'om')).toContainText('Spill, ikke førerbok. Ikke klatre uten tau på ordentlig.');
  for (const lenke of await dialog(page, 'om').locator('a').all()) {
    await expect(lenke).toHaveAttribute('href', /^https:\/\/github\.com\/MathiasUkkelberg\/vengetind-uten-tau/);
    await expect(lenke).toHaveAttribute('rel', /noopener/);
  }
  await expect(dialog(page, 'om').locator('a')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(dialog(page, 'om')).toBeHidden();

  await lastPaaNytt(page);
  await expect(page.locator('.lydknapp')).toHaveAttribute('aria-pressed', 'false');
  await expect(knapp(page, 'start')).toBeEnabled();
  await knapp(page, 'start').click();
  expect((await lagret(page)).annen.tilstand.roligTempo).toBe(true);
});

test('@redusert-bevegelse the ledge comes at once, with nothing left moving', async ({ page }) => {
  await start(page, view);
  const klatrer = new Klatrer(page);
  await velg(page, 0);
  await klatrer.svarRiktig();
  // VARIGHET.flytt is 700 ms with motion on.
  await expect(page.locator('[data-skjerm="hylle"]')).toBeVisible({ timeout: 400 });
  const bevegelser = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 20)
      .map((a) => (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty),
  );
  expect(bevegelser).toEqual([]);
});

test('@misbruk edited or broken storage costs only the broken part', async ({ page }) => {
  await aapne(page, view);
  const skriv = async (raa: string) => {
    await page.evaluate((v) => localStorage.setItem('vut:v1', v), raa);
    await lastPaaNytt(page);
    await expect(knapp(page, 'start')).toBeEnabled();
  };
  await skriv(JSON.stringify({
    figur: 'bendik', sekk: ['kalk', 'dynamitt', 'kalk'], fremgang: 'tull', effekter: 9000,
    dagens: { tilstand: { fase: 'svarer' } }, annen: 5, hintSett: true,
  }));
  await knapp(page, 'oppsett').click();
  await expect(page.locator('[data-dialog="oppsett"] [data-figur="bendik"]')).toBeChecked();
  await expect(page.locator('[data-dialog="oppsett"] [data-figur="turid"]')).toBeDisabled();
  await expect(page.locator('[data-dialog="oppsett"] input[data-utstyr]:checked')).toHaveCount(1);
  await lukk(page, 'oppsett');
  for (const raa of ['{oops', 'null', '[]', `"${'a'.repeat(100_000)}"`]) await skriv(raa);
  await knapp(page, 'start').click();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
});
