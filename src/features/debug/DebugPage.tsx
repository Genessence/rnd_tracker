import { useMemo } from 'react';
import { button, cx, Panel, table } from '../../design';
import { projectsRedNow } from '../../domain/health';
import { countTasks, needsHead } from '../../domain/metrics';
import { headId } from '../../domain/rules';
import { useExceptions, useKpis } from '../../store/selectors';
import { useStore } from '../../store/store';

/** Phase 1 debug view: live counts vs the deck, the head's exceptions and the raw store. */
export function DebugPage() {
  const s = useStore();
  const total = useKpis();
  const exceptions = useExceptions();
  const head = headId(s);
  const rows = useMemo(
    () => Object.entries(s.deckKpis).map(([teamId, k]) => ({
      teamId, k, c: countTasks(s.tasks, s.demoToday, teamId),
      nh: needsHead(s.tasks, s.decisions, teamId), red: projectsRedNow(s, teamId),
    })),
    [s.deckKpis, s.tasks, s.decisions, s.projects, s.demoToday, s.settings],
  );
  const showcase = s.projects.find((p) => p.id === 'prj-rac-01');
  const { resetDemo, ...data } = s;

  const th = table.th, td = cx(table.td, 'tabular-nums');
  return (
    <main className="mx-auto flex max-w-content flex-col gap-6 px-4 py-6 md:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-title text-foreground">Debug · store at <span className="tabular-nums">{s.demoToday}</span></h1>
        <button type="button" onClick={resetDemo} className={button()}>Reset demo</button>
      </header>
      <Panel title="Live / 13 Oct deck">
        <div className={table.wrap}>
          <table className={table.table}>
            <thead>
              <tr><th className={th}>Team</th><th className={th}>Open</th><th className={th}>Overdue</th><th className={th}>Due this week</th><th className={th}>Waiting</th><th className={th}>Needs head</th><th className={th}>At red (live / 13 Oct deck)</th></tr>
            </thead>
            <tbody>
              {rows.map(({ teamId, k, c, nh, red }) => (
                <tr key={teamId}>
                  <td className={cx(table.td, 'font-mono')}>{teamId}</td>
                  <td className={td}>{c.open} / {k.openItems}</td><td className={td}>{c.overdue} / {k.overdue}</td><td className={td}>{c.dueThisWeek} / {k.dueThisWeek}</td>
                  <td className={td}>{c.waiting} / {k.waitingOnOthers}</td><td className={td}>{nh} / {k.needsHead}</td><td className={td}>{red} / {k.projectsAtRed}</td>
                </tr>
              ))}
              <tr className="font-medium">
                <td className={td}>Total</td><td className={td}>{total.open}</td><td className={td}>{total.overdue}</td><td className={td}>{total.dueThisWeek}</td>
                <td className={td}>{total.waiting}</td><td className={td}>{total.needsHead}</td><td className={td}>{total.projectsAtRed}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title={`Exceptions: ${exceptions.length} total, ${exceptions.filter((e) => e.routedToId === head).length} for the head`} bodyClassName="p-4">
        <ul className="max-h-64 overflow-auto font-mono text-meta text-foreground">
          {exceptions.map((e) => <li key={e.id}>{e.ruleId} → {e.routedToId} · {e.title} · {e.detail}</li>)}
        </ul>
      </Panel>
      <Panel title={`Showcase plan (${showcase?.plan?.length} activities)`} bodyClassName="p-4">
        <ul className="max-h-64 overflow-auto font-mono text-meta text-foreground">
          {showcase?.plan?.filter((a) => a.stage === 'DV').map((a) => (
            <li key={a.activityId}>{a.sNo} {a.status} {a.baselineStart}..{a.forecastEnd} {a.requestId ?? ''} {a.name}</li>
          ))}
        </ul>
      </Panel>
      <details className="card p-4">
        <summary className="cursor-pointer text-panel text-foreground">Raw store JSON</summary>
        <pre className="mt-3 max-h-[60vh] overflow-auto font-mono text-meta text-foreground">{JSON.stringify(data, null, 1)}</pre>
      </details>
    </main>
  );
}
