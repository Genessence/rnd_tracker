// Phase 05 (5H) visual sweep: every main route for its persona at six widths. Fails on page-level horizontal overflow
// or console errors; saves captures to SWEEP_DIR (default test-results/sweep) for review by eye.
import { expect, test } from '@playwright/test';

const DIR = process.env.SWEEP_DIR ?? 'test-results/sweep';
const THEME = process.env.SWEEP_THEME ?? 'light'; // Phase 05.1: run once per theme
const WIDTHS = [1920, 1440, 1280, 1024, 768, 390];
const ROUTES: [string, string, string][] = [
  ['p-mahender', '/tower', 'tower'], ['p-mahender', '/dashboard', 'dashboard'], ['p-mahender', '/dashboard?tab=resources', 'dashboard-resources'], ['p-mahender', '/projects', 'projects'], ['p-mahender', '/projects/prj-rac-04?tab=activities', 'project-activities'],
  ['p-mahender', '/projects/prj-rac-01?tab=timeline', 'project-gantt'], ['p-mahender', '/projects/prj-cac-06?tab=gates', 'gates'],
  ['p-mahender', '/ledger', 'ledger'], ['p-mahender', '/programmes/prg-tdodu', 'programme'], ['p-satbir-singh', '/team/rac', 'team'],
  ['p-satbir-singh', '/team/rac?view=workload', 'workload'], ['p-jatin-sharma', '/my-day', 'myday'], ['p-dhiraj-gupta', '/team/electronics', 'electronics'],
  ['p-dhiraj-gupta', '/requests?id=req-demo-counter', 'request'], ['p-dqa-lead', '/approvals', 'approvals'], ['p-deepak-kumar', '/labs', 'labs'],
  ['p-management-lead', '/portfolio', 'portfolio'], ['p-satbir-singh', '/meetings', 'meetings'],
];

for (const [persona, route, name] of ROUTES) {
  test(`${name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto('/#/tower');
    await page.evaluate(([p, t]) => { localStorage.setItem('rd-control-tower', JSON.stringify({ state: { currentPersonId: p }, version: 2 })); localStorage.setItem('rd-appearance', t); }, [persona, THEME]);
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto(`/#${route}`);
      await page.reload();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(300);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over, `${name} @ ${w}px overflows by ${over}px`).toBeLessThanOrEqual(0);
      if (w === 1920 || w === 1280 || w === 1024 || w === 390) await page.screenshot({ path: `${DIR}/${name}-${THEME}-${w}.png` });
    }
    expect(errors).toEqual([]);
  });
}
