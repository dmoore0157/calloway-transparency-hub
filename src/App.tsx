import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';

function RedirectWithParam({ to, param = 'id' }: { to: string; param?: string }) { const params = useParams(); return <Navigate to={to + (params[param] ?? '')} replace />; }
import { Shell } from './components/Shell';
import { CityLayout, CityOverview, CityDecisions, CityRoads, CityPlanning, CityRecords } from './pages/city/City';
import { CityPeople, CityPerson } from './pages/city/CityCouncil';
import { CityMoneyLayout, CityMoneyOverview, CityMoneySources, CityMoneyWhere, CityMoneyBva, CityMoneyLines, CityMoneyGrants, CityMoneyDebt } from './pages/city/CityMoney';
import { ExplainProvider } from './components/Explain';
import Home from './pages/Home';
import BriefPage, { SharedStoryPage } from './pages/brief/Brief';
import NewsletterPage from './pages/brief/Newsletter';
import PastIssuesPage from './pages/brief/PastIssues';
import MoneyLayout from './pages/money/MoneyLayout';
import MoneyOverview from './pages/money/Overview';
import Sources from './pages/money/Sources';
import WhereItGoes from './pages/money/WhereItGoes';
import BudgetVsActual from './pages/money/BudgetVsActual';
import Lines, { LinePage } from './pages/money/Lines';
import Grants from './pages/money/Grants';
import Debt from './pages/money/Debt';
import DecisionsLayout from './pages/decisions/DecisionsLayout';
import DecisionsOverview from './pages/decisions/Overview';
import Meetings, { MeetingPage } from './pages/decisions/Meetings';
import CalendarPage from './pages/decisions/Calendar';
import Votes, { MotionPage } from './pages/decisions/Votes';
import Members, { MemberPage } from './pages/decisions/Members';
import Ordinances from './pages/decisions/Ordinances';
import WhoRepresentsMe from './pages/decisions/WhoRepresentsMe';
import { RecordsLayout, Reports, Sources as RecordSources, Glossary, DataDownloads, Corrections, About } from './pages/records/Records';
import { Audits, AuditPage } from './pages/records/Audits';
import { AskPage, SharedAnswerPage } from './pages/ask/Ask';
import { LeadersLayout, Profiles, LeaderPage, OfficePage, Elections, ElectionPage } from './pages/leaders/Leaders';
import Feedback, { IdeaPage } from './pages/feedback/Feedback';
import { Scoreboard, AllCommitments, CommitmentPage, Methodology } from './pages/accountability/Accountability';

const RoadsLayout = lazy(() => import('./pages/roads/RoadsLayout'));
const TicketMap = lazy(() => import('./pages/roads/TicketMap'));
const TicketList = lazy(() => import('./pages/roads/TicketList'));
const Districts = lazy(() => import('./pages/roads/Districts'));
const Report = lazy(() => import('./pages/roads/Report'));
const TicketPage = lazy(() => import('./pages/roads/TicketPage'));
const Admin = lazy(() => import('./pages/admin/Admin').then((m) => ({ default: m.AdminLayout })));
const AdminOverview = lazy(() => import('./pages/admin/Admin').then((m) => ({ default: m.AdminOverview })));
const AdminPhotos = lazy(() => import('./pages/admin/Admin').then((m) => ({ default: m.AdminPhotos })));
const AdminTickets = lazy(() => import('./pages/admin/Admin').then((m) => ({ default: m.AdminTickets })));
const AdminIdeas = lazy(() => import('./pages/admin/Admin').then((m) => ({ default: m.AdminIdeas })));
const AdminFlags = lazy(() => import('./pages/admin/Admin').then((m) => ({ default: m.AdminFlags })));
const AdminCommitments = lazy(() => import('./pages/admin/Admin').then((m) => ({ default: m.AdminCommitments })));
const AdminTraffic = lazy(() => import('./pages/admin/Admin').then((m) => ({ default: m.AdminTraffic })));
const AdminMerch = lazy(() => import('./pages/admin/AdminMerch'));
const AdminContributors = lazy(() => import('./pages/admin/AdminContributors'));
const AdminNotifications = lazy(() => import('./pages/admin/AdminNotifications'));
const AdminBrief = lazy(() => import('./pages/brief/AdminBrief'));

const Loading = () => <p className="muted" style={{ padding: 24 }}>Loading…</p>;
const County = lazy(() => import('./pages/County'));
const GetApp = lazy(() => import('./pages/app/GetApp'));
const Shop = lazy(() => import('./pages/shop/Shop'));
const Support = lazy(() => import('./pages/support/Support'));

