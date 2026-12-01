// Phase 05.1 collateral: the same real screens in Light and Dark at 1600×900 (fresh reset per test).
// Run: npx playwright test -c playwright.collateral.config.ts tests/collateral/capture051.spec.ts
import { expect, test, type Page } from '@playwright/test';

const OUT = process.env.SHOTS051_DIR ?? 'docs/collateral/phase05_1';
const errors: string[] = [];
const as = async (page: Page, label: string) => {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Switch persona' }).click();
  await page.getByRole('menuitem', { name: new RegExp(label) }).click();
};
const go = async (page: Page, route: string) => { await page.goto(`/#${route}`); await page.waitForLoadState('networkidle'); };
const shot = async (page: Page, name: string, theme: string) => {
  for (const b of await page.getByRole('status').getByRole('button', { name: 'Dismiss' }).all()) await b.click().catch(() => {});
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(1590, 890);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}_${theme}.png` });
};

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((t) => { try { if (!sessionStorage.getItem('init')) { localStorage.setItem('rd-appearance', t); sessionStorage.setItem('init', '1'); } } catch { /* */ } }, theme);
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await go(page, '/tower');
    });

    test(`head ${theme}`, async ({ page }) => {
      await shot(page, '01_control_tower', theme);
      const inbox = page.getByRole('region', { name: 'Decision inbox' });
      await inbox.getByRole('group', { name: 'Filter decisions' }).getByRole('button', { name: /^Milestone risk/ }).click();
      await inbox.locator('tbody > tr').filter({ hasText: '22K 3S INV H&C Tower' }).first().click();
      await shot(page, '02_decision_drawer', theme);
      await page.keyboard.press('Escape');
      for (const [tab, n] of [['', '03_dashboard_overview'], ['delivery', '04_dashboard_delivery'], ['dependencies', '05_dashboard_dependencies'], ['resources', '06_dashboard_resources'], ['governance', '07_dashboard_governance']] as const) {
        await go(page, `/dashboard${tab ? `?tab=${tab}` : ''}`);
        await shot(page, n, theme);
      }
      await go(page, '/projects');
      for (const [v, n] of [['List', '08_projects_list'], ['Board', '09_projects_board'], ['Timeline', '10_portfolio_timeline']] as const) {
        await page.getByRole('group', { name: 'View' }).getByRole('button', { name: v }).click();
        await shot(page, n, theme);
      }
      await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' }).click();
      await go(page, '/projects/prj-rac-01?tab=timeline');
      await shot(page, '11_project_gantt', theme);
      await go(page, '/ledger');
      await shot(page, '12_delay_ledger', theme);
      await go(page, '/requests?id=req-tdodu-sw');
      await shot(page, '13_request_drawer', theme);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /^Appearance: / }).click();
      await shot(page, '14_appearance_menu', theme);
      await page.keyboard.press('Escape');
    });

    test(`roles ${theme}`, async ({ page }) => {
      await as(page, 'RAC team leader');
      await shot(page, '15_team_workspace', theme);
      await as(page, 'RAC engineer');
      await shot(page, '16_engineer_my_day', theme);
      await page.getByRole('button', { name: 'MHI 15K3S: DV closure' }).first().click();
      await shot(page, '17_work_item_drawer', theme);
      await as(page, 'Electronics software lead');
      await shot(page, '18_supporting_lead', theme);
      await as(page, 'DQA approver');
      await shot(page, '19_dqa_approvals', theme);
      await as(page, 'Lab lead');
      await shot(page, '20_lab_calendar', theme);
      await as(page, 'Management');
      await expect(page).toHaveURL(/#\/dashboard/);
      await shot(page, '21_management_dashboard', theme);
    });
  });
}
test.afterAll(() => { expect(errors).toEqual([]); });
