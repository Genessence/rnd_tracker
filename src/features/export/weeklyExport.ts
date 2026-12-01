// Weekly review export (client Q5): CSV (opens in Excel) and PowerPoint. Runs in the browser, no network.
// Data scope follows the viewer: only projects the persona can see (access.canSeeProject), and only requests,
// decisions, delays and meeting actions on those projects (or, without a project, on the viewer's team).
import { HEALTH_SOURCE_LABEL, RAG_LABEL } from '../../design/domain';
import { canSeeProject } from '../../domain/access';
import { describeException } from '../../domain/describe';
import { gateReadiness, isTrack } from '../../domain/gate';
import { projectHealth } from '../../domain/health';
import { daysLostByDepartment, ledgerSummary } from '../../domain/ledger';
import { momActions, reviewsDue } from '../../domain/metrics';
import { stageStatus, stageVarianceDays } from '../../domain/milestones';
import { isRequestBlocking, isRequestOpen, PHASE_LABEL, requestPhase } from '../../domain/requests';
import { isDraftProject, STAGE_LABEL, type DateChange } from '../../domain/types';
import { projectProgress, workItems } from '../../domain/workitems';
import { daysBetween, fmtShort } from '../../lib/dates';
import { selectHeadInbox, shortTeam } from '../../store/selectors';
import type { AppData } from '../../store/store';

type Table = { name: string; head: string[]; rows: (string | number)[][] };
const STATUS_LABEL = { completed: 'Completed', current: 'Current', upcoming: 'Upcoming', skipped: 'Skipped', merged: 'Merged' } as const;

export function tables(s: AppData, viewerId = s.currentPersonId): Table[] {
  const team = (id: string) => shortTeam(s.teams.find((t) => t.id === id)?.name ?? id);
  const person = (id: string) => s.people.find((p) => p.id === id)?.name ?? id;
  const myTeam = s.people.find((p) => p.id === viewerId)?.teamId;
  const live = s.projects.filter((p) => !isDraftProject(p));
  const projects = live.filter((p) => canSeeProject(s, viewerId, p));
  const visible = new Set(projects.map((p) => p.id));
  const seesAll = projects.length === live.length;
  const inScope = (projectId: string | null | undefined, teamIds: string[] = []) =>
    projectId ? visible.has(projectId) : seesAll || teamIds.includes(myTeam ?? '');
  const requests = s.requests.filter((r) => inScope(r.projectId, [r.fromTeamId, r.toId]));
  const blocking = requests.filter(isRequestBlocking);
  const items = workItems(s);
  // Effective health (never the frozen deck RAG as live) and scope progress, as on the Projects screen.
  const progress = (p: AppData['projects'][number]) => { const g = projectProgress(items, p); return g.basis === 'none' ? 'No schedule' : `${g.done}/${g.total} ${g.basis === 'plan' ? 'activities' : 'tasks'}`; };
  const current = (p: AppData['projects'][number]) => p.stagePlan?.find((e) => e.stage === p.stage);
  // Date changes on visible projects (activities carry the project in their id; tasks and requests by lookup).
  const changeProject = (c: DateChange) => c.entity === 'activity' ? c.entityId.split(':')[0]
    : c.entity === 'task' ? s.tasks.find((t) => t.id === c.entityId)?.projectId : s.requests.find((r) => r.id === c.entityId)?.projectId;
  const changes = s.dateChanges.filter((c) => inScope(changeProject(c)));
  const forecastMoves = changes.filter((c) => c.field === 'forecast');
  const ledger = ledgerSummary(changes, s.dateChanges);
  const inbox = selectHeadInbox(s).map((e) => describeException(e, s)).filter((f) => inScope(f.project?.id, [f.teamId]));
  const mom = momActions(s.moms, s.tasks, s.demoToday).open.filter((t) => inScope(t.projectId, [t.teamId]));

  return [
    { name: 'Projects', head: ['Team', 'Project', 'Stage', 'Health', 'Health source', 'Progress', 'Next milestone', 'Committed', 'Forecast', 'Variance (days)', 'Owner', 'Waiting on'],
      rows: projects.map((p) => { const h = projectHealth(p, s); const e = current(p); return [team(p.teamId), p.name, p.stopped ? 'Stopped' : p.onHold ? 'On hold' : STAGE_LABEL[p.stage] ?? p.stage,
        RAG_LABEL[h.effective], HEALTH_SOURCE_LABEL[h.source], progress(p), p.nextMilestone ?? '', p.nextMilestoneDate ?? '', e?.forecastEnd ?? '', e ? stageVarianceDays(e) ?? '' : '',
        person(p.ownerId), blocking.filter((r) => r.projectId === p.id).map((r) => team(r.toId)).join(', ')]; }) },
    { name: 'Stage milestones', head: ['Project', 'Stage', 'Status', 'Committed end', 'Forecast end', 'Actual', 'Variance (days)'],
      rows: projects.flatMap((p) => (p.stagePlan ?? []).filter((e) => e.applicability !== 'SKIPPED').map((e) => [p.name, STAGE_LABEL[e.stage], STATUS_LABEL[stageStatus(p, e.stage)],
        e.committedEnd, e.forecastEnd, e.actualEnd ?? '', stageVarianceDays(e) ?? ''])) },
    { name: 'Root-cause delays', head: ['Department', 'Root-cause days', 'Moves'],
      rows: [...daysLostByDepartment(forecastMoves, s.dateChanges).map((b) => [b.key ? team(b.key) : 'Unbooked', b.days, b.count]),
        ['Total (gross activity-days, cascades included)', ledger.grossDays, ledger.revisions]] },
    { name: 'Major blockers', head: ['Request', 'Project', 'From', 'To', 'Phase', 'Raised', 'Committed', 'Age (days)'],
      rows: requests.filter(isRequestOpen).map((r) => ({ r, age: daysBetween(r.raisedAt, s.demoToday) })).sort((a, b) => b.age - a.age)
        .map(({ r, age }) => [r.title, s.projects.find((p) => p.id === r.projectId)?.name ?? '', team(r.fromTeamId), team(r.toId), PHASE_LABEL[requestPhase(r)], r.raisedAt, r.committedDate ?? '', age]) },
    { name: 'Pending decisions', head: ['Decision', 'Project', 'Team', 'Asked', 'Age (days)'],
      rows: inbox.sort((a, b) => b.ageDays - a.ageDays).map((f) => [f.title, f.project?.name ?? '', team(f.teamId), f.ask, f.ageDays]) },
    { name: 'Gate readiness', head: ['Project', 'Gate', 'Ready', 'Deliverables approved', 'Blockers', 'Missing'],
      rows: projects.filter((p) => p.plan?.length && !p.stopped && !p.onHold && !isTrack(p.stage) && p.nextMilestone !== 'Project closed').map((p) => {
        const g = gateReadiness(p, p.stage, s);
        return [p.name, g.label, g.ready ? 'Yes' : 'No', `${g.mandatory.approved}/${g.mandatory.total}`, g.blockers.length, g.missing.slice(0, 2).join('; ')];
      }) },
    { name: 'Meeting actions', head: ['Action', 'Project', 'Owner', 'Due', 'Overdue'],
      rows: mom.map((t) => [t.title, s.projects.find((p) => p.id === t.projectId)?.name ?? '', t.ownerIds.map(person).join(', '), t.forecastDate, t.forecastDate < s.demoToday ? 'Yes' : 'No']) },
    { name: 'Reviews 15-30 days', head: ['Project', 'Milestone', 'Date'],
      rows: reviewsDue(projects, s.demoToday).map((p) => [p.name, p.nextMilestone ?? '', p.nextMilestoneDate ?? '']) },
  ];
}

