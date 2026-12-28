// The daily trip: one counted run per Oslo date, whatever the player's clock and time zone say.
import { expect, test } from './fixtures';
import { Klatrer, aapneFri, app, hovedknapp, knapp, lagret, lastPaaNytt, moh, snuPaaAndreHylle, velg } from './hjelper';

// Launch date is 2026-12-28 (src/data/lansering.ts). Oslo is UTC+1 in December, so midnight is 23:00Z.
const KVELD = new Date('2026-12-28T22:59:00Z'); // 23:59 in Oslo, the 28th
const ETTER_MIDNATT = new Date('2026-12-28T23:30:00Z'); // 00:30 in Oslo, the 29th

async function startDagens(page: Parameters<typeof aapneFri>[0]) {
  await aapneFri(page);
  await expect(app(page)).toHaveAttribute('data-modus', 'dagens');
  await hovedknapp(page).click();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
}

test('@dagens the first run of the day counts, and a new one comes at Oslo midnight', async ({ page }) => {
  await page.clock.setFixedTime(KVELD);
  await startDagens(page);
  await snuPaaAndreHylle(new Klatrer(page));
  const forste = (await lagret(page)).fremgang;
  expect(forste).toMatchObject({ turer: 1, rekke: 1, sisteDagens: { dato: '2026-12-28', turNr: 1 } });

  await lastPaaNytt(page);
  await expect(app(page)).toHaveAttribute('data-modus', 'fritur');
  expect((await lagret(page)).fremgang, 'reloading must not count the run again').toEqual(forste);
  await page.locator('[data-handling="oppsett"]').click();
  await expect(page.locator('[data-modus="dagens"][data-handling="velg-modus"]')).toBeDisabled();
  await page.locator('[data-dialog="oppsett"] [data-handling="lukk"]').click();

  // A clock set back a day does not give the trip again.
  await page.clock.setFixedTime(new Date('2026-12-27T12:00:00Z'));
  await aapneFri(page);
  await expect(app(page)).toHaveAttribute('data-modus', 'fritur');

  await page.clock.setFixedTime(new Date('2026-12-28T23:00:00Z')); // 00:00 in Oslo
  await aapneFri(page);
  await expect(app(page)).toHaveAttribute('data-modus', 'dagens');
});

test('@dagens an unfinished trip is thrown away when its date is over', async ({ page }) => {
  await page.clock.setFixedTime(KVELD);
  await startDagens(page);
  const klatrer = new Klatrer(page);
  await klatrer.tilHylle();
  await klatrer.videre();
  await aapneFri(page);
  await expect(app(page)).toHaveAttribute('data-modus', 'dagens');
  expect((await lagret(page)).dagens.tilstand.seksjon).toBe(1);

  await page.clock.setFixedTime(ETTER_MIDNATT);
  await aapneFri(page);
  await hovedknapp(page).click();
  await expect(moh(page)).toHaveText('526');
  expect((await lagret(page)).dagens.tilstand).toMatchObject({ dato: '2026-12-29', seksjon: 0, turNr: 2 });
});

test('@dagens a trip played past midnight counts for its own date', async ({ page }) => {
  await page.clock.setFixedTime(KVELD);
  await startDagens(page);
  await velg(page, 0);
  await page.clock.setFixedTime(ETTER_MIDNATT);
  const klatrer = new Klatrer(page);
  await klatrer.svarRiktig();
  await klatrer.videre();
  await klatrer.tilHylle();
  await knapp(page, 'snu').click();
  await expect(app(page)).toHaveAttribute('data-utfall', 'snudde');
  expect((await lagret(page)).fremgang.sisteDagens?.dato).toBe('2026-12-28');
  await knapp(page, 'til-start').click();
  await expect(app(page)).toHaveAttribute('data-modus', 'dagens');
});

test.describe('a player in Los Angeles', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });
  test('@dagens gets the Oslo date, not the local one', async ({ page }) => {
    await page.clock.setFixedTime(ETTER_MIDNATT); // still the 28th in Los Angeles
    await startDagens(page);
    expect(await page.evaluate(() => new Date().getDate())).toBe(28);
    expect((await lagret(page)).dagens.tilstand).toMatchObject({ dato: '2026-12-29', turNr: 2 });
  });
});
