import {
  adminPlanReleaseRoutes,
  adminPlanRoutes,
  consoleCouponRoutes,
  consoleCleanupRoutes,
  consoleDesignRoutes,
  consolePaymentRoutes,
  consolePeopleRoutes,
  consoleWorkspaceRoutes,
  platformAuditRoutes,
  type RouteDef,
  staffAuthRoutes,
  staffMeRoutes,
  staffRoleCan,
  staffTeamRoutes,
} from '@omnivo/contracts';
import type { HttpHandler, PathParams } from 'msw';

import { listAudit, listWorkspaceAudit } from './audit-data';
import {
  addNote,
  checkPayment,
  createCoupon,
  extendDays,
  getPayment,
  cleanupOf,
  getWorkspace,
  grantDesign,
  listCoupons,
  listPayments,
  listWorkspaces,
  paymentSummary,
  quoteTransfer,
  recordTransfer,
  revokeDesign,
  setCouponArchived,
  updateCoupon,
} from './console-data';
import { MOCK_SIGNED_IN_KEY, readMockKey } from './fixtures';
import { mock, MockProblem, problem, readBody, readQuery, reply } from './mock';
import {
  confirmEmail,
  deletePerson,
  getPerson,
  listPeople,
  personDeletion,
  personHistory,
  sendLink,
  setDisabled,
} from './people-data';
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

  // -------------------------------------------------------------------------------------------
  // Step 24d.6: the workspaces (console-data.ts)

  staffRoute(consoleWorkspaceRoutes.list, ({ request }) => {
    const query = readQuery(consoleWorkspaceRoutes.list.query, request);
    return reply(consoleWorkspaceRoutes.list, listWorkspaces(query));
  }),
  staffRoute(consoleWorkspaceRoutes.get, ({ params }) => {
    const { tenantId } = consoleWorkspaceRoutes.get.params.parse(params);
    return reply(consoleWorkspaceRoutes.get, getWorkspace(tenantId));
  }),
  staffRoute(consoleWorkspaceRoutes.history, ({ request, params }) => {
    const { tenantId } = consoleWorkspaceRoutes.history.params.parse(params);
    const { limit, cursor } = readQuery(consoleWorkspaceRoutes.history.query, request);
    // The API answers 404 for a workspace that does not exist, before its history
    getWorkspace(tenantId);
    return reply(consoleWorkspaceRoutes.history, listWorkspaceAudit(tenantId, limit, cursor));
  }),
  staffRoute(consoleWorkspaceRoutes.extendTrial, async ({ request, params, actor }) => {
    const { tenantId } = consoleWorkspaceRoutes.extendTrial.params.parse(params);
    const body = await readBody(consoleWorkspaceRoutes.extendTrial.body, request);
    return reply(consoleWorkspaceRoutes.extendTrial, extendDays(tenantId, 'trial', body, actor));
  }),
  staffRoute(consoleWorkspaceRoutes.extendGrace, async ({ request, params, actor }) => {
    const { tenantId } = consoleWorkspaceRoutes.extendGrace.params.parse(params);
    const body = await readBody(consoleWorkspaceRoutes.extendGrace.body, request);
    return reply(consoleWorkspaceRoutes.extendGrace, extendDays(tenantId, 'grace', body, actor));
  }),
  // Step 29e (F1): platform.designs.manage, checked by staffRoute from the contract
  staffRoute(consoleDesignRoutes.grantDesign, async ({ request, params, actor }) => {
    const { tenantId } = consoleDesignRoutes.grantDesign.params.parse(params);
    const body = await readBody(consoleDesignRoutes.grantDesign.body, request);
    return reply(consoleDesignRoutes.grantDesign, grantDesign(tenantId, body, actor));
  }),
  staffRoute(consoleDesignRoutes.revokeDesign, async ({ request, params, actor }) => {
    const { tenantId } = consoleDesignRoutes.revokeDesign.params.parse(params);
    const body = await readBody(consoleDesignRoutes.revokeDesign.body, request);
    return reply(consoleDesignRoutes.revokeDesign, revokeDesign(tenantId, body, actor));
  }),
  // -------------------------------------------------------------------------------------------
  // Step 31a: People, super admins only (platform.accounts.read and .manage, from the contract)

  // Step 41 (41.5)
  staffRoute(consoleCleanupRoutes.read, () => reply(consoleCleanupRoutes.read, cleanupOf())),
  staffRoute(consolePeopleRoutes.list, ({ request }) => {
    const query = readQuery(consolePeopleRoutes.list.query, request);
    return reply(consolePeopleRoutes.list, listPeople(query));
  }),
  staffRoute(consolePeopleRoutes.get, ({ params }) => {
    const { userId } = consolePeopleRoutes.get.params.parse(params);
    return reply(consolePeopleRoutes.get, getPerson(userId));
  }),
  staffRoute(consolePeopleRoutes.history, ({ request, params }) => {
    const { userId } = consolePeopleRoutes.history.params.parse(params);
    const { limit, cursor } = readQuery(consolePeopleRoutes.history.query, request);
    return reply(consolePeopleRoutes.history, personHistory(userId, limit, cursor));
  }),
  staffRoute(consolePeopleRoutes.sendLink, async ({ request, params, actor }) => {
    const { userId } = consolePeopleRoutes.sendLink.params.parse(params);
    const body = await readBody(consolePeopleRoutes.sendLink.body, request);
    return reply(consolePeopleRoutes.sendLink, sendLink(userId, body, actor));
  }),
  staffRoute(consolePeopleRoutes.confirmEmail, async ({ request, params, actor }) => {
    const { userId } = consolePeopleRoutes.confirmEmail.params.parse(params);
    const body = await readBody(consolePeopleRoutes.confirmEmail.body, request);
    return reply(consolePeopleRoutes.confirmEmail, confirmEmail(userId, body, actor));
  }),
  staffRoute(consolePeopleRoutes.disable, async ({ request, params, actor }) => {
    const { userId } = consolePeopleRoutes.disable.params.parse(params);
    const body = await readBody(consolePeopleRoutes.disable.body, request);
    return reply(consolePeopleRoutes.disable, setDisabled(userId, true, body, actor));
  }),
  staffRoute(consolePeopleRoutes.enable, async ({ request, params, actor }) => {
    const { userId } = consolePeopleRoutes.enable.params.parse(params);
    const body = await readBody(consolePeopleRoutes.enable.body, request);
    return reply(consolePeopleRoutes.enable, setDisabled(userId, false, body, actor));
  }),
  staffRoute(consolePeopleRoutes.deletion, ({ params }) => {
    const { userId } = consolePeopleRoutes.deletion.params.parse(params);
    return reply(consolePeopleRoutes.deletion, personDeletion(userId));
  }),
  staffRoute(consolePeopleRoutes.remove, async ({ request, params, actor }) => {
    const { userId } = consolePeopleRoutes.remove.params.parse(params);
    const body = await readBody(consolePeopleRoutes.remove.body, request);
    deletePerson(userId, body, actor);
    return reply(consolePeopleRoutes.remove, undefined);
  }),

  staffRoute(consoleWorkspaceRoutes.bankTransferQuote, async ({ request, params }) => {
    const { tenantId } = consoleWorkspaceRoutes.bankTransferQuote.params.parse(params);
    const body = await readBody(consoleWorkspaceRoutes.bankTransferQuote.body, request);
    return reply(consoleWorkspaceRoutes.bankTransferQuote, quoteTransfer(tenantId, body));
  }),
  staffRoute(consoleWorkspaceRoutes.recordBankTransfer, async ({ request, params, actor }) => {
    const { tenantId } = consoleWorkspaceRoutes.recordBankTransfer.params.parse(params);
    const body = await readBody(consoleWorkspaceRoutes.recordBankTransfer.body, request);
    return reply(consoleWorkspaceRoutes.recordBankTransfer, recordTransfer(tenantId, body, actor));
  }),

  // -------------------------------------------------------------------------------------------
  // Step 24d.6: the payments

  staffRoute(consolePaymentRoutes.list, ({ request }) => {
    const query = readQuery(consolePaymentRoutes.list.query, request);
    return reply(consolePaymentRoutes.list, listPayments(query));
  }),
  staffRoute(consolePaymentRoutes.summary, ({ request }) => {
    const query = readQuery(consolePaymentRoutes.summary.query, request);
    return reply(consolePaymentRoutes.summary, paymentSummary(query));
  }),
  staffRoute(consolePaymentRoutes.get, ({ params }) => {
    const { paymentId } = consolePaymentRoutes.get.params.parse(params);
    return reply(consolePaymentRoutes.get, getPayment(paymentId));
  }),
  staffRoute(consolePaymentRoutes.check, ({ params }) => {
    const { paymentId } = consolePaymentRoutes.check.params.parse(params);
    return reply(consolePaymentRoutes.check, checkPayment(paymentId));
  }),
  staffRoute(consolePaymentRoutes.addNote, async ({ request, params, actor }) => {
    const { paymentId } = consolePaymentRoutes.addNote.params.parse(params);
    const body = await readBody(consolePaymentRoutes.addNote.body, request);
    return reply(consolePaymentRoutes.addNote, addNote(paymentId, body, actor));
  }),

  // -------------------------------------------------------------------------------------------
  // Step 24d.6: the coupons

  staffRoute(consoleCouponRoutes.list, ({ request }) => {
    const query = readQuery(consoleCouponRoutes.list.query, request);
    return reply(consoleCouponRoutes.list, listCoupons(query));
  }),
  staffRoute(consoleCouponRoutes.create, async ({ request, actor }) => {
    const body = await readBody(consoleCouponRoutes.create.body, request);
    return reply(consoleCouponRoutes.create, createCoupon(body, actor));
  }),
  staffRoute(consoleCouponRoutes.update, async ({ request, params, actor }) => {
    const { id } = consoleCouponRoutes.update.params.parse(params);
    const body = await readBody(consoleCouponRoutes.update.body, request);
    return reply(consoleCouponRoutes.update, updateCoupon(id, body, actor));
  }),
  staffRoute(consoleCouponRoutes.archive, async ({ request, params, actor }) => {
    const { id } = consoleCouponRoutes.archive.params.parse(params);
    const { version } = await readBody(consoleCouponRoutes.archive.body, request);
    return reply(consoleCouponRoutes.archive, setCouponArchived(id, version, true, actor));
  }),
  staffRoute(consoleCouponRoutes.restore, async ({ request, params, actor }) => {
    const { id } = consoleCouponRoutes.restore.params.parse(params);
    const { version } = await readBody(consoleCouponRoutes.restore.body, request);
    return reply(consoleCouponRoutes.restore, setCouponArchived(id, version, false, actor));
  }),
];
