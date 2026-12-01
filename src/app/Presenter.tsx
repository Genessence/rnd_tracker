// Presenter tooling (Phase 05, 5C): the header's presenter menu, the scenario launcher and the presenter guide.
// Never part of the operational workspace: everything here sits behind the "Presenter" control.
import * as Popover from '@radix-ui/react-popover';
import { BookOpen, CalendarDays, Check, Circle, Code2, Mail, PlayCircle, RotateCcw, Smartphone, Sun, Wrench, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, button, cx, Dialog, IconButton, SimulatedTag } from '../design';
import { fmtDay } from '../lib/dates';
import { advanceDays, run0830, setDate } from '../sim/clock';
import { useStore } from '../store/store';
import { toast } from '../store/toast';
import { homeOf, PERSONAS } from './personas';
import { currentStep, loadScenario, SCENARIOS, scenarioById, type Scenario } from './scenarios';

const personaLabel = (id: string) => PERSONAS.find((p) => p.id === id)?.label ?? 'Persona';

/** Header control: demo date, scenarios, guide, clock, reset, developer utilities. */
export function PresenterMenu({ guide, onGuide }: { guide: boolean; onGuide: (open: boolean) => void }) {
  const navigate = useNavigate();
  const today = useStore((s) => s.demoToday);
  const mail = useStore((s) => s.emails.length);
  const scenario = useStore((s) => s.scenario);
  const [dialog, setDialog] = useState<'scenarios' | 'reset' | null>(null);
  const item = 'flex h-8 w-full items-center gap-2 rounded-input px-2 text-left text-table text-foreground hover:bg-surface-hover';
  const dev = 'flex h-7 w-full items-center gap-2 rounded-input px-2 text-left text-meta text-foreground-secondary hover:bg-surface-hover';
  const section = 'px-2 pb-1 pt-2 text-meta font-medium text-foreground-secondary';
  return (
    <>
      <Popover.Root>
        <Popover.Trigger className={button('secondary', 'gap-2')} aria-label={`Presenter controls, demo date ${fmtDay(today)}`}>
          <CalendarDays size={16} className="text-foreground-secondary" aria-hidden />
          <span className="hidden tabular-nums sm:inline">{fmtDay(today)}</span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="end" sideOffset={6} className="z-50 w-[min(320px,calc(100vw-32px))] rounded-card border border-border bg-surface p-2 shadow-popover">
            <div className="flex items-center justify-between px-2 pb-1 pt-1">
              <span className="text-panel text-foreground">Presenter</span>
              <SimulatedTag label="Demo" />
            </div>
            <div className={section}>Demo scenarios</div>
            <Popover.Close asChild>
              <button type="button" className={item} onClick={() => setDialog('scenarios')}>
                <PlayCircle size={16} aria-hidden /> Load scenario…
                {scenario && <span className="ml-auto truncate text-meta text-foreground-tertiary">{scenarioById(scenario)?.name}</span>}
              </button>
            </Popover.Close>
            <Popover.Close asChild>
              <button type="button" className={item} aria-pressed={guide} onClick={() => onGuide(!guide)}>
                <BookOpen size={16} aria-hidden /> {guide ? 'Hide presenter guide' : 'Presenter guide'}
              </button>
            </Popover.Close>
            <div className={section}>Demo clock</div>
            <label className="flex items-center gap-2 px-2 py-1 text-table">
              <span className="text-foreground-secondary">Demo date</span>
              <input type="date" aria-label="Set demo date" value={today} onChange={(e) => e.target.value && setDate(e.target.value)}
                className="ml-auto h-8 rounded-input border border-border-strong bg-surface px-2 text-table" />
            </label>
            <div className="flex flex-wrap gap-1.5 px-2 py-1">
              <button type="button" className={button()} onClick={() => advanceDays(1)}>+1 day</button>
              <button type="button" className={button()} onClick={() => advanceDays(7)}>+1 week</button>
              <button type="button" className={button()} onClick={run0830} title="Send the 08:30 digest to everyone with items due">
                <Sun size={16} aria-hidden /> Run 08:30
              </button>
            </div>
            <div className="my-1.5 h-px bg-border" />
            <Popover.Close asChild>
              <button type="button" className={item} onClick={() => setDialog('reset')}>
                <RotateCcw size={16} aria-hidden /> Reset demo…
              </button>
            </Popover.Close>
            <div className={section}>Developer utilities</div>
            <Popover.Close asChild>
              <button type="button" className={dev} onClick={() => navigate('/outbox')}><Mail size={14} aria-hidden /> Simulated outbox <span className="ml-auto tabular-nums">{mail}</span></button>
            </Popover.Close>
            <Popover.Close asChild>
              <button type="button" className={dev} onClick={() => navigate('/my-day?phone=1')}><Smartphone size={14} aria-hidden /> My Day in a phone frame</button>
            </Popover.Close>
            <Popover.Close asChild>
              <button type="button" className={dev} onClick={() => navigate('/styleguide')}><Code2 size={14} aria-hidden /> Styleguide</button>
            </Popover.Close>
            <Popover.Close asChild>
              <button type="button" className={dev} onClick={() => navigate('/debug')}><Wrench size={14} aria-hidden /> Debug</button>
            </Popover.Close>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {dialog === 'scenarios' && <ScenarioLauncher onClose={() => setDialog(null)} onLoaded={() => { setDialog(null); onGuide(true); }} />}
      {dialog === 'reset' && <ResetDialog onClose={() => setDialog(null)} />}
    </>
  );
}

function ResetDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const resetDemo = useStore((s) => s.resetDemo);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Reset demo" size="sm"
      footer={<><button type="button" className={button('secondary')} onClick={onClose}>Cancel</button>
        <button type="button" className={button('danger')} onClick={() => { resetDemo(); navigate(homeOf(useStore.getState().currentPersonId)); toast('Demo reset to 13 Oct'); onClose(); }}>Reset demo</button></>}>
      <p className="text-body text-foreground">All demo changes are replaced by the 13 Oct starting data. View preferences such as the sidebar and project view are kept.</p>
    </Dialog>
  );
}

function ScenarioLauncher({ onClose, onLoaded }: { onClose: () => void; onLoaded: () => void }) {
  const navigate = useNavigate();
  const [pick, setPick] = useState<Scenario | null>(null);
  const load = (sc: Scenario) => {
    loadScenario(sc.id);
    navigate(sc.route);
    window.scrollTo(0, 0);
    toast(`Scenario loaded: ${sc.name}`);
    onLoaded();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={pick ? `Load “${pick.name}”` : 'Demo scenarios'} size="lg"
      footer={pick ? <><button type="button" className={button('secondary')} onClick={() => setPick(null)}>Back</button>
        <button type="button" className={button('primary')} onClick={() => load(pick)}>Replace demo data and load</button></> : undefined}>
      {pick ? (
        <div className="flex flex-col gap-3 text-body">
          <p>Loading replaces all current demo data, including anything created in this session, with this scenario's starting state. View preferences are kept.</p>
          <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-2 text-table">
            <dt className="text-foreground-secondary">Starts as</dt><dd>{personaLabel(pick.persona)}</dd>
            <dt className="text-foreground-secondary">Starting state</dt><dd>{pick.start}</dd>
            <dt className="text-foreground-secondary">Outcome</dt><dd>{pick.outcome}</dd>
          </dl>
        </div>
      ) : (
        <ol className="flex flex-col">
          {SCENARIOS.map((sc, i) => (
            <li key={sc.id} className="flex flex-col gap-2 border-b border-border py-3 last:border-0 sm:flex-row sm:items-start">
              <span className="w-6 shrink-0 text-table font-medium tabular-nums text-foreground-tertiary">{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-body font-medium text-foreground">{sc.name}</span>
                <span className="block text-table text-foreground-secondary">{sc.objective}</span>
                <span className="mt-1 block text-meta text-foreground-secondary">Starts as {personaLabel(sc.persona)} · {sc.steps.length} steps</span>
              </span>
              <button type="button" className={button('secondary')} aria-label={`Choose scenario ${sc.name}`} onClick={() => setPick(sc)}>Choose</button>
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}

/** Step-by-step guide for the loaded scenario. Ticks come from actual state; talking points have no tick. It sits below
 *  every drawer and dialog (z-5), so operational detail panels always win while it is open. */
export function PresenterGuide({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const state = useStore();
  const setPersona = useStore((s) => s.setPersona);
  const sc = scenarioById(state.scenario);
  const cur = sc ? currentStep(sc, state) : -1;
  const jump = (persona: string, route: string) => { setPersona(persona); navigate(route); window.scrollTo(0, 0); };
  const verifiable = sc?.steps.filter((x) => x.done) ?? [];
  const doneCount = verifiable.filter((x) => x.done!(state)).length;
  return (
    <aside aria-label="Presenter guide" className="fixed bottom-0 right-0 top-14 z-[5] flex w-full flex-col border-l border-border bg-surface shadow-popover sm:w-[380px]">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-section text-foreground">{sc ? sc.name : 'Presenter guide'}</h2>
          {sc && <p className="text-meta tabular-nums text-foreground-secondary">{doneCount} / {verifiable.length} verified steps done</p>}
        </div>
        <IconButton label="Close presenter guide" onClick={onClose}><X size={16} /></IconButton>
      </div>
      {!sc ? (
        <p className="px-4 py-6 text-table text-foreground-secondary">No scenario loaded. Choose one from Presenter › Load scenario.</p>
      ) : (
        <ol className="flex-1 overflow-y-auto">
          <li className="border-b border-border px-4 py-3 text-table text-foreground-secondary">{sc.objective}</li>
          {sc.steps.map((st, i) => {
            const ok = st.done?.(state);
            const isCur = i === cur;
            return (
              <li key={i} aria-current={isCur ? 'step' : undefined} className={cx('border-b border-border px-4 py-3', isCur && 'bg-background-secondary')}>
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 shrink-0" aria-hidden>
                    {ok ? <Check size={16} className="text-success" /> : st.done ? <Circle size={16} className={isCur ? 'text-foreground' : 'text-foreground-tertiary'} /> : <span className="block w-4 text-center text-meta tabular-nums text-foreground-tertiary">{i + 1}</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-table font-medium text-foreground">{st.action}</span>
                      {ok && <Badge tone="success">Done</Badge>}
                      {!st.done && <Badge>Talking point</Badge>}
                    </span>
                    <span className="mt-1 block text-meta text-foreground-secondary">Expected: {st.expect}</span>
                    <span className="block text-meta text-foreground-secondary">Point: {st.point}</span>
                    <button type="button" data-step={i + 1} onClick={() => jump(st.persona, st.route)}
                      className={cx(button(isCur ? 'primary' : 'secondary', 'mt-2'), state.currentPersonId === st.persona && !isCur && '!bg-surface-active')}>
                      {personaLabel(st.persona)} →
                    </button>
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <p className="border-t border-border px-4 py-2 text-meta text-foreground-secondary">Ticks come from the demo data, not from clicking through.</p>
    </aside>
  );
}
