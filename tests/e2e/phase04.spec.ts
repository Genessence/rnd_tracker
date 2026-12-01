// Phase 04 e2e: guided project creation, dependency delay → timeline + head, deliverable review → final gate, and the
// List / Board / Timeline views on one filtered data source. Fresh browser context per test = seed; demo date 13 Oct 2026.
import { expect, test, type Page } from '@playwright/test';

const as = async (page: Page, label: string) => {
  await page.getByRole('button', { name: 'Switch persona' }).click();
  await page.getByRole('menuitem', { name: new RegExp(label) }).click();
};
const toastSays = (page: Page, text: string | RegExp) => page.getByRole('status').getByText(text).first();
const view = (page: Page, name: 'List' | 'Board' | 'Timeline') => page.getByRole('group', { name: 'View' }).getByRole('button', { name });
const listRows = (page: Page) => page.getByRole('table', { name: 'Projects' }).locator('tbody > tr');
const board = (page: Page) => page.getByRole('region', { name: 'Project board' });
const timeline = (page: Page) => page.getByRole('region', { name: 'Project timeline' });
/** Projects shown by the current view. */
const shown = async (page: Page, v: 'List' | 'Board' | 'Timeline') => {
  await view(page, v).click();
  await expect(view(page, v)).toHaveAttribute('aria-pressed', 'true');
  if (v === 'List') return listRows(page).count();
  const region = v === 'Board' ? board(page) : timeline(page);
  await expect(region).toBeVisible();
  return region.getByRole('link').count();
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('A: RAC team leader creates a mother project with two models through the wizard', async ({ page }) => {
  test.setTimeout(120_000);
  const NAME = 'E2E Split 2029';
  await page.goto('/#/projects');
  await as(page, 'RAC team leader');
  await page.goto('/#/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  const dlg = page.getByRole('dialog', { name: 'New project' });
  const next = dlg.getByRole('button', { name: 'Next' });
  const step = (n: string) => expect(dlg.getByRole('navigation', { name: 'Steps' }).locator('[aria-current="step"]')).toHaveText(n);

  // 1 Details: Next refuses without a name.
  await step('1Details');
  await next.click();
  await expect(dlg.getByRole('alert')).toContainText('Give the project a name');
  await dlg.getByLabel('Project name').fill(NAME);
  await dlg.getByLabel('Customer').fill('Demo OEM');
  await dlg.getByLabel('Product family').fill('Split AC');
  await expect(dlg.getByLabel('Owning team')).toBeDisabled(); // a lead creates for his own team
  await expect(dlg.getByLabel('Project type')).toHaveValue('NPD');
  // Variant proposes skipping Proto: flagged for the R&D head; back to Full NPD for this project.
  await dlg.getByLabel('Project type').selectOption({ label: 'Variant' });
  await next.click();
  await step('2Models');
  await next.click();
  await step('3Workflow');
  await expect(dlg.getByText('Needs R&D head approval').first()).toBeVisible();
  await dlg.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: /Details$/ }).click();
  await dlg.getByLabel('Project type').selectOption({ label: 'Full NPD' });
  await next.click();

  // 2 Models: a mother project needs two named models.
  await step('2Models');
  await dlg.getByRole('group', { name: 'Structure' }).getByRole('button', { name: 'Mother project' }).click();
  await next.click();
  await expect(dlg.getByRole('alert')).toContainText('A mother project needs at least two models');
  const names = dlg.getByLabel('Model name');
  await names.nth(0).fill('E2E 1.5T');
  await dlg.getByLabel('Capacity').nth(0).fill('1.5 TR');
  await names.nth(1).fill('E2E 2.0T');
  await dlg.getByLabel('Capacity').nth(1).fill('2.0 TR');
  await next.click();

  // 3 Workflow: full NPD keeps every stage, nothing for the head to approve.
  await step('3Workflow');
  await expect(dlg.getByText('Needs R&D head approval')).toHaveCount(0);
  await next.click();

  // 4 Milestones: an impossible target is refused, a feasible one passes.
  await step('4Milestones');
  await expect(dlg.getByLabel('Project start')).toHaveValue('2026-10-13');
  await dlg.getByLabel('Target production release').fill('2026-11-01');
  await expect(dlg.getByRole('alert').first()).toBeVisible();
  await next.click();
  await step('4Milestones');
  await dlg.getByLabel('Target production release').fill('2028-12-31');
  await expect(dlg.getByText(/^Production release/)).toBeVisible();
  await next.click();

  // 5 Team: Jatin participates; suggestions spread team-member activities over the engineers picked.
  await step('5Team');
  await dlg.getByRole('checkbox', { name: /Jatin Sharma/ }).check();
  await dlg.getByRole('button', { name: 'Use suggestions' }).click();
  await expect(dlg.getByRole('region', { name: 'Activity owners' })).toContainText(/[1-9]\d* assigned/);
  await next.click();

  // 6 Review → Publish: one project per model, the first one opens.
  await step('6Review');
  await expect(dlg.getByText('E2E 1.5T · 1.5 TR, E2E 2.0T · 2.0 TR')).toBeVisible();
  await expect(dlg.getByText('per model (2 projects)', { exact: false })).toBeVisible();
  await dlg.getByRole('button', { name: 'Publish project' }).click();
  await expect(toastSays(page, '2 projects published')).toBeVisible();
  await expect(page).toHaveURL(/#\/projects\/[^?]+\?started=1$/);
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(NAME) })).toBeVisible();
  await expect(page.getByRole('tablist', { name: 'Project views' })).toBeVisible();

  // The assigned engineer sees an activity of the new project on My Day (All).
  await as(page, 'RAC engineer');
  await expect(page).toHaveURL(/#\/my-day/);
  await page.getByRole('group', { name: /View/ }).getByRole('button', { name: 'All' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: NAME }).first()).toBeVisible();

  // Both models appear in List, Board and Timeline (same count).
  await as(page, 'RAC team leader');
  await page.goto(`/#/projects?q=${encodeURIComponent(NAME)}`);
  await expect(page.getByLabel('Search projects')).toHaveValue(NAME);
  const counts = [await shown(page, 'List'), await shown(page, 'Board'), await shown(page, 'Timeline')];
  expect(counts).toEqual([2, 2, 2]);
});

