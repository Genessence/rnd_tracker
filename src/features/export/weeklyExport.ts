// Weekly review export (client Q5): Excel (CSV, opens in Excel) and PowerPoint. Runs in the browser, no network.
import { daysLostByDepartment } from '../../domain/ledger';
import { reviewsDue, topBlockers } from '../../domain/metrics';
import { fmtShort } from '../../lib/dates';
import { isRequestLive, shortTeam } from '../../store/selectors';
import type { AppData } from '../../store/store';

type Table = { name: string; head: string[]; rows: (string | number)[][] };

export function tables(s: AppData): Table[] {
  const team = (id: string) => shortTeam(s.teams.find((t) => t.id === id)?.name ?? id);
  const person = (id: string) => s.people.find((p) => p.id === id)?.name ?? id;
  const live = s.requests.filter(isRequestLive);
  return [
    { name: 'Projects', head: ['Team', 'Project', 'Stage', 'Status', 'Next milestone', 'Date', 'Owner', 'Waiting on'],
      rows: s.projects.map((p) => [team(p.teamId), p.name, p.stopped ? 'Stopped' : p.onHold ? 'On hold' : p.stage, p.rag, p.nextMilestone ?? '', p.nextMilestoneDate ?? '',
        person(p.ownerId), live.filter((r) => r.projectId === p.id).map((r) => team(r.toId)).join(', ')]) },
    { name: 'Blockers', head: ['Request', 'From', 'To', 'Status', 'Raised', 'Committed', 'Age (days)'],
      rows: topBlockers(s.requests, s.demoToday, 1000).map(({ r, age }) => [r.title, team(r.fromTeamId), team(r.toId), r.status, r.raisedAt, r.committedDate ?? '', age]) },
    { name: 'Days lost', head: ['Department', 'Days', 'Moves'],
      rows: daysLostByDepartment(s.dateChanges.filter((c) => c.field === 'forecast')).map((b) => [b.key ? team(b.key) : 'Unbooked', b.days, b.count]) },
    { name: 'Reviews 15-30 days', head: ['Project', 'Milestone', 'Date'],
      rows: reviewsDue(s.projects, s.demoToday).map((p) => [p.name, p.nextMilestone ?? '', p.nextMilestoneDate ?? '']) },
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
export function exportExcel(s: AppData) {
  const body = tables(s).map((t) => [t.name, t.head.join(','), ...t.rows.map((r) => r.map(cell).join(','))].join('\r\n')).join('\r\n\r\n');
  download(`rd-weekly-review-${s.demoToday}.csv`, new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' }));
}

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
    slide.addTable([head, ...rows], { x: 0.5, y: 1.1, w: 12.3, fontSize: 10, border: { type: 'solid', pt: 0.5, color: 'DCDFE4' } });
  }
  await pptx.writeFile({ fileName: `rd-weekly-review-${s.demoToday}.pptx` });
}
