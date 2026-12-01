// Phase 02 e2e: role boundaries and the cross-role scenario of tests/scenario.test.ts, driven through the UI.
// Every test starts from the seed (fresh browser context = empty localStorage). Demo clock is fixed at 13 Oct 2026.
import { expect, test, type Page } from '@playwright/test';

const as = async (page: Page, label: string) => {
  await page.getByRole('button', { name: 'Switch persona' }).click();
  await page.getByRole('menuitem', { name: new RegExp(label) }).click();
};
const toastSays = (page: Page, text: string | RegExp) => page.getByRole('status').getByText(text).first();

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('non-head cannot act on the head decision inbox', async ({ page }) => {
  await page.goto('/#/tower');
  await expect(page.getByRole('region', { name: 'Decision inbox' })).toBeVisible();

  // Engineer: the route is refused and sends them home.
  await as(page, 'RAC engineer');
  await page.goto('/#/tower');
  await expect(page).toHaveURL(/#\/my-day/);
  await expect(toastSays(page, 'That page is not available for this persona')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Decision inbox' })).toHaveCount(0);

  // Management: sees the inbox, every decision control in the drawer is disabled with the view-only reason.
  await as(page, 'Management');
  await expect(page).toHaveURL(/#\/dashboard/); // Phase 05.1: Management's home is the Dashboard
  await page.goto('/#/tower');
  await expect(page).toHaveURL(/#\/tower/);
  const inbox = page.getByRole('region', { name: 'Decision inbox' });
  const rows = inbox.locator('tbody > tr');
  await expect(rows.first()).toBeVisible();
  const before = await rows.count();
  expect(before).toBeGreaterThan(0);
  const following = inbox.getByRole('tab', { name: /^Following up/ });
  const followingBefore = await following.textContent();

  // One single-item row and one grouped (project) row: the drawer of each offers only disabled decisions.
  const isGroup = page.getByRole('button', { name: /^(Show|Hide) items$/ });
  for (const row of [rows.filter({ hasNot: isGroup }).first(), rows.filter({ has: isGroup }).first()]) {
    await row.locator('td').first().getByRole('button').last().click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    const decide = drawer.getByRole('button', { name: /Approve|Accept|Acknowledge|Decide|Reply|^Go$|Push back|Reject|^Hold$|Request|Bring|Recovery|Prioriti|Escalat|Stop|Monitor/ });
    expect(await decide.count()).toBeGreaterThan(0);
    for (const b of await decide.all()) {
      await expect(b).toBeDisabled();
      await expect(b).toHaveAttribute('title', /View only/);
    }
    await expect(drawer.getByText('View only: Management cannot make changes')).toBeVisible();
    await decide.first().click({ force: true }); // a disabled control does nothing: no note form, nothing recorded
    await expect(drawer.getByRole('textbox', { name: 'Note' })).toHaveCount(0);
    await drawer.getByRole('button', { name: 'Close' }).click();
    await expect(drawer).toHaveCount(0);
  }
  await expect(rows).toHaveCount(before);
  await expect(following).toHaveText(followingBefore!);
  await inbox.getByRole('tab', { name: 'Resolved' }).click();
  await expect(inbox.getByText('No resolved decisions.')).toBeVisible();
});

test('management cannot mutate through simulated services', async ({ page }) => {
  await page.goto('/#/meetings');
  const all = page.locator('section').filter({ has: page.getByRole('heading', { name: /^All meetings/ }) });
  const heading = all.getByRole('heading', { name: /^All meetings/ });
  const countBefore = await heading.textContent();

  await as(page, 'Management');
  await page.goto('/#/meetings');
  const schedule = page.getByRole('button', { name: 'Schedule meeting' });
  await expect(schedule).toBeDisabled();
  await expect(schedule).toHaveAttribute('title', /View only/);
  await schedule.click({ force: true });
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // A prefilled deep link (as from a project stage) does not open the schedule dialog either.
  await page.goto('/#/meetings?project=prj-rac-01&stage=DV');
  await expect(page.getByRole('heading', { name: 'Meetings', level: 1 })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(heading).toHaveText(countBefore!);
});

test('complete cross-role scenario', async ({ page }) => {
  test.setTimeout(120_000);
  const ACT = '3.7.7 machine alignment for reliablity lab testing'; // open DV activity of MHI 2028, not yet started
  const REQ = 'Controller firmware for DV build';
  const project = '/#/projects/prj-rac-01';
  const progress = async () => {
    await page.goto(project);
    const meta = page.getByText('Progress · plan activities').locator('..');
    const txt = (await meta.getByText(/^\d+\/\d+$/).textContent())!;
    return Number(txt.split('/')[0]);
  };
  const drawer = () => page.getByRole('dialog', { name: ACT });
  const reqDrawer = () => page.getByRole('dialog', { name: REQ });

  await page.goto('/#/tower');
  const done0 = await progress();

  // 1. Team lead assigns the activity to Jatin from the plan (Activities tab of the project workspace).
  await as(page, 'RAC team leader');
  await page.goto(`${project}?tab=activities`);
  await page.getByLabel('Owner of 3.7.7').selectOption({ label: 'Jatin Sharma' });
  await expect(page.getByLabel('Owner of 3.7.7')).toHaveValue('p-jatin-sharma');

  // 2–3. Jatin sees it on My Day, starts it and raises an Electronics request from the drawer's "More actions".
  await as(page, 'RAC engineer');
  await expect(page).toHaveURL(/#\/my-day/);
  await page.getByRole('button', { name: ACT, exact: true }).click();
  await expect(drawer()).toBeVisible();
  await drawer().getByRole('button', { name: 'Start', exact: true }).click();
  await expect(drawer().getByText('In progress').first()).toBeVisible();
  await drawer().getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Raise request' }).click();
  const form = page.getByRole('dialog', { name: 'Raise request' });
  await form.getByLabel('What do you need').fill(REQ);
  await form.getByLabel('Send to').selectOption('electronics');
  await form.getByLabel('Needed by').fill('2026-10-20');
  await form.getByRole('button', { name: 'Raise request' }).click();
  await expect(page).toHaveURL(/#\/requests\?id=/);
  const rid = new URL(page.url().replace('#', '')).searchParams.get('id')!;
  expect(rid).toBeTruthy();
  const openReq = () => page.goto(`/#/requests?id=${rid}`);

  // 4–5. Electronics lead sees it in his Team workspace's incoming requests, acknowledges there, proposes 22 Oct.
  await as(page, 'Electronics software lead');
  await expect(page).toHaveURL(/#\/team\/electronics$/);
  const incoming = page.getByRole('region', { name: 'Incoming requests' });
  const incRow = incoming.getByRole('row').filter({ hasText: rid });
  await expect(incRow.getByRole('link', { name: REQ })).toBeVisible();
  await incRow.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(toastSays(page, `Acknowledged: ${REQ}`)).toBeVisible();
  // The sidebar's incoming queue lists it too.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Incoming requests' }).click();
  await expect(page.getByRole('group', { name: 'Queue' }).getByRole('button', { name: /Incoming/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('row').filter({ hasText: rid }).getByRole('button', { name: REQ }).click();
  await reqDrawer().getByLabel('Proposed date').fill('2026-10-22');
  await reqDrawer().getByRole('button', { name: 'Propose 22 Oct' }).click();
  await expect(reqDrawer().getByText('Proposed', { exact: true })).toBeVisible();

  // 6. Satbir counters with 20 Oct.
  await as(page, 'RAC team leader');
  await openReq();
  await reqDrawer().getByRole('button', { name: 'Counter' }).click();
  await reqDrawer().getByLabel('Needed by').fill('2026-10-20');
  await reqDrawer().getByLabel('Why').fill('DV build starts 21 Oct');
  await reqDrawer().getByRole('button', { name: 'Send' }).click();
  await expect(toastSays(page, 'Counter sent: 20 Oct')).toBeVisible();

  // 7. Dhiraj proposes 21 Oct: no reason asked before acceptance.
  await as(page, 'Electronics software lead');
  await openReq();
  await reqDrawer().getByLabel('Proposed date').fill('2026-10-21');
  await reqDrawer().getByRole('button', { name: 'Propose 21 Oct' }).click();
  await expect(toastSays(page, /Proposed 21 Oct/)).toBeVisible();

  // 8. Satbir accepts.
  await as(page, 'RAC team leader');
  await openReq();
  await reqDrawer().getByRole('button', { name: 'Accept' }).click();
  await expect(toastSays(page, /Accepted 21 Oct/)).toBeVisible();

  // 9. Dhiraj revises the accepted commitment past the DV milestone (30 Oct): reason and booking required.
  await as(page, 'Electronics software lead');
  await openReq();
  await reqDrawer().getByRole('button', { name: 'Revise commitment…' }).click();
  await reqDrawer().getByLabel('New date').fill('2026-11-06');
  const move = reqDrawer().getByRole('button', { name: 'Move to 6 Nov' });
  await expect(move).toBeDisabled(); // no reason, no booking yet
  await reqDrawer().getByRole('button', { name: 'Firmware / software' }).click();
  await reqDrawer().getByLabel('Days lost are booked to').selectOption('electronics');
  await reqDrawer().getByLabel('Note (optional)').fill('Supplier SDK late');
  await move.click();
  await expect(toastSays(page, /Moved to 6 Nov/)).toBeVisible();

  // 10. The linked activity's forecast moved; the delay ledger lists the change.
  await reqDrawer().getByRole('button', { name: 'Open' }).click();
  await expect(drawer().getByText('6 Nov').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto(`/#/ledger?q=${encodeURIComponent('machine alignment')}`);
  const ledgerRow = page.getByRole('row').filter({ hasText: 'machine alignment' }).filter({ hasText: 'Forecast' });
  await expect(ledgerRow.first()).toBeVisible();
  await expect(ledgerRow.first()).toContainText('6 Nov');

  // 11–12. Head sees the milestone exception in the decision inbox and requests a recovery plan from its drawer.
  await as(page, 'R&D head');
  const inbox = page.getByRole('region', { name: 'Decision inbox' });
  const tab = (name: RegExp | string) => inbox.getByRole('tab', { name });
  const actInInbox = inbox.getByRole('button', { name: new RegExp(ACT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) });
  // Date slips of one project are grouped: expand MHI 2028's groups.
  const expandMhi = async () => {
    for (const b of await inbox.locator('tbody > tr').filter({ hasText: 'MHI 2028 BEE line-up' }).getByRole('button', { name: 'Show items' }).all()) await b.click();
  };
  await expandMhi();
  await expect(actInInbox.first()).toBeVisible();
  const followingBefore = Number((await tab(/^Following up/).textContent())!.replace(/\D/g, ''));
  await actInInbox.first().click();
  const decision = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Previous actions' }) });
  await expect(decision.getByText(ACT).first()).toBeVisible();
  await decision.getByRole('button', { name: 'Request recovery plan' }).click();
  await decision.getByLabel('Note').fill('Recovery plan by Friday');
  await decision.getByRole('button', { name: 'Request recovery plan' }).click();
  await expect(toastSays(page, /Request recovery plan/)).toBeVisible();
  await expect(tab(/^Following up/)).toHaveText(`Following up ${followingBefore + 1}`);
  await tab(/^Following up/).click();
  const followRow = inbox.locator('tbody > tr').filter({ hasText: ACT });
  await expect(followRow).toBeVisible();
  await expect(followRow).toContainText('Recovery plan asked');
  await expect(followRow).toContainText('Satbir Singh'); // follow-up owner

  // 13. Satbir has the recovery task: in his Team workspace's Needs attention and on My Day.
  await as(page, 'RAC team leader');
  await expect(page).toHaveURL(/#\/team\/rac$/);
  const attention = page.getByRole('region', { name: 'Needs attention' });
  const recovery = attention.getByRole('listitem').filter({ hasText: `Recovery plan: ` }).filter({ hasText: ACT });
  await expect(recovery).toBeVisible();
  await recovery.getByRole('button', { name: 'Open follow-up' }).click();
  await expect(page.getByRole('dialog', { name: new RegExp(`^Recovery plan: .*${ACT.slice(0, 20)}`) })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('/#/my-day');
  await expect(page.getByRole('button', { name: new RegExp(`^Recovery plan: .*${ACT.slice(0, 20)}`) })).toBeVisible();

  // 14. Dhiraj delivers.  15. Satbir confirms receipt.
  await as(page, 'Electronics software lead');
  await openReq();
  await reqDrawer().getByRole('button', { name: 'Mark delivered' }).click();
  await expect(toastSays(page, /Delivered/)).toBeVisible();
  await as(page, 'RAC team leader');
  await openReq();
  await reqDrawer().getByRole('button', { name: 'Confirm received' }).click();
  await expect(toastSays(page, /Received/)).toBeVisible();

  // 16. Jatin completes the activity in the drawer.
  await as(page, 'RAC engineer');
  await page.getByRole('button', { name: ACT, exact: true }).click();
  await drawer().getByRole('button', { name: 'Complete', exact: true }).click();
  await expect(toastSays(page, `Completed: ${ACT}`)).toBeVisible();
  await page.keyboard.press('Escape');

  // 17. Project progress moved on by one.
  expect(await progress()).toBe(done0 + 1);

  // 18. The exception has left the head's active queues (Needs action and Following up).
  await as(page, 'R&D head');
  await expect(inbox).toBeVisible();
  await expandMhi();
  await expect(actInInbox).toHaveCount(0);
  await expect(tab(/^Following up/)).toHaveText(`Following up ${followingBefore}`);
  await tab(/^Following up/).click();
  await expect(inbox.locator('tbody > tr').filter({ hasText: ACT })).toHaveCount(0);
  // ...but the decision stays in the history: Resolved lists the recovery-plan decision for this item.
  await tab(/^Resolved/).click();
  await expect(inbox.locator('tbody > tr').filter({ hasText: ACT })).not.toHaveCount(0);
});
