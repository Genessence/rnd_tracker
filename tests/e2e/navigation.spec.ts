// Phase 03 navigation: each persona lands on its home with exactly one active sidebar item (src/app/nav.ts).
import { expect, test, type Page } from '@playwright/test';

const as = async (page: Page, label: string) => {
  await page.getByRole('button', { name: 'Switch persona' }).click();
  await page.getByRole('menuitem', { name: new RegExp(label) }).click();
};
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const expectActive = async (page: Page, label: string) => {
  const current = sidebar(page).locator('[aria-current="page"]');
  await expect(current).toHaveCount(1);
  await expect(current).toHaveText(label);
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

type Home = [persona: string, url: RegExp, active: string, items: string[]];
const HOMES: Home[] = [
  // Phase 05.1: Dashboard added for the head, team leads, supporting leads and Management (Management's new home).
  ['R&D head', /#\/tower$/, 'Control Tower', ['Control Tower', 'Dashboard', 'Projects', 'Approvals', 'Requests', 'Teams', 'Delay ledger', 'Meetings', 'Labs']],
  ['RAC engineer', /#\/my-day$/, 'My Day', ['My Day', 'My projects', 'My requests', 'Meetings']],
  ['DQA approver', /#\/approvals$/, 'Approvals', ['Approvals', 'My Day', 'Requests', 'Projects', 'Delay ledger']],
  // The lab lead's home is the Labs board; his team workspace comes second.
  ['Lab lead', /#\/labs$/, 'Labs', ['Labs', 'Team workspace', 'Incoming requests', 'Team tasks', 'My Day', 'Projects', 'Workload']],
  ['Management', /#\/dashboard$/, 'Dashboard', ['Dashboard', 'Portfolio', 'Delay ledger']],
];
// Team leads' homes share their route with "Team tasks" / "Workload" (same path, different ?view=).
const TEAM_HOMES: Home[] = [
  ['RAC team leader', /#\/team\/rac$/, 'Team workspace', ['Team workspace', 'Dashboard', 'My Day', 'Projects', 'Team tasks', 'Requests', 'Workload', 'Delay ledger', 'Meetings', 'Labs']],
  ['Electronics software lead', /#\/team\/electronics$/, 'Team workspace', ['Team workspace', 'Dashboard', 'Incoming requests', 'Team tasks', 'My Day', 'Projects', 'Workload', 'Labs']],
];
/** APP BUG (src/app/Shell.tsx:110): NavLink falls back to its own aria-current="page" when passed undefined, and NavLink
 *  ignores the query, so on /team/rac every item to /team/rac[?view=…] is marked current (3 items instead of 1). The
 *  highlight class is right (activeNavKey); only aria-current is wrong. */
const NAV_BUG = 'Shell.tsx:110 marks every same-path nav item aria-current="page"';

const landOnHomes = async (page: Page, homes: Home[]) => {
  await page.goto('/#/tower');
  for (const [persona, url, active, items] of homes) {
    await as(page, persona);
    await expect(page, persona).toHaveURL(url);
    await expectActive(page, active);
    await expect(sidebar(page).getByRole('link')).toHaveText(items);
  }
};

test('each persona lands on its home with the right sidebar item active', async ({ page }) => {
  await landOnHomes(page, HOMES);
});

test('team leads land on their Team workspace with only that item active', async ({ page }) => {
  await landOnHomes(page, TEAM_HOMES);
});

test('team lead: Team tasks and Workload share the team route but only one item is active', async ({ page }) => {
  await page.goto('/#/tower');
  await as(page, 'RAC team leader');
  await expectActive(page, 'Team workspace');

  await sidebar(page).getByRole('link', { name: 'Team tasks' }).click();
  await expect(page).toHaveURL(/#\/team\/rac\?view=tasks$/);
  await expectActive(page, 'Team tasks');
  await expect(page.getByRole('tablist', { name: 'Team views' }).getByRole('tab', { name: 'Tasks', exact: true })).toHaveAttribute('aria-selected', 'true');

  await sidebar(page).getByRole('link', { name: 'Workload' }).click();
  await expect(page).toHaveURL(/#\/team\/rac\?view=workload$/);
  await expectActive(page, 'Workload');

  // A deep link behaves the same as a click.
  await page.goto('/#/team/rac?view=tasks');
  await expectActive(page, 'Team tasks');
  await sidebar(page).getByRole('link', { name: 'Team workspace' }).click();
  await expect(page).toHaveURL(/#\/team\/rac$/);
  await expectActive(page, 'Team workspace');
});

test('electronics lead: Incoming requests deep-links the incoming queue', async ({ page }) => {
  await page.goto('/#/tower');
  await as(page, 'Electronics software lead');
  await sidebar(page).getByRole('link', { name: 'Incoming requests' }).click();
  await expect(page).toHaveURL(/#\/requests\?queue=incoming$/);
  await expectActive(page, 'Incoming requests');
  await expect(page.getByRole('group', { name: 'Queue' }).getByRole('button', { name: /Incoming/ })).toHaveAttribute('aria-pressed', 'true');
});
