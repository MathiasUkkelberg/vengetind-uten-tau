import { gzipSync } from 'node:zlib';
import AxeBuilder from '@axe-core/playwright';
import thresholds from '../../scripts/thresholds.json' with { type: 'json' };
import { expect, test } from './fixtures';
import { Klatrer, aapne, knapp, send, skud, tull, velg } from './hjelper';

test('@forside start screen shows what it must', async ({ page }, info) => {
  const response = await page.goto('./', { waitUntil: 'networkidle' });
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle('VENGETIND UTEN TAU');
  await expect(page.locator('html')).toHaveAttribute('lang', 'nb');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/VENGETIND\s*UTEN TAU/);
  // Required wording (CLAUDE.md §7 and the Kartverket licence), so here the text itself is the thing tested.
  await expect(page.locator('.bunntekst')).toContainText('Spill, ikke førerbok. Ikke klatre uten tau på ordentlig.');
  await expect(page.locator('.bunntekst')).toContainText('Terrengdata © Kartverket');
  await expect(knapp(page, 'start')).toBeVisible();
  await expect(knapp(page, 'start')).toBeInViewport({ ratio: 1 });

  const mountain = page.locator('.fjell svg, .fjell canvas').first();
  await expect(mountain).toBeVisible();
  const box = await mountain.boundingBox();
  expect(box!.width).toBeGreaterThan(200);
  expect(box!.height).toBeGreaterThan(100);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.status === 'loaded'))).toBe(true);
  await skud(page, info, 'start');
});

test('@forside fits from 320 px and in landscape', async ({ page }) => {
  await aapne(page);
  for (const size of [page.viewportSize()!, { width: 320, height: 568 }, { width: 667, height: 375 }]) {
    await page.setViewportSize(size);
    // Compare with the size we asked for: a phone browser widens innerWidth to fit overflowing content.
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, `horizontal overflow at ${size.width}x${size.height}`).toBeLessThanOrEqual(size.width);
    await knapp(page, 'start').scrollIntoViewIfNeeded();
    await expect(knapp(page, 'start')).toBeInViewport();
  }
});

test('@forside first load stays inside the transfer budget', async ({ page }) => {
  const bodies: Promise<number>[] = [];
  page.on('response', (r) => {
    if (r.status() === 304) return; // a revalidated file: no body is sent again
    bodies.push(
      r.body().then((b) => {
        const text = /text|javascript|json|svg|xml/.test(r.headers()['content-type'] ?? '');
        return text ? gzipSync(b).length : b.length;
      }),
    );
  });
  await page.goto('./', { waitUntil: 'networkidle' });
  const kB = (await Promise.all(bodies)).reduce((a, b) => a + b, 0) / 1000;
  console.log(`first load: ${kB.toFixed(0)} kB (limit ${thresholds.bundle.firstLoadKB})`);
  expect(kB).toBeLessThanOrEqual(thresholds.bundle.firstLoadKB);
});

test('@forside is usable quickly on simulated 4G', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'network throttling needs the Chromium protocol');
  const net = thresholds.network;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: net.latencyMs,
    downloadThroughput: (net.downloadKbps * 1000) / 8,
    uploadThroughput: (net.uploadKbps * 1000) / 8,
  });
  const started = Date.now();
  await page.goto('./', { waitUntil: 'commit' });
  await expect(knapp(page, 'start')).toBeEnabled();
  await expect(page.locator('.fjell svg, .fjell canvas').first()).toBeVisible();
  const ms = Date.now() - started;
  console.log(`usable after ${ms} ms (limit ${net.usableMs})`);
  expect(ms).toBeLessThanOrEqual(net.usableMs);
});

test('@forside has no serious accessibility violations on any screen', async ({ page }) => {
  const serious = async (where: string) => {
    // Judge the screen as the player reads it, not halfway through a 150 ms colour transition.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      ),
    );
    const { violations } = await new AxeBuilder({ page }).analyze();
    return violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${where}: ${v.id}: ${v.nodes.map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(', ')}`);
  };
  await aapne(page, '&visning=2d');
  const found = await serious('start');
  await knapp(page, 'start').click();
  found.push(...(await serious('velgGrep')));
  await velg(page, 0);
  await send(page, tull(0));
  found.push(...(await serious('svarer')));
  const klatrer = new Klatrer(page);
  await klatrer.svarRiktig();
  await klatrer.tilHylle();
  found.push(...(await serious('hylle')));
  await knapp(page, 'snu').click();
  await expect(page.locator('.app')).toHaveAttribute('data-fase', 'ferdig');
  found.push(...(await serious('resultat')));
  expect(found).toEqual([]);
});
