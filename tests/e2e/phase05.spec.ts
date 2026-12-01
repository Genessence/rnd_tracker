// Phase 05 e2e: the five demonstration scenarios, loaded from the presenter menu and played through the UI, plus
// repeatability (load → change → load again gives the same start). Fresh browser context per test; demo date 13 Oct.
import { expect, test, type Page } from '@playwright/test';

const as = async (page: Page, label: string) => {
  await page.getByRole('button', { name: 'Switch persona' }).click();
  await page.getByRole('menuitem', { name: new RegExp(label) }).click();
};
const toastSays = (page: Page, text: string | RegExp) => page.getByRole('status').getByText(text).first();
const guide = (page: Page) => page.getByRole('complementary', { name: 'Presenter guide' });

/** Presenter › Load scenario… › Choose › confirm. Leaves the guide open. */
async function loadScenario(page: Page, name: string) {
  await page.getByRole('button', { name: /^Presenter controls/ }).click();
  await page.getByRole('button', { name: 'Load scenario…' }).click();
  await page.getByRole('button', { name: `Choose scenario ${name}` }).click();
  await expect(page.getByText('Loading replaces all current demo data')).toBeVisible();
  await page.getByRole('button', { name: 'Replace demo data and load' }).click();
  await expect(toastSays(page, `Scenario loaded: ${name}`)).toBeVisible();
  await expect(guide(page).getByRole('heading', { name })).toBeVisible();
}
const verified = (page: Page, done: number, total: number) => expect(guide(page).getByText(`${done} / ${total} verified steps done`)).toBeVisible();
/** Drawers sit above the guide; close any open one first. */
const closeGuide = async (page: Page) => { await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Close presenter guide' }).click(); };
const openGuide = async (page: Page) => {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Presenter controls/ }).click();
  await page.getByRole('button', { name: 'Presenter guide' }).click();
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  page.on('pageerror', (e) => { throw e; });
  await page.goto('/#/tower');
});

