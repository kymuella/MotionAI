import { createRoot } from 'react-dom/client';
import { calendarReturn, plannerEntry, siteRoutes } from '../shared/siteRoutes';

const root = createRoot(document.getElementById('root')!);
const path = window.location.pathname.replace(/\/+$/, '') || siteRoutes.home;
const legacyCalendarReturn = path === siteRoutes.home && calendarReturn(new URLSearchParams(window.location.search).get('calendar'));

if (legacyCalendarReturn) {
  window.location.replace(plannerEntry(siteRoutes.planner, window.location.search));
} else if (path === siteRoutes.login || path === siteRoutes.planner) {
  const page = path === siteRoutes.login ? 'login' : 'planner';
  document.title = page === 'login' ? 'Log in | Motion' : 'Planner | Motion';
  import('./plannerEntry').then(({ PlannerEntry }) => root.render(<PlannerEntry page={page} />));
} else if (path === siteRoutes.founders) {
  document.title = 'Founders | Motion';
  import('./features/home/Founders').then(({ Founders }) => root.render(<Founders />));
} else {
  import('./features/home/Home').then(({ Home }) => root.render(<Home />));
}
