import { emailVerifications, users } from '@omnivo/db';
import { eq, sql } from 'drizzle-orm';

import { emit } from '../common/outbox/outbox.js';
import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 31a: the confirmation link's writes, for the person's own "Send the link again"
// (AuthService) and the console's (ConsolePeopleService), so the two can never drift apart. Both
// need a transaction in the link's workspace (email_verifications and the outbox have RLS), as
// omnivo_app.

// A new link: the old one stops at once (no hash to match), sent_at NULL tells the worker this row
// waits for an email, and the worker makes the token right before sending
// (verification-email.handler.ts), so it never sits in the outbox or in a queue
export async function restartVerificationLink(tx: Transaction, userId: string): Promise<void> {
  await tx
    .update(emailVerifications)
    .set({ tokenHash: null, sentAt: null })
    .where(eq(emailVerifications.userId, userId));
  await emit(tx, 'account.verification_requested', { userId });
}

// Step 31a (P9): the console's "Mark as confirmed", the same as opening the link (verifyEmail)
// minus the sign-in and minus the workspace's own audit row (a staff change never lands there).
// withLink = the person has an unused link row in this transaction's workspace: it is used up, and
// the welcome email goes, as the link would have sent it. Without one (an invited member), only
// users changes: the welcome and the setup jobs belong to the person who made a workspace.
//
// version + 1: the console's page shows this and acts on it, so another open page must get a
// conflict. A sign-in never raises it (AuthService.rememberWorkspace)
export async function confirmEmailByHand(
  tx: Transaction,
  userId: string,
  now: Date,
  withLink: boolean,
): Promise<void> {
  if (withLink) {
    await tx
      .update(emailVerifications)
      .set({ tokenHash: null, verifiedAt: now })
      .where(eq(emailVerifications.userId, userId));
  }
  await tx
    .update(users)
    .set({ emailVerified: true, updatedAt: now, version: sql`${users.version} + 1` })
    .where(eq(users.id, userId));
  if (withLink) await emit(tx, 'workspace.created', { userId });
}
