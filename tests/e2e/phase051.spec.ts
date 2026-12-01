// Phase 05.1 e2e: appearance (Light / Dark / System) persists across reload, persona switch and Reset demo; the Control
// Tower is decision-first; Dashboard counts drill down to lists with the same number; Management stays read-only.
import { expect, test, type Page } from '@playwright/test';

const as = async (page: Page, label: string) => {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Switch persona' }).click();
  await page.getByRole('menuitem', { name: new RegExp(label) }).click();
};
const theme = (page: Page) => page.locator('html').getAttribute('data-theme');
const appearance = async (page: Page, option: 'Light' | 'Dark' | 'System') => {
  await page.getByRole('button', { name: /^Appearance: / }).click();
  await page.getByRole('menuitemradio', { name: option }).click();
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  page.on('pageerror', (e) => { throw e; });
  await page.goto('/#/tower');
});

test('appearance: Light default, Dark and System; survives reload, persona switch and Reset demo', async ({ page }) => {
  expect(await theme(page)).toBe('light');
  await expect(page.getByRole('button', { name: 'Appearance: Light' })).toBeVisible();
  await appearance(page, 'Dark');
  expect(await theme(page)).toBe('dark');
  await page.reload();
  expect(await theme(page)).toBe('dark');
  await as(page, 'RAC engineer');
  expect(await theme(page)).toBe('dark');
  await page.getByRole('button', { name: /^Presenter controls/ }).click();
  await page.getByRole('button', { name: 'Reset demo…' }).click();
  await page.getByRole('dialog', { name: 'Reset demo' }).getByRole('button', { name: 'Reset demo' }).click();
  expect(await theme(page)).toBe('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await appearance(page, 'System');
  expect(await theme(page)).toBe('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => theme(page)).toBe('dark');
  // Collapsed rail keeps the control (icon only).
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(page.getByRole('button', { name: 'Appearance: System' })).toBeVisible();
});

test('Control Tower: Needs action first; the banner count is the queue count and Review decisions opens it', async ({ page }) => {
  const banner = page.getByRole('region', { name: 'Attention' });
  await expect(banner).toBeVisible();
  const title = (await banner.locator('p').first().textContent())!;
  const n = Number(title.match(/^(\d+)/)![1]);
  const inbox = page.getByRole('region', { name: 'Decision inbox' });
  await expect(inbox.getByRole('tab', { name: /^Needs action/ })).toHaveAttribute('aria-selected', 'true');
  await expect(inbox.getByRole('tab', { name: /^Needs action/ })).toContainText(String(n));
  await expect(page.getByRole('region', { name: 'Decision summary' }).getByRole('button', { name: new RegExp(`^Needs action ${n}`) })).toBeVisible();
  // Portfolio analytics are no longer on the Tower.
  await expect(page.getByText('Portfolio metrics')).toHaveCount(0);
  await inbox.getByRole('tab', { name: /^Following up/ }).click();
  await banner.getByRole('button', { name: 'Review decisions' }).click();
  await expect(inbox.getByRole('tab', { name: /^Needs action/ })).toHaveAttribute('aria-selected', 'true');
  await expect(inbox).toBeFocused();
});

test('Dashboard: KPI drill-downs open project lists with the same count; tabs render', async ({ page }) => {
  await page.goto('/#/dashboard');
  const kpis = page.getByRole('region', { name: 'Project health' });
  for (const label of ['On track', 'At risk', 'Delayed', 'Unknown']) {
    await page.goto('/#/dashboard');
    const tile = kpis.getByRole('link', { name: new RegExp(`^${label}`) });
    const n = Number((await tile.locator('.text-kpi').textContent())!.trim());
    await tile.click();
    await expect(page).toHaveURL(/#\/projects\?/);
    await expect(page.getByRole('table', { name: 'Projects' }).locator('tbody > tr')).toHaveCount(n);
  }
  await page.goto('/#/dashboard');
  for (const t of ['Delivery', 'Dependencies', 'Resources', 'Governance'])
    await page.getByRole('tablist', { name: 'Dashboard sections' }).getByRole('tab', { name: t }).click();
  await expect(page.getByText('September history (13 Oct deck)')).toHaveCount(0); // Governance shown, Resources hidden
});

test('team lead Dashboard opens on the own team; Management Dashboard has no mutation controls', async ({ page }) => {
  await as(page, 'RAC team leader');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Dashboard' }).click();
  await expect(page).toHaveURL(/#\/dashboard\?team=rac/);
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await as(page, 'Management');
  await expect(page).toHaveURL(/#\/dashboard$/);
  for (const name of [/New project/, /Add task/, /Raise request/, /Approve/, /Review decisions/]) await expect(page.getByRole('button', { name })).toHaveCount(0);
  await as(page, 'RAC engineer');
  await page.goto('/#/dashboard');
  await expect(page).toHaveURL(/#\/my-day/);
});
