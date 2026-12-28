// Phone keyboard and keyboard-only play (phase-1.md, criterion 4 and WP7).
// Playwright cannot open a real software keyboard: window.visualViewport is replaced to imitate one.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { Klatrer, app, felt, grep, knapp, send, skud, start, tull, velg } from './hjelper';

const SYNLIG = 330;

async function fakeViewport(page: Page) {
  await page.addInitScript(() => {
    const fake = Object.assign(new EventTarget(), {
      height: window.innerHeight,
      width: window.innerWidth,
      offsetTop: 0,
      offsetLeft: 0,
      pageTop: 0,
      pageLeft: 0,
      scale: 1,
    });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
  });
}

const keyboard = (page: Page, height: number, offsetTop = 0) =>
  page.evaluate(
    ([h, top]) => {
      Object.assign(window.visualViewport!, { height: h, offsetTop: top });
      window.visualViewport!.dispatchEvent(new Event('resize'));
      window.visualViewport!.dispatchEvent(new Event('scroll'));
    },
    [height, offsetTop] as const,
  );

const boxes = (page: Page, selectors: string[]) =>
  page.evaluate(
    (list) =>
      list.map((selector) => {
        const el = document.querySelector<HTMLElement>(selector);
        const r = el?.getBoundingClientRect();
        let shown = Boolean(el && r && r.width > 0 && r.height > 0);
        for (let e: HTMLElement | null = el; e && shown; e = e.parentElement) {
          const style = getComputedStyle(e);
          if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) shown = false;
        }
        // Is it really on top where the player looks? elementFromPoint skips pointer-events: none (the HUD uses
        // it on purpose), so make this element hit-testable while asking. Only this one: an invisible layer that
        // lets taps through must not count as covering.
        const own = el ? [el, ...el.querySelectorAll<HTMLElement>('*')] : [];
        const before = own.map((e) => e.style.pointerEvents);
        own.forEach((e) => (e.style.pointerEvents = 'auto'));
        const top = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        const covered = !top || !el!.contains(top);
        own.forEach((e, i) => (e.style.pointerEvents = before[i]!));
        return { selector, shown, covered, x: r?.x ?? 0, y: r?.y ?? 0, w: r?.width ?? 0, h: r?.height ?? 0 };
      }),
    selectors,
  );

async function expectFits(page: Page, selectors: string[], top: number) {
  await expect(async () => {
    const found = await boxes(page, selectors);
    const problems: string[] = [];
    for (const b of found) {
      if (!b.shown) problems.push(`${b.selector} is not shown`);
      else if (b.y < top - 0.5 || b.y + b.h > top + SYNLIG + 0.5) {
        problems.push(`${b.selector} is outside the visible ${top}-${top + SYNLIG}: ${b.y.toFixed()}-${(b.y + b.h).toFixed()}`);
      } else if (b.covered) problems.push(`${b.selector} is covered by something`);
    }
    found.forEach((a, i) =>
      found.slice(i + 1).forEach((b) => {
        const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (dx > 1 && dy > 1) problems.push(`${a.selector} overlaps ${b.selector}`);
      }),
    );
    expect(problems).toEqual([]);
  }).toPass({ timeout: 4000 });
}

const ANSWERING = ['.hud-moh', '.hud-pumpe', '.sporsmal', '.svarfelt', '[data-handling="svar"]'];
const HOLDS = ['.hud-moh', '.hud-pumpe', '.grep[data-indeks="0"]', '.grep[data-indeks="1"]', '.grep[data-indeks="2"]'];

