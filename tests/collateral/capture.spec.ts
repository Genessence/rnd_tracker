// Collateral capture: real application states at 1600×900 (16:9), sidebar expanded, demo date 13 Oct 2026.
// Each test starts from a fresh browser context (= Reset demo). States are produced through the UI only.
import { expect, test, type Page } from '@playwright/test';

const OUT = process.env.SHOTS_DIR ?? 'docs/collateral/screenshots';
const as = async (page: Page, label: string) => {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Switch persona' }).click();
  await page.getByRole('menuitem', { name: new RegExp(label) }).click();
  await page.mouse.move(1590, 890);
};
const shot = async (page: Page, name: string, opts: { full?: boolean; keepToasts?: boolean } = {}) => {
  if (!opts.keepToasts) for (const b of await page.getByRole('status').getByRole('button', { name: 'Dismiss' }).all()) await b.click().catch(() => {});
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(1590, 890); // no cursor over content
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: !!opts.full });
};
const go = async (page: Page, route: string) => { await page.goto(`/#${route}`); await page.waitForLoadState('networkidle'); };
const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await go(page, '/tower');
});
test.afterAll(() => { expect(errors).toEqual([]); });

test('head', async ({ page }) => {
  await shot(page, '01_head_control_tower');
  const inbox = page.getByRole('region', { name: 'Decision inbox' });
  await inbox.getByRole('group', { name: 'Filter decisions' }).getByRole('button', { name: /^Milestone risk/ }).click();
  await inbox.locator('tbody > tr').filter({ hasText: '22K 3S INV H&C Tower' }).first().click();
  await expect(page.getByText('Decision requested')).toBeVisible();
  await shot(page, '02_head_decision_detail');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: /^Following up/ }).click();
  await shot(page, '27_recovery_follow_up');
  await go(page, '/ledger');
  await shot(page, '23_delay_ledger');
  await go(page, '/projects');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' }).click();
  await shot(page, '12_projects_list');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Board' }).click();
  await shot(page, '13_projects_board');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Timeline' }).click();
  await shot(page, '14_portfolio_timeline');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' }).click();
  await go(page, '/projects/prj-rac-01?tab=overview');
  await shot(page, '15_project_overview');
  await go(page, '/projects/prj-rac-01?tab=activities');
  await shot(page, '16_project_activities');
  await go(page, '/projects/prj-rac-01?tab=timeline');
  await shot(page, '17_project_gantt');
  await go(page, '/projects/prj-rac-01?tab=requests');
  await shot(page, '28_project_requests');
  await go(page, '/projects/prj-rac-04?tab=deliverables&stage=DV');
  await shot(page, '18_project_deliverables');
  await go(page, '/projects/prj-cac-06?tab=gates');
  await shot(page, '19_stage_gate');
  // Head records Go on the co-approved 5.5TR Inv Duct gate, then the DV approval history.
  await go(page, '/approvals');
  await page.getByRole('button', { name: '5.5TR Inv Duct' }).click();
  await page.getByRole('dialog', { name: /DV gate/ }).getByRole('button', { name: 'Go', exact: true }).click();
  await page.keyboard.press('Escape');
  await go(page, '/projects/prj-duct-02?tab=gates&stage=DV');
  await shot(page, '20_gate_history');
  await go(page, '/programmes/prg-tdodu');
  await shot(page, '21_mother_project');
  await go(page, '/requests?id=req-tdodu-sw');
  await shot(page, '22_shared_dependency');
});

test('team lead and engineer', async ({ page }) => {
  await as(page, 'RAC team leader');
  await shot(page, '03_team_workspace');
  await go(page, '/team/rac?view=tasks');
  await shot(page, '04_team_tasks');
  await go(page, '/team/rac?view=workload');
  await shot(page, '05_team_workload');
  const member = page.getByRole('button', { name: /Jatin Sharma/ }).first();
  if (await member.count()) { await member.click(); await shot(page, '30_resource_allocation'); await page.keyboard.press('Escape'); }
  await go(page, '/team/rac');
  await page.getByRole('button', { name: 'New project' }).first().click();
  const wiz = page.getByRole('dialog', { name: 'New project' });
  await wiz.getByLabel('Project name').fill('Inverter ODU 2027 platform');
  await wiz.getByLabel('Customer').fill('Amber CBU');
  await shot(page, '25_project_creation');
  await page.keyboard.press('Escape');
  await as(page, 'RAC engineer');
  await shot(page, '06_engineer_my_day');
  await page.getByRole('button', { name: 'MHI 15K3S: DV closure' }).first().click();
  await shot(page, '07_work_item_drawer');
});

test('support, dqa, lab, management', async ({ page }) => {
  await as(page, 'Electronics software lead');
  await shot(page, '08_support_workspace');
  await go(page, '/requests?id=req-demo-counter');
  await shot(page, '09_request_negotiation');
  await go(page, '/requests?id=req-demo-new');
  await shot(page, '29_incoming_request_detail');
  await as(page, 'DQA approver');
  await shot(page, '10_dqa_approvals');
  await page.getByRole('group', { name: 'Queue' }).getByRole('button', { name: /^Deliverables/ }).click();
  await shot(page, '31_deliverable_review');
  await as(page, 'Lab lead');
  await shot(page, '24_lab_capacity');
  await as(page, 'Management');
  await shot(page, '11_management_portfolio');
});

test('meeting review and MOM', async ({ page }) => {
  await as(page, 'RAC team leader');
  await go(page, '/projects/prj-rac-01?tab=overview');
  await page.getByRole('link', { name: 'Schedule meeting' }).click();
  const dlg = page.getByRole('dialog');
  if (!(await dlg.count())) await page.getByRole('button', { name: 'Schedule meeting' }).click();
  await page.getByRole('button', { name: 'Schedule & send invite' }).click();
  await expect(page).toHaveURL(/#\/meetings\/mtg/);
  await shot(page, '26_meeting_review');
  await page.getByRole('button', { name: /Simulate: meeting ended/ }).click();
  await page.getByRole('button', { name: /Draft MOM/ }).click();
  await shot(page, '32_mom_action_workflow');
});

test('presenter and mobile', async ({ page }) => {
  await page.getByRole('button', { name: /^Presenter controls/ }).click();
  await shot(page, '33_presenter_menu');
  await page.getByRole('button', { name: 'Load scenario…' }).click();
  await shot(page, '34_demo_scenario_launcher');
  await page.getByRole('button', { name: 'Choose scenario Cross-department delay' }).click();
  await page.getByRole('button', { name: 'Replace demo data and load' }).click();
  await page.waitForTimeout(500);
  await shot(page, '35_presenter_guide');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Close presenter guide' }).click();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await shot(page, '36_mobile_navigation');
});