const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

function download(name: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** One CSV with each table as a titled block; the BOM makes Excel read UTF-8. */
export function toCsv(s: AppData) {
  return tables(s).map((t) => [t.name, t.head.join(','), ...t.rows.map((r) => r.map(cell).join(','))].join('\r\n')).join('\r\n\r\n');
}
export function exportCsv(s: AppData) {
  download(`rd-weekly-review-${s.demoToday}.csv`, new Blob(['﻿' + toCsv(s)], { type: 'text/csv;charset=utf-8' }));
}
/** Old name, kept for callers (CommandPalette). The file is CSV, not .xlsx. */
export const exportExcel = exportCsv;

/** Title slide plus one slide per table (first 15 rows), for the weekly review deck. */
export async function exportPowerPoint(s: AppData) {
  const { default: PptxGenJS } = await import('pptxgenjs');
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  const title = pptx.addSlide();
  title.addText('R&D weekly review', { x: 0.6, y: 2.4, w: 12, h: 1, fontSize: 36, bold: true, color: '172133' });
  title.addText(fmtShort(s.demoToday), { x: 0.6, y: 3.4, w: 12, h: 0.6, fontSize: 18, color: '5A6577' });
  for (const t of tables(s)) {
    const slide = pptx.addSlide();
    slide.addText(t.name, { x: 0.5, y: 0.3, w: 12, h: 0.6, fontSize: 22, bold: true, color: '172133' });
    const head = t.head.map((h) => ({ text: h, options: { bold: true, fill: { color: 'ECEEF1' } } }));
    const rows = t.rows.slice(0, 15).map((r) => r.map((v) => ({ text: String(v) })));
    if (!rows.length) { slide.addText('None.', { x: 0.5, y: 1.1, w: 12, h: 0.5, fontSize: 14, color: '5A6577' }); continue; }
    slide.addTable([head, ...rows], { x: 0.5, y: 1.1, w: 12.3, fontSize: 10, border: { type: 'solid', pt: 0.5, color: 'DCDFE4' } });
  }
  await pptx.writeFile({ fileName: `rd-weekly-review-${s.demoToday}.pptx` });
}
