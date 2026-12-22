import { z } from 'zod';

import { CONSOLE_REASON_MAX, CONSOLE_REASON_MIN } from './console.js';
import { errorCode } from './errors.js';
import { versionSchema } from './fields.js';
import { defineRoute } from './http.js';
import { pageOf, pageQuerySchema } from './pagination.js';
import { platformAuditPageSchema } from './staff.js';

// Step 31a: the Admin console's People page. Every person with an Omnivo account, for the super
// admins (P1). What it shows of a person is P12's list: never their roles' names, permissions,
// phone, or anything inside a workspace.
//
// Its own file, like storefront-design-choice.ts: only the console and the API read it, and
// console.ts is long already. It imports from console.ts; console.ts must never import it back.

// The list's filter. No value = everyone
export const CONSOLE_PERSON_FILTERS = ['unconfirmed', 'disabled'] as const;
export type ConsolePersonFilter = (typeof CONSOLE_PERSON_FILTERS)[number];

// An email or a name, or a part of one. 64 like the payments' search: longer is never a real part
// of an address, and the database's ILIKE gets nothing long to chew on
export const CONSOLE_PERSON_SEARCH_MAX = 64;

export const consolePersonQuerySchema = pageQuerySchema.extend({
  search: z.string().trim().max(CONSOLE_PERSON_SEARCH_MAX).optional(),
  filter: z.enum(CONSOLE_PERSON_FILTERS).optional(),
});
export type ConsolePersonQuery = z.output<typeof consolePersonQuerySchema>;

export const consolePersonRowSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  email: z.string(),
  // users.email_verified, named as the screens say it ("Confirm your email")
  emailConfirmed: z.boolean(),
  disabledAt: z.iso.datetime().nullable(),
  // On the Omnivo team: the page shows a pill and offers no action (P7)
  isStaff: z.boolean(),
  // Workspaces not deleted that the person is a member of now
  workspaceCount: z.number().int().min(0),
  // NULL = not signed in since step 31a was deployed (P11)
  lastSignedInAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type ConsolePersonRow = z.output<typeof consolePersonRowSchema>;

export const consolePersonPageSchema = pageOf(consolePersonRowSchema);
export type ConsolePersonPage = z.output<typeof consolePersonPageSchema>;

export const consolePersonWorkspaceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  subdomain: z.string(),
  owner: z.boolean(),
  // The person is the workspace's one owner: turning them off leaves it with no owner who can
  // sign in (P13)
  onlyOwner: z.boolean(),
  joinedAt: z.iso.datetime(),
  // Devices not revoked, and when one of them last finished a pull
  activeDevices: z.number().int().min(0),
  lastSyncAt: z.iso.datetime().nullable(),
});
export type ConsolePersonWorkspace = z.output<typeof consolePersonWorkspaceSchema>;

export const consolePersonSchema = consolePersonRowSchema.extend({
  // users.version: every action sends it back, so two super admins never undo each other (P15)
  version: versionSchema,
  disabledBy: z.object({ id: z.uuid(), fullName: z.string() }).nullable(),
  // Sessions that have not ended. A tab, a phone, a POS: each sign-in is one
  openSignIns: z.number().int().min(0),
  // The confirmation link of the person who signed up. NULL for someone who joined by an
  // invitation: the invitation proved the address, and there is no link to send
  emailLink: z
    .object({
      workspaceId: z.uuid(),
      // NULL while the worker has not sent it yet
      sentAt: z.iso.datetime().nullable(),
      expiresAt: z.iso.datetime(),
      confirmedAt: z.iso.datetime().nullable(),
    })
    .nullable(),
  workspaces: z.array(consolePersonWorkspaceSchema),
});
export type ConsolePerson = z.output<typeof consolePersonSchema>;

// Mark confirmed, turn off, turn on (P8). The reason goes into the platform's audit log. trim()
// before min(): ten spaces are not a reason
export const consolePersonActionInputSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(CONSOLE_REASON_MIN, errorCode('console_reason_short'))
    .max(CONSOLE_REASON_MAX),
  version: versionSchema,
});
export type ConsolePersonActionInput = z.output<typeof consolePersonActionInputSchema>;
export type ConsolePersonActionFormValues = z.input<typeof consolePersonActionInputSchema>;

// Send the link again: no reason (P8), only the version the page read. It changes no column, but
// a page that is out of date (confirmed in another tab a moment ago) gets version_conflict, which
// the page knows how to show, instead of a surprise
export const consolePersonVersionInputSchema = z.object({ version: versionSchema });
export type ConsolePersonVersionInput = z.output<typeof consolePersonVersionInputSchema>;

// Step 31b: what stops a delete (R3), in the order the dialog lists them and the database
// (platform_person_delete_blockers, migration 0123) gives them
export const CONSOLE_PERSON_DELETE_BLOCKERS = [
  'staff',
  'email_confirmed',
  'other_workspaces',
  'workspace_has_members',
  'workspace_has_records',
  'shop_launched',
  'own_domain',
] as const;
export type ConsolePersonDeleteBlocker = (typeof CONSOLE_PERSON_DELETE_BLOCKERS)[number];

