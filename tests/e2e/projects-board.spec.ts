// Phase 03 Projects: List / Board share one filtered data source (URL params); the board is read-only and a project
// changes column only through the real stage-gate workflow (TL requests → DQA co-approves → head decides Go).
// Fresh browser context per test = seed state; demo clock 13 Oct 2026.
import { expect, test, type Page } from '@playwright/test';

const PID = 'prj-rac-01';
const NAME = 'MHI 2028 BEE line-up (5 models)';

const as = async (page: Page, label: string) => {
  await page.getByRole('button', { name: 'Switch persona' }).click();
  await page.getByRole('menuitem', { name: new RegExp(label) }).click();
};
const toastSays = (page: Page, text: string | RegExp) => page.getByRole('status').getByText(text).first();
const view = (page: Page, name: 'List' | 'Board') => page.getByRole('group', { name: 'View' }).getByRole('button', { name });
const listRows = (page: Page) => page.getByRole('table', { name: 'Projects' }).locator('tbody > tr');
const board = (page: Page) => page.getByRole('region', { name: 'Project board' });
const columns = (page: Page) => board(page).locator('section[aria-label]');
/** { "DV": 15, ... } from the column labels ("DV: 15"). */
const columnCounts = async (page: Page) => {
  const out: Record<string, number> = {};
  for (const l of await columns(page).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!))) {
    const m = /^(.*): (\d+)$/.exec(l)!;
    out[m[1]] = Number(m[2]);
  }
  return out;
};
const sum = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('list and board show the same filtered projects; board is read-only and opens the project', async ({ page }) => {
  await page.goto('/#/projects');
  await expect(view(page, 'List')).toHaveAttribute('aria-pressed', 'true');

  // Visible stage name in the Stage column.
  const mhi = listRows(page).filter({ has: page.getByRole('link', { name: NAME }) });
  await expect(mhi.locator('td').nth(1)).toHaveText(/^DV/);
  await expect(mhi.locator('td').nth(1).getByText('DV', { exact: true })).toBeVisible();

  // Team filter: RAC only, kept in the URL.
  const all = await listRows(page).count();
  await page.getByLabel('Team').selectOption('rac');
  await expect(page).toHaveURL(/[?&]team=rac/);
  const rac = await listRows(page).count();
  expect(rac).toBeGreaterThan(0);
  expect(rac).toBeLessThan(all);
  for (const r of await listRows(page).all()) await expect(r.locator('td').first()).toContainText('RAC');
  await expect(mhi).toBeVisible();

  // Board: same rows (sum of column counts == list rows), filter still applied.
  await view(page, 'Board').click();
  await expect(view(page, 'Board')).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/[?&]team=rac/);
  await expect(board(page)).toBeVisible();
  expect(sum(await columnCounts(page))).toBe(rac);
  await expect(board(page).getByRole('link')).toHaveCount(rac);

  // Health filter on the board, then back to the list: the two views still agree.
  await page.getByLabel('Health').selectOption('amber');
  await expect(page).toHaveURL(/[?&]health=amber/);
  await expect(page).toHaveURL(/[?&]team=rac/);
  const amberOnBoard = sum(await columnCounts(page));
  await view(page, 'List').click();
  const amberRows = amberOnBoard === 0 ? 0 : await listRows(page).count();
  expect(amberRows).toBe(amberOnBoard);
  await expect(page).toHaveURL(/[?&]health=amber/);
  await page.getByLabel('Health').selectOption('');
  await view(page, 'Board').click();

  // The view choice sticks across reloads (localStorage), filters come back from the URL.
  await page.reload();
  await expect(view(page, 'Board')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Team')).toHaveValue('rac');

  // No drag and drop: cards are plain links, nothing is draggable.
  await expect(board(page).locator('[draggable="true"]')).toHaveCount(0);
  await expect(board(page).locator('[draggable]:not([draggable="false"]):not(a)')).toHaveCount(0);
  const dv = board(page).getByRole('region', { name: /^DV: \d+$/ });
  const card = dv.getByRole('link', { name: new RegExp(`^${NAME.replace(/[()]/g, '\\$&')}`) });
  await expect(card).toHaveAttribute('href', `#/projects/${PID}`);
  await card.click();
  await expect(page).toHaveURL(new RegExp(`#/projects/${PID}$`));
  await expect(page.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
});

test('a stage moves on the board only through the gate workflow (TL → DQA → head Go)', async ({ page }) => {
  test.setTimeout(120_000);
  // Guard against the earlier ApprovalsPage selector loop (Maximum update depth) that blanked the app after decisions.
  const crashes: string[] = [];
  page.on('pageerror', (e) => crashes.push(e.message));
  const gate = `/#/projects/${PID}?tab=gates`;
  const requestGate = page.getByRole('button', { name: 'Request gate review' });

  await page.goto('/#/projects');
  await view(page, 'Board').click();
  const before = await columnCounts(page);
  expect(before.DV).toBeGreaterThan(0);
  await expect(board(page).getByRole('region', { name: /^DV: / }).locator(`a[href="#/projects/${PID}"]`)).toBeVisible();

  // Non-permitted personas cannot complete deliverables or request the gate.
  for (const persona of ['RAC engineer', 'DQA approver', 'Management']) {
    await as(page, persona);
    await page.goto(gate);
    await expect(page.getByRole('heading', { name: 'Gate review' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark done' })).toHaveCount(0);
    await expect(requestGate).toHaveCount(0);
  }

  // Team lead finishes the open DV deliverables and submits each with evidence; still not requestable.
  await as(page, 'RAC team leader');
  await page.goto(gate);
  await expect(requestGate).toBeDisabled();
  const markDone = page.getByRole('button', { name: 'Mark done' });
  const open = await markDone.count();
  expect(open).toBeGreaterThan(0);
  for (let i = 0; i < open; i++) {
    await markDone.first().click();
    await expect(markDone).toHaveCount(open - i - 1);
  }
  const addEvidence = page.getByRole('button', { name: /^Add evidence/ });
  const toSubmit = await addEvidence.count();
  expect(toSubmit).toBeGreaterThan(0);
  for (let i = 0; i < toSubmit; i++) {
    await addEvidence.first().click();
    await page.getByRole('button', { name: 'Add sample' }).click();
    await page.getByRole('button', { name: /^Submit for review/ }).first().click();
    await expect(addEvidence).toHaveCount(toSubmit - i - 1);
  }
  await expect(requestGate).toBeDisabled(); // submitted is not approved

  // DQA approves the submitted deliverables from its Deliverables queue.
  await as(page, 'DQA approver');
  await page.getByRole('group', { name: 'Queue' }).getByRole('button', { name: /^Deliverables/ }).click();
  // Scoped to this project's panel: the demo data also has a SAC 12K 5S H&C deliverable waiting for DQA.
  const approveDel = page.locator('section').filter({ has: page.getByRole('link', { name: NAME, exact: true }) }).getByRole('button', { name: /^Approve deliverable/ });
  await expect(approveDel).toHaveCount(toSubmit);
  for (let i = 0; i < toSubmit; i++) {
    await approveDel.first().click();
    await expect(approveDel).toHaveCount(toSubmit - i - 1);
  }

  await as(page, 'RAC team leader');
  await page.goto(gate);
  await expect(page.getByText(/Ready · next: PP/)).toBeVisible();
  await requestGate.click();
  await expect(toastSays(page, 'Gate review asked: DV')).toBeVisible();
  await expect(page.getByText(/Waiting for .* since/)).toBeVisible();

  // The head cannot decide yet: it sits with the co-approver and the drawer offers no decision.
  await as(page, 'R&D head');
  await page.goto('/#/approvals');
  const queue = page.getByRole('group', { name: 'Queue' });
  await expect(queue.getByRole('button', { name: /^Awaiting decision/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: NAME })).toHaveCount(0);
  await queue.getByRole('button', { name: /^With co-approver/ }).click();
  await expect(page.getByRole('button', { name: NAME })).toBeVisible();

  // An engineer has nothing to approve.
  await as(page, 'RAC engineer');
  await page.goto('/#/approvals');
  await expect(page.getByRole('button', { name: NAME })).toHaveCount(0);

  // DQA co-approves on its Approvals home.
  await as(page, 'DQA approver');
  await expect(page).toHaveURL(/#\/approvals$/);
  await expect(page.getByRole('group', { name: 'Queue' }).getByRole('button', { name: /^Pending/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: NAME }).click();
  const dqaDrawer = page.getByRole('dialog', { name: /DV gate/ });
  await dqaDrawer.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(toastSays(page, /^Approve: /)).toBeVisible();
  expect(crashes).toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByRole('group', { name: 'Queue' }).getByRole('button', { name: /^Approved/ }).click();
  await expect(page.getByRole('button', { name: NAME })).toBeVisible();

  // Head records Go.
  await as(page, 'R&D head');
  await page.goto('/#/approvals');
  await page.getByRole('button', { name: NAME }).click();
  await page.getByRole('dialog', { name: /DV gate/ }).getByRole('button', { name: 'Go', exact: true }).click();
  await expect(toastSays(page, /^Go: /)).toBeVisible();
  expect(crashes).toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByRole('group', { name: 'Queue' }).getByRole('button', { name: /^Decided/ }).click();
  await expect(page.getByRole('button', { name: NAME })).toBeVisible();

  // Back on the board the project sits in the next stage column.
  await page.goto('/#/projects');
  await expect(view(page, 'Board')).toHaveAttribute('aria-pressed', 'true');
  const after = await columnCounts(page);
  expect(after.DV).toBe(before.DV - 1);
  expect(after.PP).toBe(before.PP + 1);
  expect(sum(after)).toBe(sum(before));
  await expect(board(page).getByRole('region', { name: /^PP: / }).locator(`a[href="#/projects/${PID}"]`)).toBeVisible();
  await expect(board(page).getByRole('region', { name: /^DV: / }).locator(`a[href="#/projects/${PID}"]`)).toHaveCount(0);
});
