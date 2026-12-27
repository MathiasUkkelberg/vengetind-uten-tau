import { gzipSync } from 'node:zlib';
import AxeBuilder from '@axe-core/playwright';
import thresholds from '../../scripts/thresholds.json' with { type: 'json' };
import { expect, test } from './fixtures';

const screens = process.env.VUT_SCREENS ?? 'test-results/screens';
const prefix = process.env.VUT_URL ? 'live-' : '';

test('@forside first page shows what it must', async ({ page }, info) => {
  const response = await page.goto('./', { waitUntil: 'networkidle' });
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle('VENGETIND UTEN TAU');
  await expect(page.locator('html')).toHaveAttribute('lang', 'nb');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/VENGETIND\s*UTEN TAU/);
  await expect(page.getByText('Spill, ikke førerbok. Ikke klatre uten tau på ordentlig.')).toBeVisible();
  await expect(page.getByText('Terrengdata © Kartverket')).toBeVisible();

  const skyline = page.getByRole('img', { name: /Venjetinden/ });
  await expect(skyline).toBeVisible();
  expect(await skyline.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.status === 'loaded'))).toBe(true);

  await page.screenshot({ path: `${screens}/${prefix}forside-${info.project.name}.png` });
});

test('@forside fits from 320 px and in landscape', async ({ page }) => {
  await page.goto('./');
  for (const size of [page.viewportSize()!, { width: 320, height: 568 }, { width: 667, height: 375 }]) {
    await page.setViewportSize(size);
    // Compare with the size we asked for: a phone browser widens innerWidth to fit overflowing content.
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, `horizontal overflow at ${size.width}x${size.height}`).toBeLessThanOrEqual(size.width);
  }
});

test('@forside has no serious accessibility violations', async ({ page }) => {
  await page.goto('./', { waitUntil: 'networkidle' });
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
});

test('@forside first load stays inside the transfer budget', async ({ page }) => {
  const bodies: Promise<number>[] = [];
  page.on('response', (r) => {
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
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('img', { name: /Venjetinden/ })).toHaveJSProperty('complete', true);
  const ms = Date.now() - started;
  console.log(`usable after ${ms} ms (limit ${net.usableMs})`);
  expect(ms).toBeLessThanOrEqual(net.usableMs);
});