// The dialog's first answer: who goes, which workspace goes with them, what stops it, and how much
// goes. It carries the person's version, so the dialog works from the workspace page too, where the
// person was never read. The enum is strict: the console and the API ship in the same deploy
export const consolePersonDeletionSchema = z.object({
  person: z.object({
    id: z.uuid(),
    fullName: z.string(),
    email: z.string(),
    version: versionSchema,
  }),
  // NULL: the person has no workspace of their own (R4)
  workspace: z.object({ id: z.uuid(), name: z.string(), subdomain: z.string() }).nullable(),
  blockers: z.array(z.enum(CONSOLE_PERSON_DELETE_BLOCKERS)),
  // The tables that have rows, most rows first. Only the team sees them
  tables: z.array(z.object({ name: z.string(), rows: z.number().int().min(1) })),
  files: z.number().int().min(0),
});
export type ConsolePersonDeletion = z.output<typeof consolePersonDeletionSchema>;

// The reason and the version like every action (P8, P15), and the email typed again (R7). The API
// compares it with the person's own, case ignored. 320: the longest legal address
export const consolePersonDeleteInputSchema = consolePersonActionInputSchema.extend({
  email: z.string().trim().min(1, errorCode('console_delete_email_mismatch')).max(320),
});
export type ConsolePersonDeleteInput = z.output<typeof consolePersonDeleteInputSchema>;
export type ConsolePersonDeleteFormValues = z.input<typeof consolePersonDeleteInputSchema>;

// z.uuid(): /admin/people/abc is a 400 before the service runs, never a Postgres cast error
const personParamsSchema = z.object({ userId: z.uuid() });

// The routes. Every action answers the person again, read after the commit, like 24d's extend
// routes, so the page shows the new state with no second request
export const consolePeopleRoutes = {
  list: defineRoute({
    method: 'GET',
    path: '/admin/people',
    summary: 'Every person with an Omnivo account, newest first',
    auth: 'staff',
    staffPermission: 'platform.accounts.read',
    status: 200,
    query: consolePersonQuerySchema,
    response: consolePersonPageSchema,
  }),
  get: defineRoute({
    method: 'GET',
    path: '/admin/people/:userId',
    summary: 'One person: their email, their sign-ins and their workspaces',
    auth: 'staff',
    staffPermission: 'platform.accounts.read',
    status: 200,
    params: personParamsSchema,
    response: consolePersonSchema,
  }),
  history: defineRoute({
    method: 'GET',
    path: '/admin/people/:userId/history',
    summary: 'What the Omnivo team did to one person, newest first',
    auth: 'staff',
    staffPermission: 'platform.accounts.read',
    status: 200,
    params: personParamsSchema,
    query: pageQuerySchema,
    response: platformAuditPageSchema,
  }),
  sendLink: defineRoute({
    method: 'POST',
    path: '/admin/people/:userId/send-link',
    summary: 'Send the email confirmation link again',
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 200,
    params: personParamsSchema,
    body: consolePersonVersionInputSchema,
    response: consolePersonSchema,
  }),
  confirmEmail: defineRoute({
    method: 'POST',
    path: '/admin/people/:userId/confirm-email',
    summary: "Mark the person's email as confirmed, with a reason",
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 200,
    params: personParamsSchema,
    body: consolePersonActionInputSchema,
    response: consolePersonSchema,
  }),
  disable: defineRoute({
    method: 'POST',
    path: '/admin/people/:userId/disable',
    summary: 'Turn an account off: no sign-in, and every sign-in ends',
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 200,
    params: personParamsSchema,
    body: consolePersonActionInputSchema,
    response: consolePersonSchema,
  }),
  enable: defineRoute({
    method: 'POST',
    path: '/admin/people/:userId/enable',
    summary: 'Turn an account on again',
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 200,
    params: personParamsSchema,
    body: consolePersonActionInputSchema,
    response: consolePersonSchema,
  }),
  // Step 31b. .manage, not .read: only someone who may delete needs to know what a delete takes
  deletion: defineRoute({
    method: 'GET',
    path: '/admin/people/:userId/deletion',
    summary: 'What deleting a person would take with them, and what stops it',
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 200,
    params: personParamsSchema,
    response: consolePersonDeletionSchema,
  }),
  // POST, not DELETE: the request has a body (reason, email, version), which some proxies and
  // clients drop on a DELETE. 204: after the delete there is no person to answer with
  remove: defineRoute({
    method: 'POST',
    path: '/admin/people/:userId/delete',
    summary: 'Delete a person who never confirmed their email, and the workspace they made',
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 204,
    params: personParamsSchema,
    body: consolePersonDeleteInputSchema,
    response: z.void(),
  }),
};
