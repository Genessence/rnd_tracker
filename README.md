# R&D Control Tower: clickable demo

A front-end-only demo of the R&D Control Tower for Amber's R&D team. It runs entirely in the browser on seed data taken from the R&D AC deck of 13 Oct 2026. There is no backend and there are no network calls. Every click changes state in the browser, saved to `localStorage`.

## Run and build

Requires Node 22.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check, then write static files to dist/
npm run preview    # serve dist/ locally
npm test           # Vitest unit tests
npm run e2e        # Playwright
```

## Deploy

`npm run build` produces a self-contained `dist/` folder. It uses relative asset paths and hash routing (`#/tower`), so it works from any static host or subfolder without rewrite rules:

- **Netlify:** drag `dist/` onto app.netlify.com/drop, or set build command `npm run build` and publish directory `dist`.
- **Vercel:** framework preset "Vite", output directory `dist`.
- **GitHub Pages, S3, an intranet share:** copy the contents of `dist/` as they are.

## Personas

Use the persona switcher at the bottom of the sidebar. Each persona opens on its own home screen.

| Persona | Role | Home |
| --- | --- | --- |
| Mahender Kumar | R&D head | Control Tower `#/tower` |
| Satbir Singh | RAC team leader | Team workspace `#/team/rac` |
| Jatin Sharma | RAC engineer | My Day `#/my-day` |
| Dhiraj Gupta | Electronics software lead | Team workspace `#/team/electronics` |
| DQA Lead | DQA approver (gates) | Approvals `#/approvals` |
| Deepak Kumar | Lab lead (test slots) | Labs `#/labs` |
| Management | View only | Portfolio `#/portfolio` |

## Demonstration

Open **Presenter** (the date button in the header):
- **Load scenario…** lists five scenarios: Cross-department delay, Manufacturing stage gate, Shared model dependency, Resource and lab bottleneck, New product development. Loading asks for confirmation, replaces the demo data with the scenario's start, switches persona and opens the **Presenter guide**. Ticks in the guide come from the demo data, not from clicking Next.
- **Demo clock**: set the date, +1 day, +1 week, Run 08:30.
- **Reset demo…** restores the 13 Oct starting data (asks first; view preferences are kept).
- Developer utilities: simulated outbox, My Day phone frame, styleguide, debug.

Scenario definitions: `src/app/scenarios.ts`. Demo data layer: `src/domain/demoData.ts`. Presenter script: `docs/collateral/CLIENT_DEMO_SCRIPT.md`.

## Tests and collateral

```bash
npm test                                          # Vitest
npm run e2e                                       # Playwright (builds and serves on :4173)
npx playwright test -c playwright.collateral.config.ts tests/collateral/capture.spec.ts   # screenshot package
npx playwright test -c playwright.collateral.config.ts tests/collateral/sweep.spec.ts     # 6-width overflow sweep
```

## What is simulated

Everything. This is a demo of the workflow, not a working system.

- **All data.** People, projects, tasks, requests and decisions come from `seed/` (from the 13 Oct deck), plus deterministic filler so the counts match the deck. A labelled demo layer (`src/domain/demoData.ts`) adds illustrative schedules to ten projects and scenario records (tagged "Demo" / "Demo scenario"); these are not Amber-approved schedules. Email addresses are fake (`*.demo@example.com`).
- **Microsoft Teams.** Join links are fake (`https://teams.microsoft.com/l/meetup-join/DEMO-…`); no meeting is created.
- **Outlook.** Every email lands in the in-app Outbox only. Nothing is sent. Replies are buttons inside the Outbox.
- **Meeting transcript.** "Simulate: meeting ended" loads the fixed sample `seed/demo-meeting-transcript.vtt`. The MOM is drafted by simple rules, not by AI.
- **AQMS / Teamcenter.** These are referred to by name only; there is no integration.
- **Users and login.** The persona switcher stands in for sign-in; there is no security.

Each simulated integration carries a "Simulated" tag on screen.
