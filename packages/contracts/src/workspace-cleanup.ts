// Step 41: the rules of the unused-workspace cleanup (decisions U1–U12 in
// docs/step-41-workspace-cleanup.en.md). Zod-free and pure: the worker's job and the console's
// Cleanup page both use them, and the unit test walks the days without a database.

// U10: off and dry_run write nothing at all; only live warns and deletes
export const WORKSPACE_CLEANUP_MODES = ['off', 'dry_run', 'live'] as const;
export type WorkspaceCleanupMode = (typeof WORKSPACE_CLEANUP_MODES)[number];

// Why an open warning was closed. 'used': someone used the workspace after the warning (U5).
// 'blocked': it got a blocker after the warning, like a first invoice or a launched shop (U3)
export const WORKSPACE_NOTICE_CLOSE_REASONS = ['used', 'blocked'] as const;
export type WorkspaceNoticeCloseReason = (typeof WORKSPACE_NOTICE_CLOSE_REASONS)[number];

// U5: 90 days with no use, then one warning, then the delete 7 days later
export const CLEANUP_IDLE_DAYS = 90;
export const CLEANUP_WARNING_DAYS = 7;
// U9: an account that never confirmed its email goes 7 days after it was made
export const CLEANUP_UNCONFIRMED_DAYS = 7;
// U6: the warning goes on the first run after 09:00 in the workspace's time zone (24d's rule)
export const CLEANUP_HOUR = 9;
// U12: a run deletes at most this many workspaces, and at most this many unconfirmed accounts
export const CLEANUP_MAX_DELETES = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CleanupFacts {
  lastActiveAt: Date;
  // platform_workspace_delete_blockers() named anything (U3)
  blocked: boolean;
  // The open warning, or null
  notice: { warnedAt: Date; deletesAt: Date } | null;
  // The hour now in the workspace's time zone (hourIn)
  localHour: number;
}

export type CleanupStep =
  | { kind: 'none' }
  | { kind: 'warn'; deletesAt: Date }
  | { kind: 'close'; reason: WorkspaceNoticeCloseReason }
  | { kind: 'delete' };

// A workspace last used before this moment is unused (U5). Strict: one used exactly 90 days ago
// is not unused yet
export function idleBefore(now: Date): Date {
  return new Date(now.getTime() - CLEANUP_IDLE_DAYS * DAY_MS);
}

// An account made before this moment that never confirmed its email goes (U9)
export function unconfirmedBefore(now: Date): Date {
  return new Date(now.getTime() - CLEANUP_UNCONFIRMED_DAYS * DAY_MS);
}

// What the job does for one workspace now. The order is the order of safety: a use after the
// warning wins over everything (it is what the owner was told would work), then a blocker, and
// only then the date. The hour matters only for the warning: the email should come in the
// morning, while the delete comes on the first run after its moment, at any hour
export function cleanupStep(facts: CleanupFacts, now: Date): CleanupStep {
  const { notice } = facts;
  if (notice !== null) {
    if (facts.lastActiveAt > notice.warnedAt) return { kind: 'close', reason: 'used' };
    if (facts.blocked) return { kind: 'close', reason: 'blocked' };
    if (now >= notice.deletesAt) return { kind: 'delete' };
    return { kind: 'none' };
  }
  if (facts.blocked) return { kind: 'none' };
  if (facts.lastActiveAt >= idleBefore(now)) return { kind: 'none' };
  if (facts.localHour < CLEANUP_HOUR) return { kind: 'none' };
  return { kind: 'warn', deletesAt: new Date(now.getTime() + CLEANUP_WARNING_DAYS * DAY_MS) };
}
