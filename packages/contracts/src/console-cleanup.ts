import { z } from 'zod';

import { defineRoute } from './http.js';
import { WORKSPACE_CLEANUP_MODES } from './workspace-cleanup.js';

// Step 41 (41.5): the console's Cleanup page. What the unused-workspace cleanup will do, worked out
// at the moment of the request with the job's own reads (apps/api/src/platform/cleanup-candidates.ts).
// Nothing here is the job's memory: a dry run writes nothing, so the page works it out itself, and
// it shows the same list in every mode. Its own file, like console-people.ts: only the console and
// the API read it.

// The first 200 of each list. The job looks at more per run; the page is for reading, not paging
export const CONSOLE_CLEANUP_LIMIT = 200;

// 'due': no warning yet, the next run after 09:00 in its time zone sends it. 'warned': the email
// went, and it is deleted on deletesAt unless someone uses it first
export const CONSOLE_CLEANUP_STATES = ['due', 'warned'] as const;
export type ConsoleCleanupState = (typeof CONSOLE_CLEANUP_STATES)[number];

export const consoleCleanupWorkspaceSchema = z.object({
  tenantId: z.uuid(),
  name: z.string(),
  subdomain: z.string(),
  lastActiveAt: z.iso.datetime(),
  state: z.enum(CONSOLE_CLEANUP_STATES),
  warnedAt: z.iso.datetime().nullable(),
  deletesAt: z.iso.datetime().nullable(),
});
export type ConsoleCleanupWorkspace = z.output<typeof consoleCleanupWorkspaceSchema>;

// U9: an account that never confirmed its email, past the 7 days
export const consoleCleanupSignupSchema = z.object({
  userId: z.uuid(),
  email: z.string(),
  fullName: z.string(),
  createdAt: z.iso.datetime(),
  // The workspace their open link names, or null (31b's R4: only the account goes)
  workspace: z.object({ tenantId: z.uuid(), name: z.string(), subdomain: z.string() }).nullable(),
});
export type ConsoleCleanupSignup = z.output<typeof consoleCleanupSignupSchema>;

export const consoleCleanupSchema = z.object({
  mode: z.enum(WORKSPACE_CLEANUP_MODES),
  workspaces: z.array(consoleCleanupWorkspaceSchema),
  signups: z.array(consoleCleanupSignupSchema),
  // More than the page shows
  more: z.object({ workspaces: z.boolean(), signups: z.boolean() }),
  serverTime: z.iso.datetime(),
});
export type ConsoleCleanup = z.output<typeof consoleCleanupSchema>;

export const consoleCleanupRoutes = {
  // platform.workspaces.read (super admin, Support, Finance): the page only reads, and Support is
  // the team that answers "where did my workspace go". No button: the team never deletes or keeps
  // from here
  read: defineRoute({
    method: 'GET',
    path: '/admin/cleanup',
    summary: 'What the unused-workspace cleanup will warn about and delete next',
    auth: 'staff',
    staffPermission: 'platform.workspaces.read',
    status: 200,
    response: consoleCleanupSchema,
  }),
} as const;