export default function App() {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return (
    <BrowserRouter basename={base}>
      <ExplainProvider>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route element={<Shell />}>
              <Route index element={<Home />} />
              <Route path="county" element={<County />} />
              <Route path="app" element={<GetApp />} />
              <Route path="shop" element={<Shop />} />
              <Route path="support" element={<Support />} />
              <Route path="city" element={<CityLayout />}>
                <Route index element={<CityOverview />} /><Route path="money" element={<CityMoneyLayout />}><Route index element={<CityMoneyOverview />} /><Route path="sources" element={<CityMoneySources />} /><Route path="where-it-goes" element={<CityMoneyWhere />} /><Route path="budget-vs-actual" element={<CityMoneyBva />} /><Route path="lines" element={<CityMoneyLines />} /><Route path="grants" element={<CityMoneyGrants />} /><Route path="debt" element={<CityMoneyDebt />} /></Route><Route path="decisions" element={<CityDecisions />} />
                <Route path="people" element={<CityPeople />} /><Route path="people/:id" element={<CityPerson />} /><Route path="roads" element={<CityRoads />} /><Route path="records" element={<CityRecords />} /><Route path="planning" element={<CityPlanning />} />
              </Route>
              <Route path="brief" element={<BriefPage />} /><Route path="brief/story/:id" element={<SharedStoryPage />} /><Route path="brief/newsletter" element={<NewsletterPage />} /><Route path="brief/issues" element={<PastIssuesPage />} /><Route path="brief/issues/:id" element={<PastIssuesPage />} />
              <Route path="money" element={<MoneyLayout />}>
                <Route index element={<MoneyOverview />} /><Route path="sources" element={<Sources />} /><Route path="where-it-goes" element={<WhereItGoes />} /><Route path="budget-vs-actual" element={<BudgetVsActual />} />
                <Route path="lines" element={<Lines />} /><Route path="lines/:account" element={<LinePage />} /><Route path="grants" element={<Grants />} /><Route path="debt" element={<Debt />} />
              </Route>
              <Route path="decisions" element={<DecisionsLayout />}>
                <Route index element={<DecisionsOverview />} /><Route path="meetings" element={<Meetings />} /><Route path="meetings/:id" element={<MeetingPage />} /><Route path="calendar" element={<CalendarPage />} />
                <Route path="votes" element={<Votes />} /><Route path="motions/:id" element={<MotionPage />} /><Route path="members" element={<Members />} /><Route path="members/:id" element={<MemberPage />} />
                <Route path="ordinances" element={<Ordinances />} /><Route path="who-represents-me" element={<WhoRepresentsMe />} />
              </Route>
              <Route path="roads" element={<RoadsLayout />}>
                <Route index element={<TicketMap />} /><Route path="report" element={<Report />} /><Route path="list" element={<TicketList />} /><Route path="districts" element={<Districts />} /><Route path="tickets/:id" element={<TicketPage />} />
              </Route>
              <Route path="leaders" element={<LeadersLayout />}>
                <Route index element={<Profiles />} /><Route path="promises" element={<Scoreboard />} /><Route path="promises/all" element={<AllCommitments />} /><Route path="methodology" element={<Methodology />} /><Route path="commitments/:id" element={<CommitmentPage />} />
                <Route path="elections" element={<Elections />} /><Route path="elections/:id" element={<ElectionPage />} /><Route path="office/:id" element={<OfficePage />} /><Route path=":id" element={<LeaderPage />} />
              </Route>
              <Route path="accountability" element={<Navigate to="/leaders/promises" replace />} /><Route path="accountability/all" element={<Navigate to="/leaders/promises/all" replace />} /><Route path="accountability/methodology" element={<Navigate to="/leaders/methodology" replace />} />
              <Route path="accountability/commitments/:id" element={<RedirectWithParam to="/leaders/commitments/" />} /><Route path="accountability/:memberId" element={<RedirectWithParam to="/leaders/" param="memberId" />} />
              <Route path="records" element={<RecordsLayout />}>
                <Route index element={<Reports />} /><Route path="audits" element={<Audits />} /><Route path="audits/:fy" element={<AuditPage />} /><Route path="sources" element={<RecordSources />} /><Route path="glossary" element={<Glossary />} /><Route path="data" element={<DataDownloads />} /><Route path="corrections" element={<Corrections />} /><Route path="about" element={<About />} />
              </Route>
              <Route path="ask" element={<AskPage />} /><Route path="ask/a/:id" element={<SharedAnswerPage />} />
              <Route path="feedback" element={<Feedback />} /><Route path="feedback/ideas/:id" element={<IdeaPage />} />
              <Route path="admin" element={<Admin />}>
                <Route index element={<AdminOverview />} /><Route path="photos" element={<AdminPhotos />} /><Route path="tickets" element={<AdminTickets />} /><Route path="ideas" element={<AdminIdeas />} /><Route path="flags" element={<AdminFlags />} /><Route path="commitments" element={<AdminCommitments />} /><Route path="traffic" element={<AdminTraffic />} /><Route path="brief" element={<AdminBrief />} /><Route path="notifications" element={<AdminNotifications />} /><Route path="merch" element={<AdminMerch />} /><Route path="contributors" element={<AdminContributors />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </ExplainProvider>
    </BrowserRouter>
  );
}