test('B: an accepted DQA commitment past DV pushes the forecast on the Timeline, Overview and the head inbox', async ({ page }) => {
  test.setTimeout(90_000);
  const project = '/#/projects/prj-rac-01';
  const bar = (sNo: string) => page.getByRole('button', { name: new RegExp(`^${sNo.replace(/\./g, '\\.')} .* · Baseline `) });
  const inbox = page.getByRole('region', { name: 'Decision inbox' });
  const milestoneRisk = async () => {
    await inbox.getByRole('group', { name: 'Filter decisions' }).getByRole('button', { name: /^Milestone risk/ }).click();
    return inbox.locator('tbody > tr').filter({ hasText: 'MHI 2028 BEE line-up' }).filter({ hasText: /DV closure delayed by \d+ days/ });
  };

  // Seed: 3.7.9 (software validation, blocked on req-001) has float; DV closes on 30 Oct; no milestone risk for MHI 2028.
  await page.goto(`${project}?tab=timeline`);
  await expect(page.getByRole('toolbar', { name: 'Timeline controls' })).toBeVisible();
  await expect(bar('3.7.9')).toHaveAccessibleName(/Baseline 12 Oct – 16 Oct · Committed 16 Oct · Forecast 12 Oct – 16 Oct/);
  await expect(bar('3.8')).toHaveAccessibleName(/Baseline 30 Oct – 30 Oct · Committed 30 Oct · Forecast 30 Oct – 30 Oct/);
  const labBranch = (await bar('3.7.6').getAttribute('aria-label'))!.match(/Forecast [^·]+/)![0];
  await expect(page.getByRole('button', { name: 'DV forecast milestone 30 Oct' })).toBeVisible();
  await page.goto('/#/tower');
  await expect(await milestoneRisk()).toHaveCount(0);

  // DQA is offline: the RAC team leader records its acknowledgement and commitment (5 Nov) on its behalf = accepted.
  await as(page, 'RAC team leader');
  await expect(page).toHaveURL(/#\/team\/rac$/);
  await page.goto('/#/requests?id=req-001');
  const req = page.getByRole('dialog', { name: 'MHI 15K3S software validation' });
  await req.getByRole('button', { name: 'DQA acknowledged' }).click();
  await req.getByLabel('DQA commits to').fill('2026-11-05');
  await req.getByRole('button', { name: 'Record 5 Nov' }).click();
  await expect(toastSays(page, /Recorded 5 Nov/)).toBeVisible();
  await expect(req.getByText('Accepted, not delivered')).toBeVisible();
  await expect(req.getByText('entered by Satbir Singh for DQA').first()).toBeVisible();

  // Timeline: 3.7.9 and the DV sign-off forecast move; the parallel lab branch and every baseline stay.
  await page.goto(`${project}?tab=timeline`);
  await expect(bar('3.7.9')).toHaveAccessibleName(/Baseline 12 Oct – 16 Oct · Committed 16 Oct · Forecast 2 Nov – 6 Nov .*On the driving path/);
  await expect(bar('3.8')).toHaveAccessibleName(/Baseline 30 Oct – 30 Oct · Committed 30 Oct · Forecast 9 Nov – 9 Nov/);
  await expect(bar('3.7.6')).toHaveAccessibleName(new RegExp(labBranch.trim()));
  await expect(page.getByRole('button', { name: 'DV forecast milestone 9 Nov' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'DV committed milestone 30 Oct' })).toBeVisible();

  // Overview: the DV row shows the variance.
  await page.getByRole('tablist', { name: 'Project views' }).getByRole('tab', { name: 'Overview' }).click();
  await expect(page).toHaveURL(/tab=overview/);
  await expect(page.getByRole('row', { name: /^DV Current 30 Oct 30 Oct 9 Nov – \+10d$/ })).toBeVisible();

  // Head: a milestone-risk decision for MHI 2028.
  await as(page, 'R&D head');
  await expect(page).toHaveURL(/#\/tower$/);
  const risk = await milestoneRisk();
  await expect(risk).toHaveCount(1);
  await expect(risk).toContainText('DV closure delayed by 10 days');
  await expect(risk).toContainText('+10d');
});

test('C: deliverable returned, corrected and approved, then the DV gate passes to PP', async ({ page }) => {
  test.setTimeout(150_000);
  const PID = 'prj-rac-01';
  const NAME = 'MHI 2028 BEE line-up (5 models)';
  const gate = `/#/projects/${PID}?tab=gates`;
  const D1 = '3.7.4 NPL_CPL part drawing FPA Approval in AQMS';
  const D2 = '3.8 DV Signed off';
  const item = (label: string) => page.getByRole('listitem').filter({ has: page.getByRole('button', { name: `Add evidence: ${label}` }) });
  const addSample = async (label: string) => {
    await page.getByRole('button', { name: `Add evidence: ${label}` }).click();
    await page.getByRole('button', { name: 'Add sample' }).click();
    await expect(toastSays(page, /^Evidence added/)).toBeVisible();
  };
  const requestGate = page.getByRole('button', { name: 'Request gate review' });

  // TL completes the two open DV deliverable activities and submits 3.8 with sample evidence.
  await page.goto('/#/tower');
  await as(page, 'RAC team leader');
  await page.goto(gate);
  for (const label of [D1, D2]) await page.getByRole('listitem').filter({ hasText: label }).getByRole('button', { name: 'Mark done' }).click();
  await expect(page.getByRole('button', { name: 'Mark done' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Submit for review: ${D2}` })).toBeDisabled(); // evidence first
  await addSample(D2);
  await page.getByRole('button', { name: `Submit for review: ${D2}` }).click();
  await expect(toastSays(page, `Submitted for review: ${D2}`)).toBeVisible();

  // The owner (Jatin) submits his deliverable himself.
  await as(page, 'RAC engineer');
  await page.goto(gate);
  await expect(item(D1)).toBeVisible();
  await addSample(D1);
  await page.getByRole('button', { name: `Submit for review: ${D1}` }).click();
  await expect(toastSays(page, `Submitted for review: ${D1}`)).toBeVisible();

  // DQA returns 3.7.4 with an observation and approves 3.8 from its Deliverables queue.
  await as(page, 'DQA approver');
  await page.getByRole('group', { name: 'Queue' }).getByRole('button', { name: /^Deliverables/ }).click();
  await page.getByRole('button', { name: `Return deliverable: ${D1}` }).click();
  const returnForm = page.getByRole('button', { name: 'Return for correction' });
  await expect(returnForm).toBeDisabled(); // observation required
  await page.getByLabel(`Observation for ${D1}`).fill('Attach the AQMS approval record');
  await returnForm.click();
  await expect(toastSays(page, `Returned: ${D1}`)).toBeVisible();
  await page.getByRole('button', { name: `Approve deliverable: ${D2}` }).click();
  await expect(toastSays(page, `Deliverable approved: ${D2}`)).toBeVisible();

  // TL still cannot request the gate: one deliverable is returned.
  await as(page, 'RAC team leader');
  await page.goto(gate);
  await expect(requestGate).toBeDisabled();
  await expect(page.getByText('Observation: Attach the AQMS approval record').first()).toBeVisible();

  // The owner has a corrective task on My Day, fixes the evidence and resubmits.
  await as(page, 'RAC engineer');
  await expect(page).toHaveURL(/#\/my-day/);
  await page.getByRole('group', { name: /View/ }).getByRole('button', { name: 'All' }).click();
  await expect(page.getByRole('button', { name: new RegExp(`^Correct 3\\.7\\.4 .*rev 1.*Attach the AQMS approval record`) }).first()).toBeVisible();
  await page.goto(gate);
  await page.getByRole('button', { name: `Add evidence: ${D1}` }).click();
  await page.getByRole('group', { name: 'Evidence type' }).getByRole('button', { name: 'Link' }).click();
  await page.getByLabel('Document link').fill('https://plm.example.com/aqms/approval-3-7-4');
  await page.getByRole('button', { name: 'Add link' }).click();
  await page.getByRole('button', { name: `Resubmit: ${D1}` }).click();
  await expect(toastSays(page, `Submitted for review: ${D1}`)).toBeVisible();

  // DQA approves the resubmission on the gate tab.
  await as(page, 'DQA approver');
  await page.goto(gate);
  await page.getByRole('button', { name: `Approve deliverable: ${D1}` }).click();
  await expect(toastSays(page, `Deliverable approved: ${D1}`)).toBeVisible();

  // TL requests the review; DQA co-approves; head decides Go.
  await as(page, 'RAC team leader');
  await page.goto(gate);
  await expect(page.getByText(/Ready · next: PP/)).toBeVisible();
  await requestGate.click();
  await expect(toastSays(page, 'Gate review asked: DV')).toBeVisible();
  await as(page, 'DQA approver');
  await page.getByRole('button', { name: NAME }).click();
  await page.getByRole('dialog', { name: /DV gate/ }).getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(toastSays(page, /^Approve: /)).toBeVisible();
  await page.keyboard.press('Escape');
  await as(page, 'R&D head');
  await page.goto('/#/approvals');
  await page.getByRole('button', { name: NAME }).click();
  await page.getByRole('dialog', { name: /DV gate/ }).getByRole('button', { name: 'Go', exact: true }).click();
  await expect(toastSays(page, /^Go: /)).toBeVisible();
  await page.keyboard.press('Escape');

  // The project is in PP: header, board column, and the DV gate history shows Go.
  await page.goto(`/#/projects/${PID}?tab=overview`);
  await expect(page.getByText('Stage · PP')).toBeVisible();
  await page.goto('/#/projects');
  await view(page, 'Board').click();
  await expect(board(page).getByRole('region', { name: /^PP: / }).locator(`a[href="#/projects/${PID}"]`)).toBeVisible();
  await page.goto(gate);
  // Phase 05: one stage inspector for the whole workspace (header "Inspect stage"), not a second select in the gate tab.
  await page.getByRole('group', { name: 'Inspect stage' }).getByRole('button', { name: 'DV' }).click();
  const history = page.getByRole('heading', { name: 'Approval history' }).locator('xpath=ancestor::section[1]');
  for (const text of ['Moved to PP', 'Head decision: Go', 'Co-approved', 'Gate review requested', `Resubmitted: ${D1} (rev 2)`])
    await expect(history.getByRole('listitem').filter({ hasText: text })).toHaveCount(1);
});

test('D: List, Board and Timeline show the same RAC projects; filters and the view survive switching and reload', async ({ page }) => {
  await page.goto('/#/projects');
  const all = await shown(page, 'List');
  await page.getByLabel('Team').selectOption('rac');
  await expect(page).toHaveURL(/[?&]team=rac/);
  const list = await listRows(page).count();
  expect(list).toBeGreaterThan(0);
  expect(list).toBeLessThan(all);

  const onBoard = await shown(page, 'Board');
  await expect(page).toHaveURL(/[?&]team=rac/);
  await expect(page.getByLabel('Team')).toHaveValue('rac');
  const onTimeline = await shown(page, 'Timeline');
  await expect(page).toHaveURL(/[?&]team=rac/);
  await expect(timeline(page)).toContainText(`${list} projects`);
  expect([onBoard, onTimeline]).toEqual([list, list]);
  // Same projects, not just the same number.
  const hrefs = async (loc: ReturnType<typeof board>) => (await loc.getByRole('link').evaluateAll((els) => els.map((e) => e.getAttribute('href')))).sort();
  const tl = await hrefs(timeline(page));
  await view(page, 'Board').click();
  expect(await hrefs(board(page))).toEqual(tl);

  // Timeline stays selected after a reload; the filter comes back from the URL.
  await view(page, 'Timeline').click();
  await page.reload();
  await expect(view(page, 'Timeline')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Team')).toHaveValue('rac');
  await expect(timeline(page).getByRole('link')).toHaveCount(list);
  expect(await shown(page, 'List')).toBe(list);
});

test('Scenario D: the programme page shows one Electronics request blocking both Top Discharge ODU models', async ({ page }) => {
  await page.goto('/#/programmes/prg-tdodu');
  await expect(page.getByRole('heading', { level: 1, name: 'Top Discharge ODU' })).toBeVisible();
  const models = page.getByRole('table', { name: 'Models' }).locator('tbody > tr');
  await expect(models).toHaveCount(2);
  await expect(models.nth(0)).toContainText('3.0 TR Cool Only');
  await expect(models.nth(1)).toContainText('5.0 TR Cool Only');
  const shared = page.getByRole('link', { name: /Common inverter controller drive software/ });
  await expect(shared).toHaveCount(1);
  await expect(shared).toContainText('req-tdodu-sw');
  await expect(shared).toContainText(/Affects .*3\.0 TR.*, .*5\.0 TR/);
  await shared.click();
  await expect(page).toHaveURL(/#\/requests\?id=req-tdodu-sw/);
  const drawer = page.getByRole('dialog', { name: 'Common inverter controller drive software' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText('Acknowledged', { exact: true }).first()).toBeVisible();
});

test('a date the department proposes itself can be accepted by the requesting team', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/tower');
  await as(page, 'DQA approver');
  await page.goto('/#/requests?id=req-001');
  await page.getByRole('button', { name: 'Acknowledge' }).first().click();
  await page.getByRole('button', { name: /^Propose \d/ }).first().click(); // the department's own proposal (needed-by date)
  await as(page, 'RAC team leader');
  await page.goto('/#/requests?id=req-001');
  const accept = page.getByRole('button', { name: /^Accept/ }).first();
  await expect(accept).toBeVisible();
  await accept.click();
  await expect(page.getByRole('status').getByText(/Accepted/).first()).toBeVisible();
});
