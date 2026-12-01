// Phase 05 (5H): captures the collateral screenshot package (docs/collateral/screenshots). Not part of `npm run e2e`.
// Run: npx playwright test -c playwright.collateral.config.ts
import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

const fallback = '/home/div-dev/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome';
const executablePath = process.env.PW_CHROME ?? (existsSync(fallback) ? fallback : undefined);

export default defineConfig({
  testDir: 'tests/collateral',
  timeout: 300_000,
  use: { baseURL: 'http://localhost:4173', launchOptions: { executablePath }, viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 },
  webServer: { command: 'npm run build && npm run preview -- --port 4173 --strictPort', port: 4173, reuseExistingServer: true, timeout: 120_000 },
});
