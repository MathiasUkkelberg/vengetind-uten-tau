// A mean tester: huge and hostile input, double taps, rotation, a hidden tab.
import { expect, test } from './fixtures';
import { Klatrer, app, felt, grep, knapp, pumpe, send, sporsmalId, start, tull, velg } from './hjelper';

const view = '&visning=2d';

test('@misbruk 5 000 characters, emoji and HTML are just wrong answers', async ({ page }) => {
  page.on('dialog', (d) => {
    throw new Error(`injected script ran: ${d.message()}`);
  });
  await start(page, view);
  await velg(page, 0);
  const id = await sporsmalId(page);
  for (const text of ['a'.repeat(5000), '🧗‍♀️🔥🐐', '<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', '   ']) {
    await send(page, text);
  }
  await expect(app(page)).toHaveAttribute('data-fase', 'svarer');
  expect(await sporsmalId(page)).toBe(id);
  expect(await page.locator('img[src="x"], .app script').count()).toBe(0);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await felt(page).clear();
  await felt(page).pressSequentially('b'.repeat(80));
  expect((await felt(page).inputValue()).length, 'maxlength').toBeLessThanOrEqual(60);
  await new Klatrer(page).svarRiktig();
});

test('@misbruk the same wrong answer twice costs once', async ({ page }) => {
  await start(page, view);
  await velg(page, 0);
  await send(page, tull(0));
  await expect.poll(() => pumpe(page)).toBeGreaterThanOrEqual(10);
  const after = await pumpe(page);
  await send(page, tull(0));
  await send(page, ` ${tull(0).toUpperCase()} `);
  await expect(page.locator('.melding[data-type="brukt"]')).toBeVisible();
  expect(await pumpe(page)).toBeLessThanOrEqual(after + 3); // only time has passed
});

test('@misbruk double taps do not skip anything', async ({ page }) => {
  await start(page, view);
  const klatrer = new Klatrer(page);
  await klatrer.tilHylle();
  await knapp(page, 'videre').dblclick();
  await expect(app(page)).toHaveAttribute('data-seksjon', '1');
  await expect(app(page)).toHaveAttribute('data-fase', /velgGrep|svarer/);
  if ((await app(page).getAttribute('data-fase')) === 'velgGrep') {
    await grep(page, 0).dblclick();
    await expect(app(page)).toHaveAttribute('data-fase', 'svarer');
  }
  // A double Enter on a correct answer counts once: one jugg is one step of four.
  await felt(page).fill(await klatrer.riktigSvar());
  await felt(page).press('Enter');
  await felt(page).press('Enter');
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  await expect(app(page)).toHaveAttribute('data-seksjon', '1');
});

test('@misbruk rotating the phone keeps the run', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'phone sizes only');
  await start(page, view);
  await velg(page, 2);
  const id = await sporsmalId(page);
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await expect(app(page)).toHaveAttribute('data-fase', 'svarer');
  expect(await sporsmalId(page)).toBe(id);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(size.height);
  await expect(felt(page)).toBeVisible();
  await page.setViewportSize(size);
  await new Klatrer(page).svarRiktig();
});

test('@pause a hidden tab stops the pump and covers the question', async ({ page }) => {
  await page.clock.install();
  await start(page, view);
  await velg(page, 0);
  await page.clock.runFor(4000);
  expect(await pumpe(page), 'pump rises while the question is open').toBeGreaterThanOrEqual(2);

  const visibility = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await visibility(true);
  const paused = await pumpe(page);
  await page.clock.runFor(30_000);
  await visibility(false);
  await page.clock.runFor(10_000);
  expect(await pumpe(page)).toBeLessThanOrEqual(paused + 1);
  await expect(page.locator('.pause')).toBeVisible();
  const covered = await page.locator('.sporsmal').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return Boolean(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.pause'));
  });
  expect(covered || !(await page.locator('.sporsmal').isVisible()), 'no free thinking time').toBe(true);

  await knapp(page, 'fortsett').click();
  await expect(page.locator('.pause')).toBeHidden();
  await page.clock.runFor(4000);
  expect(await pumpe(page)).toBeGreaterThanOrEqual(paused + 2);
});
