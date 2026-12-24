import type { StaffPermission } from '@omnivo/contracts';
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from '@tanstack/react-router';

import { auditSearch } from './lib/audit';
import { paymentsSearch, templatesSearch, workspacesSearch } from './lib/console';
import { landingFor, type LinkTo } from './lib/nav';
import { peopleSearch } from './lib/people';
import { restoreSession } from './lib/session';
import { sessionStore } from './lib/session-store';

const rootRoute = createRootRoute({ component: Outlet });

// Each page is its own chunk (lazyRouteComponent), as in the ERP app: the sign-in page does not
// download the shell's menus or the plan editor

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  // Someone already signed in goes to the console
  beforeLoad: async () => {
    await restoreSession();
    if (sessionStore.getState().status === 'signed-in') throw redirect({ to: '/' });
  },
  component: lazyRouteComponent(() => import('./routes/sign-in'), 'SignInPage'),
});

// A pathless layout: every page under it needs a sign-in, and sits inside the shell
const consoleRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'console',
  beforeLoad: async () => {
    await restoreSession();
    if (sessionStore.getState().status !== 'signed-in') throw redirect({ to: '/sign-in' });
  },
  component: lazyRouteComponent(() => import('./routes/shell'), 'Shell'),
});

// `/` has no page of its own: it opens the first page the person's role may open
const indexRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: landingFor(sessionStore.getState().me?.permissions ?? []) });
  },
});

// Step 23b.6: the plans list, and one product's page. /plans/new is a path of its own, so the
// router matches it before $planId (a static segment wins), and "new" never reaches the API as an id
const plansRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/plans',
  component: lazyRouteComponent(() => import('./routes/plans'), 'PlansPage'),
});

// One page for both: PlanPage reads the id, and without one it is a new product. A role that may
// only read the plans goes to the list: the page would be a form it cannot send (found in 23b.6's
// smoke run, where a Support member typed /plans/new and got an "Add plan" the API refuses)
const newPlanRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/plans/new',
  beforeLoad: needs('platform.plans.manage', '/plans'),
  component: lazyRouteComponent(() => import('./routes/plan'), 'PlanPage'),
});

const planRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/plans/$planId',
  component: lazyRouteComponent(() => import('./routes/plan'), 'PlanPage'),
});

// Step 23b.7: Publish, the releases, the team and the audit log. A page whose permission the role
// lacks sends the person to `/` (their first page): the API would refuse each request, and a page
// of errors helps nobody. A link to it is hidden too (lib/nav.ts); this covers a typed address
function needs(permission: StaffPermission, fallback: LinkTo | '/' = '/') {
  return () => {
    const permissions = sessionStore.getState().me?.permissions ?? [];
    if (!permissions.includes(permission)) throw redirect({ to: fallback });
  };
}

const publishRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/publish',
  component: lazyRouteComponent(() => import('./routes/publish'), 'PublishPage'),
});

const releasesRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/releases',
  component: lazyRouteComponent(() => import('./routes/releases'), 'ReleasesPage'),
});

const releaseRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/releases/$releaseId',
  component: lazyRouteComponent(() => import('./routes/release'), 'ReleasePage'),
});

const teamRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/team',
  beforeLoad: needs('platform.staff.manage'),
  component: lazyRouteComponent(() => import('./routes/team'), 'TeamPage'),
});

const auditRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/audit',
  validateSearch: auditSearch,
  beforeLoad: needs('platform.audit.read'),
  component: lazyRouteComponent(() => import('./routes/audit'), 'AuditPage'),
});

// Step 24d.5: the workspaces, their payments and the platform's coupons (D11). Each page needs its
// own read permission, like Team: a role without it goes to its first page
const workspacesRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/workspaces',
  validateSearch: workspacesSearch,
  beforeLoad: needs('platform.workspaces.read'),
  component: lazyRouteComponent(() => import('./routes/workspaces'), 'WorkspacesPage'),
});

const workspaceRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/workspaces/$tenantId',
  beforeLoad: needs('platform.workspaces.read'),
  component: lazyRouteComponent(() => import('./routes/workspace'), 'WorkspacePage'),
});

// Step 42: the shop templates and who has which, super admins only
const templatesRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/templates',
  validateSearch: templatesSearch,
  beforeLoad: needs('platform.designs.manage'),
  component: lazyRouteComponent(() => import('./routes/templates'), 'TemplatesPage'),
});

// Step 41 (41.5): the unused-workspace cleanup, read only
const cleanupRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/cleanup',
  beforeLoad: needs('platform.workspaces.read'),
  component: lazyRouteComponent(() => import('./routes/cleanup'), 'CleanupPage'),
});

// Step 31a: People, super admins only (P1). needs() sends anyone else to their first page; the
// API is still the real guard
const peopleRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/people',
  validateSearch: peopleSearch,
  beforeLoad: needs('platform.accounts.read'),
  component: lazyRouteComponent(() => import('./routes/people'), 'PeoplePage'),
});

const personRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/people/$userId',
  beforeLoad: needs('platform.accounts.read'),
  component: lazyRouteComponent(() => import('./routes/person'), 'PersonPage'),
});

const paymentsRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/payments',
  validateSearch: paymentsSearch,
  beforeLoad: needs('platform.payments.read'),
  component: lazyRouteComponent(() => import('./routes/payments'), 'PaymentsPage'),
});

const paymentRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/payments/$paymentId',
  beforeLoad: needs('platform.payments.read'),
  component: lazyRouteComponent(() => import('./routes/payment'), 'PaymentPage'),
});

const couponsRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/coupons',
  beforeLoad: needs('platform.coupons.read'),
  component: lazyRouteComponent(() => import('./routes/coupons'), 'CouponsPage'),
});

const accountRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/account',
  component: lazyRouteComponent(() => import('./routes/account'), 'AccountPage'),
});

const routeTree = rootRoute.addChildren([
  signInRoute,
  consoleRoute.addChildren([
    indexRoute,
    workspacesRoute,
    templatesRoute,
    workspaceRoute,
    peopleRoute,
    personRoute,
    cleanupRoute,
    paymentsRoute,
    paymentRoute,
    couponsRoute,
    plansRoute,
    newPlanRoute,
    planRoute,
    publishRoute,
    releasesRoute,
    releaseRoute,
    teamRoute,
    auditRoute,
    accountRoute,
  ]),
]);

export const router = createRouter({
  routeTree,
  // Pointing at a link downloads its page; the click then paints at once (as in the ERP app)
  defaultPreload: 'intent',
  defaultPreloadDelay: 50,
});

// Typed links: <Link to="/acount"> is a compile error
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
