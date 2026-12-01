import {
  adminPlanReleaseRoutes,
  adminPlanRoutes,
  platformAuditRoutes,
  type RouteDef,
  staffAuthRoutes,
  staffMeRoutes,
  staffRoleCan,
  staffTeamRoutes,
} from '@omnivo/contracts';
import type { HttpHandler, PathParams } from 'msw';

import { listAudit } from './audit-data';
import { MOCK_SIGNED_IN_KEY, readMockKey } from './fixtures';
import { mock, MockProblem, problem, readBody, readQuery, reply } from './mock';
import {
  archiveProduct,
  createProduct,
  draft,
  getProduct,
  getRelease,
  listProducts,
  listReleases,
  moveProduct,
  previewLink,
  priceHistory,
  publish,
  restoreProduct,
  restoreRelease,
  updateProduct,
} from './plan-data';
import {
  changeRole,
  checkPassword,
  findStaff,
  finishSignIn,
  listTeam,
  meOf,
  refresh,
  removeStaff,
  resetTwoStep,
  setUpTwoStep,
  signOut,
  tokenUserId,
} from './staff-data';

// Step 23b.8: every route the console calls, answered from the mock's data (`pnpm dev:mock` and the
// e2e tests). A route missing here is an error in the console's log (main.tsx), so a new page's
// first request says so plainly.

type Staff = NonNullable<ReturnType<typeof findStaff>>;

// A data function's refusal (MockProblem) as the API's problem. Anything else is a bug in the mock,
// and MSW answers it with a 500
async function answer(work: () => Response | Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof MockProblem)) throw error;
    return problem(error.status, error.code, error.fieldErrors, error.params);
  }
}

// A staff route: the token's person, read on every request and looked up on the team, then the
// route's own permission from the contract, as StaffGuard checks them. No token (or one this mock
// did not make) is 401, so the console refreshes; a person taken off the team is 403 staff_only
function staffRoute(
  route: RouteDef,
  resolve: (input: {
    request: Request;
    params: PathParams;
    actor: Staff;
  }) => Response | Promise<Response>,
): HttpHandler {
  return mock(route, ({ request, params }) =>
    answer(() => {
      const userId = tokenUserId(request.headers.get('authorization'));
      if (userId === null) return problem(401, 'staff_only');
      const actor = findStaff(userId);
      if (actor === undefined) return problem(403, 'staff_only');
      if (
        route.auth === 'staff' &&
        route.staffPermission !== null &&
        !staffRoleCan(actor.role, route.staffPermission)
      ) {
        return problem(403, 'staff_permission_missing', undefined, {
          permission: route.staffPermission,
        });
      }
      return resolve({ request, params, actor });
    }),
  );
}

