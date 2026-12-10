import { defineConfig, devices } from '@playwright/test';

// NFR-020: latest Chrome, Edge, Firefox and Safari (WebKit). Mobile Safari joins in M1.
// Edge needs the real browser installed, so it runs only with PP_EDGE=1 (ADR-0017).
const edge = process.env.PP_EDGE === '1';
// PP_SITE_URL: tools/publish-site.mjs runs the site spec against a site it serves itself,
// so the repository's servers are not started (FR-114).
const siteOnly = !!process.env.PP_SITE_URL;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: siteOnly
    ? []
    : [
        {
          command: 'node tools/serve.mjs 4173',
          url: 'http://127.0.0.1:4173/e2e/fixtures/index.html',
          reuseExistingServer: !process.env.CI,
        },
        // FR-082: the Next.js example's production build (`pnpm build` makes it; ADR-0029).
        {
          command:
            'test -d examples/next/.next || pnpm --filter @flecker/example-next build; pnpm --filter @flecker/example-next start',
          url: 'http://127.0.0.1:4180/',
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
      ],
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // NFR-001: headless Chromium renders with SwiftShader and hides the GPU timer. This
    // project runs the perf timing test on the real GPU with EXT_disjoint_timer_query_webgl2.
    {
      name: 'chromium-gpu',
      // m8-hooks: pass timing with real timer queries (ADR-0034).
      testMatch: /m[5-7]-perf\.spec\.ts|m8-(hooks|devtools)\.spec\.ts|m11-spike\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        // NFR-001's mid laptop: 1440×900 CSS at DPR 2.
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 2,
        launchOptions: {
          args: [
            '--enable-gpu',
            '--ignore-gpu-blocklist',
            '--enable-webgl-developer-extensions',
            ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
          ],
        },
      },
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    // iOS stand-in: WebKit with iPhone emulation. Real iOS is checked in the Simulator (ADR-0017).
    { name: 'webkit-iphone', use: { ...devices['iPhone 15'] } },
    ...(edge ? [{ name: 'msedge', use: { ...devices['Desktop Edge'], channel: 'msedge' } }] : []),
  ],
});