test('presenter menu: scenario launcher needs confirmation; reset needs confirmation; scenarios are repeatable', async ({ page }) => {
  test.setTimeout(90_000);
  await page.getByRole('button', { name: /^Presenter controls/ }).click();
  for (const name of ['Demo scenarios', 'Demo clock', 'Developer utilities']) await expect(page.getByText(name, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Load scenario…' }).click();
  await expect(page.getByRole('button', { name: /^Choose scenario/ })).toHaveCount(5);
  await page.getByRole('button', { name: 'Choose scenario Shared model dependency' }).click();
  await page.getByRole('button', { name: 'Back' }).click(); // nothing loaded yet
  await page.keyboard.press('Escape');
  await expect(guide(page)).toHaveCount(0);

  await loadScenario(page, 'Shared model dependency');
  await expect(page).toHaveURL(/#\/programmes\/prg-tdodu$/);
  await verified(page, 0, 6);
  await closeGuide(page);
  // Change something, then load the same scenario again: the same start.
  await as(page, 'Electronics software lead');
  await page.goto('/#/requests?id=req-tdodu-sw');
  await page.getByRole('dialog', { name: 'Common inverter controller drive software' }).getByRole('button', { name: /^Propose \d/ }).click();
  await page.keyboard.press('Escape');
  await openGuide(page);
  await verified(page, 1, 6);
  await loadScenario(page, 'Shared model dependency');
  await verified(page, 0, 6);
  await closeGuide(page);

  // Reset asks first and keeps view preferences.
  await page.getByRole('button', { name: /^Presenter controls/ }).click();
  await page.getByRole('button', { name: 'Reset demo…' }).click();
  await expect(page.getByRole('dialog', { name: 'Reset demo' })).toContainText('View preferences');
  await page.getByRole('dialog', { name: 'Reset demo' }).getByRole('button', { name: 'Reset demo' }).click();
  await expect(toastSays(page, 'Demo reset to 13 Oct')).toBeVisible();
  await openGuide(page);
  await expect(guide(page)).toContainText('No scenario loaded');
});

test('Scenario 03: shared support requirement through the UI: allocate, commit, accept, revise, deliver, confirm', async ({ page }) => {
  test.setTimeout(120_000);
  await loadScenario(page, 'Shared model dependency');
  await closeGuide(page);
  const shared = page.getByRole('link', { name: /Common inverter controller drive software/ });
  await expect(shared).toContainText(/Affects .*3\.0 TR.*, .*5\.0 TR/);

  // Electronics allocates the common work once, then proposes a date.
  await as(page, 'Electronics software lead');
  await page.goto('/#/team/electronics?view=requests');
  const row = page.getByRole('row').filter({ hasText: 'Common inverter controller drive software' }).first();
  await row.getByRole('button', { name: 'Allocate' }).click();
  await row.getByRole('combobox', { name: 'Allocate Common inverter controller drive software' }).selectOption({ index: 1 });
  await expect(toastSays(page, /^Allocated to /)).toBeVisible();
  await page.goto('/#/requests?id=req-tdodu-sw');
  const drawer = page.getByRole('dialog', { name: 'Common inverter controller drive software' });
  await drawer.getByRole('button', { name: /^Propose \d/ }).click();
  await expect(toastSays(page, /^Proposed /)).toBeVisible();

  // RAC accepts for both models (primary consumer, POC policy).
  await as(page, 'RAC team leader');
  await page.goto('/#/requests?id=req-tdodu-sw');
  await drawer.getByRole('button', { name: /^Accept/ }).first().click();
  await expect(toastSays(page, /Accepted/)).toBeVisible();

  // Electronics revises the accepted commitment with a reason, booked to Electronics.
  await as(page, 'Electronics software lead');
  await page.goto('/#/requests?id=req-tdodu-sw');
  await drawer.getByRole('button', { name: 'Revise commitment…' }).click();
  await drawer.getByLabel('New date').fill('2026-11-20'); // past both models' 2.3.8 dates (20 Oct and 17 Nov)
  await drawer.getByRole('button', { name: 'Firmware / software' }).click();
  await drawer.getByLabel('Days lost are booked to').selectOption('electronics');
  await drawer.getByRole('button', { name: /^Move to / }).click();
  await expect(toastSays(page, /^Moved to /)).toBeVisible();

  // Both models' 2.3.8 forecasts moved; one root cause.
  await openGuide(page);
  await verified(page, 4, 6);
  await expect(guide(page).getByRole('listitem').filter({ hasText: 'Revise the accepted date later' }).getByText('Done')).toBeVisible();
  await closeGuide(page);
  await page.goto('/#/ledger');
  await expect(page.getByText(/Electronics/).first()).toBeVisible();

  // Deliver, confirm receipt: both models unblocked.
  await page.goto('/#/requests?id=req-tdodu-sw');
  await drawer.getByRole('button', { name: 'Mark delivered' }).click();
  await expect(toastSays(page, /^Delivered/)).toBeVisible();
  await as(page, 'RAC team leader');
  await page.goto('/#/requests?id=req-tdodu-sw');
  await drawer.getByRole('button', { name: 'Confirm received' }).click();
  await expect(toastSays(page, /^Received/)).toBeVisible();
  await openGuide(page);
  await verified(page, 6, 6);
  await closeGuide(page);
  await page.goto('/#/programmes/prg-tdodu');
  await expect(page.getByRole('link', { name: /Common inverter controller drive software/ })).toHaveCount(0);
});

test('Scenario 01: cross-department delay from blocker to recovery', async ({ page }) => {
  test.setTimeout(180_000);
  await loadScenario(page, 'Cross-department delay');
  await closeGuide(page);
  const SAC = '/#/projects/prj-rac-04';
  const openItem = async (name: string) => {
    await page.goto(`${SAC}?tab=activities`);
    await page.getByRole('table', { name: 'Activities' }).getByRole('button', { name, exact: true }).click();
    return page.getByRole('dialog').filter({ hasText: name }).first();
  };

  // Engineer raises a blocker to Electronics on 3.7.9.
  await as(page, 'RAC engineer');
  let item = await openItem('DV machine software validation & closer');
  await item.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Raise request' }).click();
  const form = page.getByRole('dialog', { name: 'Raise request' });
  await form.getByLabel('What do you need').fill('Inverter controller software');
  await form.getByLabel('Send to').selectOption('electronics');
  await form.getByRole('button', { name: 'Raise request' }).click();
  await expect(toastSays(page, 'Request raised to Electronics')).toBeVisible();
  const req = page.getByRole('dialog', { name: 'Inverter controller software' });

  // Electronics acknowledges and proposes; RAC accepts; Electronics revises with a reason.
  await as(page, 'Electronics software lead');
  await page.goto(page.url().replace(/#\/.*/, '#/requests?queue=incoming'));
  await page.getByRole('button', { name: /Inverter controller software/ }).first().click();
  await req.getByRole('button', { name: 'Acknowledge' }).click();
  await req.getByRole('button', { name: /^Propose \d/ }).click();
  const rid = new URL(page.url().replace('#/', '')).searchParams.get('id');
  await as(page, 'RAC engineer');
  await page.goto(`/#/requests?id=${rid}`);
  await req.getByRole('button', { name: /^Accept/ }).first().click();
  await as(page, 'Electronics software lead');
  await page.goto(`/#/requests?id=${rid}`);
  await req.getByRole('button', { name: 'Revise commitment…' }).click();
  await req.getByLabel('New date').fill('2026-11-02');
  await req.getByRole('button', { name: 'Firmware / software' }).click();
  await req.getByLabel('Days lost are booked to').selectOption('electronics');
  await req.getByRole('button', { name: 'Move to 2 Nov' }).click();
  await expect(toastSays(page, 'Moved to 2 Nov: Inverter controller software')).toBeVisible();

  // Successor moves, parallel lab branch does not (guide checks the stored dates).
  await openGuide(page);
  await expect(guide(page).getByRole('listitem').filter({ hasText: 'Open the project Gantt' }).getByText('Done')).toBeVisible();
  await expect(guide(page).getByRole('listitem').filter({ hasText: 'Open the delay ledger' }).getByText('Done')).toBeVisible();
  await closeGuide(page);
  await page.goto(`${SAC}?tab=timeline`);
  await expect(page.getByRole('toolbar', { name: 'Timeline controls' })).toBeVisible();

  // Head: milestone risk → ask for a recovery plan; the TL gets the follow-up.
  await as(page, 'R&D head');
  const inbox = page.getByRole('region', { name: 'Decision inbox' });
  await inbox.getByRole('group', { name: 'Filter decisions' }).getByRole('button', { name: /^Milestone risk/ }).click();
  const risk = inbox.locator('tbody > tr').filter({ hasText: 'SAC 12K 5S H&C' }).first();
  await expect(risk).toContainText(/DV closure delayed by \d+ days/);
  await risk.click();
  const dd = page.getByRole('dialog').filter({ hasText: 'Decision requested' }).first();
  await dd.getByRole('button', { name: 'Request recovery plan' }).click();
  await dd.getByLabel('Note').fill('Parallel bench validation');
  await dd.getByRole('button', { name: 'Request recovery plan' }).click();
  await expect(toastSays(page, /^Request recovery plan/)).toBeVisible();
  await page.keyboard.press('Escape');

  // Delivery, receipt, completion.
  await as(page, 'Electronics software lead');
  await page.goto(`/#/requests?id=${rid}`);
  await req.getByRole('button', { name: 'Mark delivered' }).click();
  await as(page, 'RAC engineer');
  await page.goto(`/#/requests?id=${rid}`);
  await req.getByRole('button', { name: 'Confirm received' }).click();
  await expect(toastSays(page, /^Received/)).toBeVisible();
  item = await openItem('DV machine software validation & closer');
  await item.getByRole('button', { name: 'Complete' }).click();
  await expect(toastSays(page, /^Completed: /)).toBeVisible();

  // TL re-forecasts DV sign-off inside the milestone after recovery: the head's exception clears.
  await as(page, 'RAC team leader');
  item = await openItem('DV Signed off');
  await item.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Move forecast' }).click();
  await item.getByLabel('New forecast').fill('2026-10-29');
  await item.getByRole('radio', { name: 'Capacity' }).click();
  await item.getByRole('button', { name: 'Move forecast' }).click();
  await expect(toastSays(page, /^Forecast /)).toBeVisible();
  await openGuide(page);
  await verified(page, 12, 12);
});

test('Scenario 02: DV gate with a returned deliverable and an accountable correction, then Go to PP', async ({ page }) => {
  test.setTimeout(180_000);
  await loadScenario(page, 'Manufacturing stage gate');
  await closeGuide(page);
  const gate = '/#/projects/prj-rac-04?tab=gates';
  const D1 = '3.6.1 DV machine test plan signed off';
  const D2 = '3.8 DV Signed off';
  const addSample = async (label: string) => {
    await page.getByRole('button', { name: `Add evidence: ${label}` }).click();
    await page.getByRole('button', { name: 'Add sample' }).click();
    await expect(toastSays(page, /^Evidence added/)).toBeVisible();
  };

  await as(page, 'RAC engineer');
  await page.goto(gate);
  await addSample(D2);
  await page.getByRole('button', { name: `Submit for review: ${D2}` }).click();
  await expect(toastSays(page, `Submitted for review: ${D2}`)).toBeVisible();

  await as(page, 'DQA approver');
  await page.getByRole('group', { name: 'Queue' }).getByRole('button', { name: /^Deliverables/ }).click();
  await page.getByRole('button', { name: `Return deliverable: ${D1}` }).click();
  await page.getByLabel(`Observation for ${D1}`).fill('Add the 52 °C ambient condition');
  await page.getByRole('button', { name: 'Return for correction' }).click();
  await expect(toastSays(page, `Returned: ${D1}`)).toBeVisible();

  // Corrective work on My Day, linked on the deliverable; resubmit with new evidence.
  await as(page, 'RAC engineer');
  await page.getByRole('group', { name: /View/ }).getByRole('button', { name: 'All' }).click();
  await expect(page.getByRole('button', { name: /^Correct 3\.6\.1 .*rev 1.*52 °C/ }).first()).toBeVisible();
  await page.goto(gate);
  await expect(page.getByText('Corrective work').first()).toBeVisible();
  await addSample(D1);
  await page.getByRole('button', { name: `Resubmit: ${D1}` }).click();
  await expect(toastSays(page, `Submitted for review: ${D1}`)).toBeVisible();

  await as(page, 'DQA approver');
  await page.goto(gate);
  for (const d of [D1, D2]) {
    await page.getByRole('button', { name: `Approve deliverable: ${d}` }).click();
    await expect(toastSays(page, `Deliverable approved: ${d}`)).toBeVisible();
  }

  await as(page, 'RAC team leader');
  await page.goto(gate);
  await expect(page.getByText(/Ready · next: PP/)).toBeVisible();
  await page.getByRole('button', { name: 'Request gate review' }).click();
  await expect(toastSays(page, 'Gate review asked: DV')).toBeVisible();

  await as(page, 'DQA approver');
  await page.getByRole('button', { name: 'SAC 12K 5S H&C' }).click();
  await page.getByRole('dialog', { name: /DV gate/ }).getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(toastSays(page, /^Approve: /)).toBeVisible();
  await page.keyboard.press('Escape');

  await as(page, 'R&D head');
  await page.goto('/#/approvals');
  await page.getByRole('button', { name: 'SAC 12K 5S H&C' }).click();
  await page.getByRole('dialog', { name: /DV gate/ }).getByRole('button', { name: 'Go', exact: true }).click();
  await expect(toastSays(page, /^Go: /)).toBeVisible();
  await page.keyboard.press('Escape');
  await openGuide(page);
  await verified(page, 7, 7);
  await closeGuide(page);

  await page.goto('/#/projects');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Board' }).click();
  await expect(page.getByRole('region', { name: 'Project board' }).getByRole('region', { name: /^PP: / }).locator('a[href="#/projects/prj-rac-04"]')).toBeVisible();
});

test('Scenario 04: lab conflict is refused, the next free slot is booked and the linked forecast moves', async ({ page }) => {
  test.setTimeout(120_000);
  await loadScenario(page, 'Resource and lab bottleneck');
  await closeGuide(page);
  await expect(page).toHaveURL(/#\/labs$/);
  const row = page.getByRole('row').filter({ hasText: 'DV PSY test (SAC 12K 5S H&C)' }).first();
  // The conflict is shown before anyone books: the row names the overlapping booking and offers the next free slot.
  await expect(row).toContainText('Overlaps Stress test (4Tr 3S INV)');
  await expect(row.getByRole('button', { name: 'Book', exact: true })).toHaveCount(0);
  await openGuide(page);
  await verified(page, 0, 3);
  await closeGuide(page);
  await row.getByRole('button', { name: /^Book \d/ }).click();
  await expect(toastSays(page, /^Booked /)).toBeVisible();
  await openGuide(page);
  await expect(guide(page).getByRole('listitem').filter({ hasText: 'Book the suggested slot' }).getByText('Done')).toBeVisible();
  await expect(guide(page).getByRole('listitem').filter({ hasText: 'Show the linked activity on the Gantt' }).getByText('Done')).toBeVisible();
});

test('Scenario 05 starts on the team page; the wizard flow itself is covered by phase04 test A', async ({ page }) => {
  await loadScenario(page, 'New product development');
  await expect(page).toHaveURL(/#\/team\/rac$/);
  await closeGuide(page);
  await expect(page.getByRole('button', { name: 'New project' }).first()).toBeVisible();
  await openGuide(page);
  await verified(page, 0, 2);
});