for (const offsetTop of [0, 120]) {
  test(`@tastatur everything fits above a keyboard, visible area from ${offsetTop} px`, async ({ page, hasTouch }, info) => {
    test.skip(!hasTouch, 'phone sizes only');
    await fakeViewport(page);
    await start(page);
    // iOS only opens the keyboard when focus() runs inside the tap itself, so look while the click is still
    // being handled. A focus moved by a timer would satisfy toBeFocused() and still fail on a real phone.
    await page.evaluate(() =>
      window.addEventListener(
        'click',
        () => (document.body.dataset.focusInTap = String(document.activeElement?.matches('.svarfelt'))),
        { once: true },
      ),
    );
    await grep(page, 0).tap();
    await expect(app(page)).toHaveAttribute('data-fase', 'svarer');
    await expect(page.locator('body'), 'focus() must run inside the tap').toHaveAttribute('data-focus-in-tap', 'true');
    await expect(felt(page)).toBeFocused();
    await keyboard(page, SYNLIG, offsetTop);
    await expect(app(page)).toHaveAttribute('data-tastatur', 'oppe');
    await expectFits(page, ANSWERING, offsetTop);

    const hud = (await page.locator('.hud').boundingBox())!;
    const panel = (await page.locator('.panel').boundingBox())!;
    expect(hud.height, 'HUD height').toBeLessThanOrEqual(64);
    expect(panel.height, 'panel height').toBeLessThanOrEqual(176);
    expect(panel.y - (hud.y + hud.height), 'room left for the mountain').toBeGreaterThanOrEqual(90);
    const size = await felt(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(size, 'iOS zooms in on fields under 16 px').toBeGreaterThanOrEqual(16);
    await skud(page, info, `tastatur-330${offsetTop ? '-forskjovet' : ''}`);

    // A slip adds a message: it must not push anything out.
    await send(page, tull(0));
    await expect(page.locator('.melding[data-type="glipp"]')).toBeVisible();
    await expectFits(page, ANSWERING, offsetTop);

    // Between moves the keyboard stays up, and the three holds have to fit in the same space.
    await new Klatrer(page).svarRiktig();
    await expect(app(page)).toHaveAttribute('data-fase', 'hylle').catch(() => {});
    if ((await app(page).getAttribute('data-fase')) === 'velgGrep') await expectFits(page, HOLDS, offsetTop);
  });
}

// Phase 3 review, item 1: a slip that comes with a line of talk must show the line, not only the message.
test('@tastatur the line after a slip is visible above the keyboard', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'phone sizes only');
  await fakeViewport(page);
  await start(page);
  await grep(page, 0).tap();
  await expect(app(page)).toHaveAttribute('data-fase', 'svarer');
  await keyboard(page, SYNLIG);
  await expect(app(page)).toHaveAttribute('data-tastatur', 'oppe');

  // Not every slip gets a line, and a hint takes its place. textContent: a hidden line still has its text.
  let linje = false;
  for (let n = 0; n < 6 && !linje && (await app(page).getAttribute('data-fase')) === 'svarer'; n++) {
    await send(page, tull(n));
    await expect(felt(page)).toHaveValue(tull(n));
    await expect(page.locator('.melding[data-type="glipp"]')).toBeVisible();
    linje = Boolean(await page.locator('.panel .replikk').textContent()) && !(await page.locator('.panel .hint').textContent());
  }
  expect(linje, 'no slip gave a line of talk').toBe(true);
  await expectFits(page, [...ANSWERING, '.panel .replikk'], 0);
});

test('@tastatur holds keep the keyboard open between moves', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'phone sizes only');
  await start(page, '', { rolig: false });
  const klatrer = new Klatrer(page);
  await klatrer.tilHylle();
  await klatrer.videre();
  await grep(page, 0).tap();
  await expect(felt(page)).toBeFocused();
  await klatrer.svarRiktig();
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  await expect(felt(page)).toBeFocused();
  await grep(page, 1).tap();
  await expect(felt(page)).toBeFocused();
});

/** Tabs until the element has focus, like a player without a mouse would. */
async function tabTo(page: Page, selector: string) {
  for (let i = 0; i < 25; i++) {
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`cannot reach ${selector} with Tab`);
}

test('@tastatur a run can be played with the keyboard alone', async ({ page, browserName }) => {
  // Safari only tabs to buttons with Option held; that is a browser setting, not something the page controls.
  test.skip(browserName === 'webkit', 'Tab order is checked in Chromium');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?seed=1');
  await expect(knapp(page, 'start')).toBeEnabled();
  await tabTo(page, '[data-handling="start"]');
  await page.keyboard.press('Enter');
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  const klatrer = new Klatrer(page);

  const climbToLedge = async () => {
    for (let n = 0; n < 8 && (await app(page).getAttribute('data-fase')) === 'velgGrep'; n++) {
      await tabTo(page, '.grep');
      await page.keyboard.press('Enter');
      await expect(felt(page)).toBeFocused();
      await page.keyboard.type(await klatrer.riktigSvar());
      await page.keyboard.press('Enter');
      await expect(app(page)).not.toHaveAttribute('data-fase', 'svarer');
    }
    await expect(app(page)).toHaveAttribute('data-fase', 'hylle');
  };
  await climbToLedge();
  await tabTo(page, '[data-handling="videre"]');
  await page.keyboard.press('Enter');
  await expect(app(page)).toHaveAttribute('data-fase', 'velgGrep');
  await climbToLedge();
  await tabTo(page, '[data-handling="snu"]');
  await page.keyboard.press('Enter');
  await expect(app(page)).toHaveAttribute('data-utfall', 'snudde');
  await tabTo(page, '[data-handling="igjen"]');
  await page.keyboard.press('Enter');
  await expect(app(page)).not.toHaveAttribute('data-fase', 'ferdig');
});

test('@tastatur opening a hold puts the cursor in the answer field', async ({ page }) => {
  await start(page);
  await velg(page, 0);
  await expect(felt(page)).toBeFocused();
});
