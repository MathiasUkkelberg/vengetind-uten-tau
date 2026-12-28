// The game must be playable without 3D, without the optional modules, and recover from a failed load.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { Klatrer, aapne, app, knapp, skud, start } from './hjelper';

async function playToTurnBack(page: Page) {
  const klatrer = new Klatrer(page);
  await klatrer.tilHylle();
  await klatrer.videre();
  await klatrer.tilHylle((n) => n % 3);
  await knapp(page, 'snu').click();
  await expect(app(page)).toHaveAttribute('data-utfall', 'snudde');
}

test('@2d a run works with ?visning=2d and loads no 3D code', async ({ page }, info) => {
  const requested: string[] = [];
  page.on('request', (r) => requested.push(new URL(r.url()).pathname));
  await start(page, '&visning=2d');
  await expect(app(page)).toHaveAttribute('data-visning', '2d');
  await expect(page.locator('.fjell svg, .fjell canvas').first()).toBeVisible();
  await skud(page, info, '2d');
  await playToTurnBack(page);
  expect(requested.filter((p) => /\/assets\/(scene|figures|fx)-.*\.js$/.test(p))).toEqual([]);
});

/** Lazy chunks are named after their folder (vite.config.ts). A blocked one throws when imported. */
async function block(page: Page, names: string) {
  const hits: string[] = [];
  await page.route(new RegExp(`/assets/(${names})-[^/]*\\.js$`), (route) => {
    hits.push(route.request().url());
    return route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("blocked by test");' });
  });
  return hits;
}

for (const { names, mustBeAsked, view } of [
  { names: 'scene', mustBeAsked: true, view: '2d' },
  { names: 'terrain', mustBeAsked: true, view: '2d' },
  { names: 'figures', mustBeAsked: true, view: undefined },
  { names: 'fx', mustBeAsked: true, view: undefined },
  { names: 'audio', mustBeAsked: false, view: undefined },
  { names: 'scene|terrain|figures|fx|audio', mustBeAsked: true, view: '2d' },
]) {
  test(`@uten-moduler a run works when ${names} fails to load`, async ({ page }) => {
    const hits = await block(page, names);
    await start(page);
    // Without this the test would pass without blocking anything.
    if (mustBeAsked) await expect.poll(() => hits.length, { timeout: 15_000 }).toBeGreaterThan(0);
    if (view) await expect(app(page)).toHaveAttribute('data-visning', view);
    await playToTurnBack(page);
  });
}

test('@lasting a broken question file gives a retry button that works', async ({ page }) => {
  let broken = true;
  await page.route(/\/assets\/[^/]*\.json$/, (route) =>
    broken ? route.fulfill({ contentType: 'application/json', body: '{oops' }) : route.continue(),
  );
  await page.goto('./?seed=1&visning=2d');
  const retry = knapp(page, 'prov-igjen');
  // The questions may load at once or only when Klatre is pressed.
  await expect(async () => {
    if (!(await retry.isVisible())) await knapp(page, 'start').click({ timeout: 500 });
    await expect(retry).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  broken = false;
  await retry.click();
  await expect(async () => {
    if ((await app(page).getAttribute('data-fase')) === 'start') await knapp(page, 'start').click({ timeout: 500 });
    await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep', { timeout: 500 });
  }).toPass({ timeout: 10_000 });
});

test('@3d the real mountain is drawn in 3D', async ({ page }, info) => {
  // A whole run in software WebGL: 50 s alone in Chromium, past 90 s when the machine is busy.
  test.setTimeout(240_000);
  await aapne(page, '', { rolig: false });
  await expect(app(page)).toHaveAttribute('data-visning', '3d', { timeout: 20_000 });
  const canvas = page.locator('.fjell canvas').first();
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  expect(box.width).toBeGreaterThan(200);
  expect(box.height).toBeGreaterThan(200);
  await page.waitForTimeout(1000);
  await skud(page, info, 'fjell-start');

  // Screenshots for the gate, to be compared with the reference by eye. Juggs and a rest on every ledge are
  // the slowest way up (16 game minutes a step), so the storm arrives well before the summit.
  await knapp(page, 'start').click();
  const klatrer = new Klatrer(page);
  let storm = false;
  for (let seksjon = 0; seksjon <= 5; seksjon++) {
    await klatrer.tilHylle(
      () => 0,
      async () => {
        if (!storm && (await app(page).getAttribute('data-vatt')) === 'true') {
          storm = true;
          await page.waitForTimeout(800);
          await skud(page, info, 'fjell-uvaer');
        }
      },
    );
    if (seksjon === 5 || (storm && seksjon >= 3)) break;
    if (await knapp(page, 'hvil').isEnabled()) await knapp(page, 'hvil').click();
    await klatrer.videre();
    if (seksjon === 1 || seksjon === 3) {
      await page.waitForTimeout(1000);
      await skud(page, info, `fjell-seksjon${seksjon + 1}`);
    }
  }
  expect(storm, 'the storm never arrived, so there is no screenshot of it').toBe(true);
});

test('@lagring a full or forbidden localStorage does not stop the game', async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ['getItem', 'setItem', 'removeItem'] as const) {
      Storage.prototype[name] = () => {
        throw new DOMException('full', 'QuotaExceededError');
      };
    }
  });
  await start(page);
  await playToTurnBack(page);
});

test('@frakoblet a run goes on after the network disappears', async ({ page, context }) => {
  await aapne(page);
  await page.waitForLoadState('networkidle');
  await expect(app(page)).toHaveAttribute('data-visning', '3d', { timeout: 20_000 });
  await context.setOffline(true);
  await knapp(page, 'start').click();
  await playToTurnBack(page); // the fixture fails on any request that is attempted and fails
  // Waited for, or the test can end before a late request has had time to fail.
  await expect(knapp(page, 'lagre-bilde'), 'the share picture is made offline too').toBeVisible();
});

test('@uten-webgl the 2D view takes over without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return /webgl/.test(type) ? null : Reflect.apply(real, this, [type, ...rest]);
    } as typeof real;
  });
  await start(page);
  await expect(app(page)).toHaveAttribute('data-visning', '2d');
  await expect(page.locator('.fjell svg, .fjell canvas').first()).toBeVisible();
  await playToTurnBack(page);
});

// Seen live in WebKit: the script can run before the stylesheet applies, and must not lock the layout in that state.
for (const query of ['&visning=2d', '']) {
  test(`@treg-css the mountain is there when the stylesheet is slow ${query || '(3d)'}`, async ({ page }) => {
    await page.route(/\.css$/, async (route) => {
      await new Promise((ok) => setTimeout(ok, 800));
      await route.continue();
    });
    await aapne(page, query);
    if (!query) await expect(app(page)).toHaveAttribute('data-visning', '3d', { timeout: 20_000 });
    const mountain = page.locator('.fjell svg, .fjell canvas').first();
    await expect(mountain).toBeVisible();
    expect((await mountain.boundingBox())!.height).toBeGreaterThan(200);
  });
}
