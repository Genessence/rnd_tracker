# Scheduling model (Phase 04)

Pure engine: `src/domain/schedule.ts`. Integration: `src/domain/rules.ts` (`propagatePlan`, `propagateRequestDate`) and `src/domain/health.ts` (`projectSchedule`, `milestoneImpact`). Demo graph: `src/domain/demoDependencies.ts`.

## Dependency model

- `Dependency { from, to, type: 'FS', lagDays?, note? }`. Ids are stable activity references (`${projectId}:${activityId}`), never titles.
- Only finish-to-start dependencies are implemented, with an optional lag in working days. Other relationship types are not implemented.
- Activities with no edges run in parallel and keep their own forecast.
- **Template data:** RD-CYCLE-AC-v1 has no usable dependency data. There is one `parallelWith` value ("45" on A3_7_6), and its meaning is unclear. Row order is **not** treated as dependency.
- **Demo graph:** `npdDvDependencies` is an *illustrative POC graph, not client-approved*. It is built from activity names for the DV stage (33 activities, 37 edges) and used for `prj-rac-01` and any FULL_NPD project (including the Top Discharge ODU models).
  - **Branches:** documentation; material → assembly → construction; software validation (A3_7_9, blocked by req-001); psychrometric lab, manual lab and production-observation testing converging on reliability; drawings. All converge on DV sign-off (A3_8).
  - It is ordered so the seeded forecasts already agree with it, so loading changes nothing.

## Working-day assumptions

- The calendar is Monday to Friday, with no holidays.
- Durations are working days (`plannedDays`). A null duration counts as 1 and is flagged.
- All "today" logic uses `demoToday`.

## Algorithm

1. **Validate:** missing references, self-dependencies, negative lag and duplicate ids are errors, and nothing is scheduled. A duplicate edge is a warning. A **cycle** returns its path and is never ignored.
2. **Order:** topological order with ties broken by id (deterministic).
3. **Forward pass:**
   - Done activities are fixed facts at their actual date.
   - Start = the latest of the earliest start, each predecessor's finish + lag + 1 working day, and today (for open work).
   - Finish = the latest of start + duration − 1, the owner's forecast, the accepted external commitment + 1 working day, and today.
   - The engine never pulls a forecast earlier. `driver` records what set the finish.
4. **Backward pass:** latest finish and latest start from the stage target (default: the stage milestone). **Total float** = working days from finish to latest finish. **Critical** = float ≤ 0 on an activity that isn't done.
5. **Basis per stage:**
   - *complete:* every open activity is in the graph.
   - *partial:* some are.
   - *none:* no edges; the existing sequential schedule is kept.
   - The UI labels *partial* as "Forecast based on available dependencies". Critical path is shown only for *complete* stages.

## External request constraints

- Only **accepted** commitments constrain the schedule (`hasAcceptedCommitment`). A proposed date has no effect.
- After receipt is confirmed, the constraint is released. Engineering work is never completed automatically.

## Forecast propagation

- `recomputeForecasts(…, changedId, originId)` returns only the moved activity and the activities whose finish traces back to it through driving predecessors. Each change carries `originId`.
- **Store:** `moveForecast` on an activity and request acceptance or revision call `propagatePlan`. It uses the engine when the moved activity is in a graph, and otherwise the original sequential cascade (`cascadePlan`).
- Parallel branches stay unchanged (tested). Baselines never change. Done activities never move.
- **Shared requests:** every consumer project recomputes its own graph. Only the primary consumer's change counts as a root cause; the others link to it through `originId`.

## Critical path and float

- `criticalPath(result, stage)` returns the zero-float chain, or null unless that stage's basis is complete.
- `slippageRootCause` explains which activity or external constraint drives the projected slip.
- Example: accepting req-001 at 29 Oct moves A3_7_9 to 30 Oct and A3_8 to 2 Nov. The DV milestone variance is +3 working days, and the critical path is A3_7_9 → A3_8.

## Delay attribution

| Measure | Definition |
|---|---|
| Gross activity-day slippage | Sum of every later forecast move (`grossSlippage`); overlapping knock-ons are counted again |
| Root-cause delay | Only changes without an `originId` (`rootCauseSlippage`, ledger department totals) |
| Net milestone variance | Committed vs forecast stage milestone (`milestoneVariance`), the number that matters for the project |

Overlapping downstream delays are never summed as independent project days.

## Limitations

- Only the DV stage has a (demo) graph; other stages are basis *none* or *partial*. Critical path is not claimed elsewhere.
- No resource levelling and no calendars per team.
- `schedule()` output rows lift overdue unfinished activities to today. Displays (Gantt bars) use stored dates and read rows only for float, critical and driver.
- If a commitment equals the current forecast exactly, propagation leaves the forecast alone, while the engine reads it as commitment + 1 day.
- Phase 05: an approved activity date extension that moves the forecast pushes driven successors exactly like a forecast move (`applyExtension` → `propagatePlan`); followers link to the extension's forecast change (`originId`), so the root cause is counted once. Successor baselines and commitments do not change.
