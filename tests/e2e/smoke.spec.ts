import { expect, test } from '@playwright/test';

const ROUTES = ['/styleguide', '/debug', '/tower'];

for (const route of ROUTES) {
  test(`renders #${route} without console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/#${route}`);
    await expect(page.locator('h1')).toBeVisible();
    await page.screenshot({ path: `tests/screens${route.replace(/\//g, '_')}.png`, fullPage: true });
    expect(errors).toEqual([]);
  });
}

test('date change inside the milestone: engineer asks, team lead approves, head never sees it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const as = async (label: string) => {
    await page.getByRole('button', { name: 'Switch persona' }).click();
    await page.getByRole('menuitem', { name: new RegExp(label) }).click();
  };
  await page.goto('/#/tower');
  await as('RAC engineer');
  await page.goto('/#/my-day');
  await page.getByRole('button', { name: /Waiting on/ }).nth(3).click();
  await page.getByRole('tab', { name: 'Head / TL' }).click();
  await page.getByRole('button', { name: /Date extension/ }).click();
  await expect(page.getByText('Approver: Satbir Singh')).toBeVisible();
  await page.locator('textarea').fill('Fixture rework');
  await page.getByRole('button', { name: /^Send to team lead/ }).click();
  await as('RAC team leader');
  await page.goto('/#/my-day');
  await page.getByRole('button', { name: /^Approve 20 Oct/ }).click(); // one click, no note needed
  await expect(page.getByRole('status').getByText(/Approve 20 Oct/)).toBeVisible();
  await expect(page.getByText('Fixture rework')).toHaveCount(0);
  await as('R&D head');
  await expect(page.getByText('Fixture rework')).toHaveCount(0);
});

test('Ctrl+K finds a project and opens it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/tower');
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox', { name: 'Search' }).fill('MHI 2028');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/projects\/prj-rac-01/);
});