export const handlers: HttpHandler[] = [
  // -------------------------------------------------------------------------------------------
  // Sign-in (public)

  mock(staffAuthRoutes.signIn, ({ request }) =>
    answer(async () => {
      const body = await readBody(staffAuthRoutes.signIn.body, request);
      return reply(staffAuthRoutes.signIn, checkPassword(body));
    }),
  ),
  mock(staffAuthRoutes.twoStep, ({ request }) =>
    answer(async () => {
      const body = await readBody(staffAuthRoutes.twoStep.body, request);
      return reply(staffAuthRoutes.twoStep, finishSignIn(body));
    }),
  ),
  mock(staffAuthRoutes.setUpTwoStep, ({ request }) =>
    answer(async () => {
      const body = await readBody(staffAuthRoutes.setUpTwoStep.body, request);
      return reply(staffAuthRoutes.setUpTwoStep, setUpTwoStep(body));
    }),
  ),
  // The tab's key stands for the httpOnly cookie (fixtures.ts → MOCK_SIGNED_IN_KEY)
  mock(staffAuthRoutes.refresh, () => {
    const session = refresh(readMockKey(MOCK_SIGNED_IN_KEY));
    return session === null
      ? problem(401, 'session_ended')
      : reply(staffAuthRoutes.refresh, session);
  }),
  mock(staffAuthRoutes.signOut, () => {
    signOut();
    return reply(staffAuthRoutes.signOut, undefined);
  }),

  // -------------------------------------------------------------------------------------------
  // Who is signed in, the team and the audit log

  staffRoute(staffMeRoutes.me, ({ actor }) => reply(staffMeRoutes.me, meOf(actor))),
  staffRoute(staffTeamRoutes.list, () => reply(staffTeamRoutes.list, { items: listTeam() })),
  staffRoute(staffTeamRoutes.changeRole, async ({ request, params, actor }) => {
    const { userId } = staffTeamRoutes.changeRole.params.parse(params);
    const body = await readBody(staffTeamRoutes.changeRole.body, request);
    return reply(staffTeamRoutes.changeRole, changeRole(actor, userId, body));
  }),
  staffRoute(staffTeamRoutes.resetTwoStep, async ({ request, params, actor }) => {
    const { userId } = staffTeamRoutes.resetTwoStep.params.parse(params);
    const { version } = await readBody(staffTeamRoutes.resetTwoStep.body, request);
    return reply(staffTeamRoutes.resetTwoStep, resetTwoStep(actor, userId, version));
  }),
  staffRoute(staffTeamRoutes.remove, async ({ request, params, actor }) => {
    const { userId } = staffTeamRoutes.remove.params.parse(params);
    const { version } = await readBody(staffTeamRoutes.remove.body, request);
    removeStaff(actor, userId, version);
    return reply(staffTeamRoutes.remove, undefined);
  }),
  staffRoute(platformAuditRoutes.list, ({ request }) => {
    const query = readQuery(platformAuditRoutes.list.query, request);
    return reply(platformAuditRoutes.list, listAudit(query));
  }),

  // -------------------------------------------------------------------------------------------
  // The plans

  staffRoute(adminPlanRoutes.listProducts, ({ request }) => {
    const { view } = readQuery(adminPlanRoutes.listProducts.query, request);
    return reply(adminPlanRoutes.listProducts, { items: listProducts(view) });
  }),
  staffRoute(adminPlanRoutes.getProduct, ({ params }) => {
    const { id } = adminPlanRoutes.getProduct.params.parse(params);
    return reply(adminPlanRoutes.getProduct, getProduct(id));
  }),
  staffRoute(adminPlanRoutes.priceHistory, ({ params }) => {
    const { id } = adminPlanRoutes.priceHistory.params.parse(params);
    return reply(adminPlanRoutes.priceHistory, priceHistory(id));
  }),
  staffRoute(adminPlanRoutes.createProduct, async ({ request, actor }) => {
    const body = await readBody(adminPlanRoutes.createProduct.body, request);
    return reply(adminPlanRoutes.createProduct, createProduct(body, actor));
  }),
  staffRoute(adminPlanRoutes.updateProduct, async ({ request, params, actor }) => {
    const { id } = adminPlanRoutes.updateProduct.params.parse(params);
    const body = await readBody(adminPlanRoutes.updateProduct.body, request);
    return reply(adminPlanRoutes.updateProduct, updateProduct(id, body, actor));
  }),
  staffRoute(adminPlanRoutes.moveProduct, async ({ request, params, actor }) => {
    const { id } = adminPlanRoutes.moveProduct.params.parse(params);
    const body = await readBody(adminPlanRoutes.moveProduct.body, request);
    return reply(adminPlanRoutes.moveProduct, { items: moveProduct(id, body, actor) });
  }),
  staffRoute(adminPlanRoutes.archiveProduct, async ({ request, params, actor }) => {
    const { id } = adminPlanRoutes.archiveProduct.params.parse(params);
    const { version } = await readBody(adminPlanRoutes.archiveProduct.body, request);
    return reply(adminPlanRoutes.archiveProduct, archiveProduct(id, version, actor));
  }),
  staffRoute(adminPlanRoutes.restoreProduct, async ({ request, params, actor }) => {
    const { id } = adminPlanRoutes.restoreProduct.params.parse(params);
    const { version } = await readBody(adminPlanRoutes.restoreProduct.body, request);
    return reply(adminPlanRoutes.restoreProduct, restoreProduct(id, version, actor));
  }),

  // -------------------------------------------------------------------------------------------
  // The draft and the releases

  staffRoute(adminPlanReleaseRoutes.draft, () => reply(adminPlanReleaseRoutes.draft, draft())),
  staffRoute(adminPlanReleaseRoutes.previewLink, ({ actor }) =>
    reply(adminPlanReleaseRoutes.previewLink, previewLink(actor)),
  ),
  staffRoute(adminPlanReleaseRoutes.listReleases, ({ request }) => {
    const { limit, cursor } = readQuery(adminPlanReleaseRoutes.listReleases.query, request);
    return reply(adminPlanReleaseRoutes.listReleases, listReleases(limit, cursor));
  }),
  staffRoute(adminPlanReleaseRoutes.getRelease, ({ params }) => {
    const { id } = adminPlanReleaseRoutes.getRelease.params.parse(params);
    return reply(adminPlanReleaseRoutes.getRelease, getRelease(id));
  }),
  staffRoute(adminPlanReleaseRoutes.publish, async ({ request, actor }) => {
    const body = await readBody(adminPlanReleaseRoutes.publish.body, request);
    return reply(adminPlanReleaseRoutes.publish, publish(body, actor));
  }),
  staffRoute(adminPlanReleaseRoutes.restore, async ({ request, params, actor }) => {
    const { id } = adminPlanReleaseRoutes.restore.params.parse(params);
    const body = await readBody(adminPlanReleaseRoutes.restore.body, request);
    return reply(adminPlanReleaseRoutes.restore, restoreRelease(id, body, actor));
  }),
];
