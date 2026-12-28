// The three endings (phase-1.md, criterion 1), on every size and both engines.
import { SEKSJONER, TOPP_MOH } from '../../src/contracts';
import { expect, test } from './fixtures';
import {
  Klatrer, app, felt, fase, frysPumpetid, knapp, moh, pumpe, send, skud, sporsmalId, start, tull, velg,
} from './hjelper';

test('@topp climbs all six sections to the summit', async ({ page }, info) => {
  await start(page);
  const klatrer = new Klatrer(page);
  await expect(moh(page)).toHaveText(String(SEKSJONER[0]!.fraMoh));
  await skud(page, info, 'velg-grep');
  let svarer = false;
  for (const seksjon of SEKSJONER) {
    await expect(app(page)).toHaveAttribute('data-seksjon', String(seksjon.id));
    // Rotate through the three sizes, so all of them are played.
    await klatrer.tilHylle(
      (n) => (seksjon.id + n) % 3,
      async () => {
        if (!svarer) await skud(page, info, 'svarer');
        svarer = true;
      },
    );
    if (seksjon.id < 5) {
      await expect(app(page)).toHaveAttribute('data-fase', 'hylle');
      await expect(moh(page)).toHaveText(String(seksjon.tilMoh));
      // The word on the answer that reached the ledge is read here, and doesn't follow back onto the wall.
      const paHylla = page.locator('[data-skjerm="hylle"] .melding');
      await expect(paHylla).toBeVisible();
      await expect(paHylla).toHaveAttribute('data-type', /^(riktig|nesten)$/);
      await expect(paHylla.locator('.friksjon')).toHaveCount(1);
      if (seksjon.id === 1) await skud(page, info, 'hylle');
      if (await knapp(page, 'hvil').isEnabled()) await knapp(page, 'hvil').click();
      await klatrer.videre();
      const paVeggen = page.locator('[data-skjerm="klatring"] .melding');
      await expect(paVeggen).toBeEmpty();
      await expect(paVeggen).not.toHaveAttribute('data-type');
    }
  }
  await expect(app(page)).toHaveAttribute('data-fase', 'ferdig');
  await expect(app(page)).toHaveAttribute('data-utfall', 'topp');
  await skud(page, info, 'topp');
  await expect(page.locator('.resultat-moh')).toContainText(String(TOPP_MOH));
  expect(await page.locator('.resultat-rad').count()).toBeGreaterThan(5);
  await skud(page, info, 'resultat');

  await knapp(page, 'igjen').click();
  if ((await fase(page)) === 'start') await knapp(page, 'start').click();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  await expect(moh(page)).toHaveText(String(SEKSJONER[0]!.fraMoh));
  expect(await pumpe(page)).toBe(0);
});

test('@fall slips out of Gymbro-svaene, but never out of Anmarsjen', async ({ page }, info) => {
  await start(page);
  const klatrer = new Klatrer(page);
  await velg(page, 0);
  for (let n = 0; n < 6; n++) await send(page, tull(n));
  await expect(app(page)).toHaveAttribute('data-fase', 'svarer');
  expect(await pumpe(page), 'pump is capped at 40 on the approach').toBeLessThanOrEqual(40);
  await klatrer.svarRiktig();
  await klatrer.tilHylle();
  await klatrer.videre();

  await velg(page, 0);
  const before = await pumpe(page);
  await send(page, tull(0));
  await expect.poll(() => pumpe(page)).toBeGreaterThanOrEqual(before + 10);
  await expect(page.locator('.melding[data-type="glipp"]')).toBeVisible();
  await skud(page, info, 'glipp');
  await frysPumpetid(page);
  for (let n = 1; n < 12 && (await fase(page)) === 'svarer'; n++) await send(page, tull(n));
  await expect(app(page)).toHaveAttribute('data-fase', 'ferdig');
  await expect(app(page)).toHaveAttribute('data-utfall', 'falt');
  await skud(page, info, 'fall');
  await expect(page.locator('.resultat-moh')).toContainText(String(SEKSJONER[0]!.fraMoh));
  await expect(felt(page)).not.toBeFocused();
});

test('@snu turns back on a ledge and banks its altitude', async ({ page }) => {
  await start(page);
  const klatrer = new Klatrer(page);
  await klatrer.tilHylle();
  await klatrer.videre();
  await klatrer.tilHylle(() => 2); // Mikro only
  await expect(app(page)).toHaveAttribute('data-fase', 'hylle');
  await expect(felt(page)).not.toBeFocused();
  await knapp(page, 'snu').click();
  await expect(app(page)).toHaveAttribute('data-utfall', 'snudde');
  await expect(page.locator('.resultat-moh')).toContainText(String(SEKSJONER[1]!.tilMoh));
});

test('@snu Bytt grep costs pump and gives a new question', async ({ page }) => {
  await start(page);
  await velg(page, 1);
  const first = await sporsmalId(page);
  await knapp(page, 'bytt-grep').click();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  expect(await pumpe(page)).toBeGreaterThanOrEqual(10);
  await velg(page, 1);
  expect(await sporsmalId(page)).not.toBe(first);
});
