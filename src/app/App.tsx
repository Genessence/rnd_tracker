import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { canAccessRoute } from '../domain/access';
import { toast } from '../store/toast';
import { useStore } from '../store/store';
import { homeOf } from './personas';
import { Shell } from './Shell';

// Phase 05 (5F): pages load per route (smaller first load); the shell stays while a page chunk arrives.
const StyleguidePage = lazy(() => import('../features/styleguide/StyleguidePage').then((m) => ({ default: m.StyleguidePage })));
const DebugPage = lazy(() => import('../features/debug/DebugPage').then((m) => ({ default: m.DebugPage })));
const TowerPage = lazy(() => import('../features/tower/TowerPage').then((m) => ({ default: m.TowerPage })));
const TeamPage = lazy(() => import('../features/team/TeamPage').then((m) => ({ default: m.TeamPage })));
const MyDayPage = lazy(() => import('../features/myday/MyDayPage').then((m) => ({ default: m.MyDayPage })));
const ProjectsPage = lazy(() => import('../features/project/ProjectsPage').then((m) => ({ default: m.ProjectsPage })));
const ProjectPage = lazy(() => import('../features/project/ProjectPage').then((m) => ({ default: m.ProjectPage })));
const MeetingsPage = lazy(() => import('../features/meetings/MeetingsPage').then((m) => ({ default: m.MeetingsPage })));
const MeetingPage = lazy(() => import('../features/meetings/MeetingPage').then((m) => ({ default: m.MeetingPage })));
const OutboxPage = lazy(() => import('../features/outbox/OutboxPage').then((m) => ({ default: m.OutboxPage })));
const LedgerPage = lazy(() => import('../features/ledger/LedgerPage').then((m) => ({ default: m.LedgerPage })));
const RequestsPage = lazy(() => import('../features/requests/RequestsPage').then((m) => ({ default: m.RequestsPage })));
const PortfolioPage = lazy(() => import('../features/portfolio/PortfolioPage').then((m) => ({ default: m.PortfolioPage })));
const ApprovalsPage = lazy(() => import('../features/approvals/ApprovalsPage').then((m) => ({ default: m.ApprovalsPage })));
const LabsPage = lazy(() => import('../features/labs/LabsPage').then((m) => ({ default: m.LabsPage })));
const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ProgrammePage = lazy(() => import('../features/programme/ProgrammePage').then((m) => ({ default: m.ProgrammePage })));

function Home() {
  const personId = useStore((s) => s.currentPersonId);
  return <Navigate to={homeOf(personId)} replace />;
}

/** Route-level permission (src/domain/access.ts canAccessRoute): a refused route sends the persona home. */
function Guard({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const personId = useStore((s) => s.currentPersonId);
  const allowed = useStore((s) => canAccessRoute(s, s.currentPersonId, pathname));
  useEffect(() => { if (!allowed) toast('That page is not available for this persona', { tone: 'warn' }); }, [allowed, pathname]);
  return allowed ? <>{children}</> : <Navigate to={homeOf(personId)} replace />;
}

export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/styleguide" element={<Suspense fallback={null}><StyleguidePage /></Suspense>} />
        <Route path="/debug" element={<Suspense fallback={null}><DebugPage /></Suspense>} />
        <Route element={<Guard><Shell /></Guard>}>
          <Route path="/tower" element={<TowerPage />} />
          <Route path="/team/:teamId" element={<TeamPage />} />
          <Route path="/my-day" element={<MyDayPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:id" element={<ProjectPage />} />
          <Route path="/meetings" element={<MeetingsPage />} />
          <Route path="/meetings/:id" element={<MeetingPage />} />
          <Route path="/outbox" element={<OutboxPage />} />
          <Route path="/ledger" element={<LedgerPage />} />
          <Route path="/requests" element={<RequestsPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/portfolio" element={<PortfolioPage />} />
          <Route path="/approvals" element={<ApprovalsPage />} />
          <Route path="/labs" element={<LabsPage />} />
          <Route path="/programmes/:id" element={<ProgrammePage />} />
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
