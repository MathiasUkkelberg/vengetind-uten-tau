import { defineConfig } from '@playwright/test';

/** VUT_URL points the same tests at the published site (check:live). */
const live = process.env.VUT_URL;
const port = process.env.VUT_PORT ?? '5189';
const local = `http://localhost:${port}/vengetind-uten-tau/`;

const sizes = [
  { name: '375x667', viewport: { width: 375, height: 667 }, phone: true },
  { name: '390x844', viewport: { width: 390, height: 844 }, phone: true },
  { name: '1440x900', viewport: { width: 1440, height: 900 }, phone: false },
];

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results/playwright',
  fullyParallel: true,
  workers: 4,
  timeout: 90_000,
  expect: { timeout: 8_000 },
  reporter: [['list']],
  use: { baseURL: live ?? local, locale: 'nb-NO', timezoneId: 'Europe/Oslo' },
  projects: (['chromium', 'webkit'] as const).flatMap((browserName) =>
    sizes.map((s) => ({
      name: `${browserName}-${s.name}`,
      use: {
        browserName,
        // Headless Chromium has no GPU; without this there is no WebGL to test the 3D view with.
        launchOptions: browserName === 'chromium' ? { args: ['--enable-unsafe-swiftshader'] } : {},
        viewport: s.viewport,
        hasTouch: s.phone,
        isMobile: s.phone,
        deviceScaleFactor: s.phone ? 2 : 1,
      },
    })),
  ),
  webServer: live
    ? undefined
    // --bypass-lock: Vite refuses a second preview of a project, and another agent may have one on its own port.
    : { command: 'npx vite preview --bypass-lock', url: local, reuseExistingServer: false },
});
