import { z } from 'zod';

// Step 30: the emails of a person's account that belong to no workspace: the "Forgot password?"
// link and the "Your password was changed" notice. Not outbox events: an outbox row belongs to a
// workspace (outbox_events.tenant_id is NOT NULL), and a password is the person's, not a
// workspace's. So the API puts the job on its own BullMQ queue right after its transaction commits
// (account-mail-queue.ts), like the website's purge (website/website-purge-job.ts).
//
// The job carries only the person's id, never the link's token: the worker makes the token right
// before it sends the email (password-reset-mail.ts), so the token is never in Redis.

export const ACCOUNT_MAIL_QUEUE = 'account-mail';

// The job's name says which email
export const ACCOUNT_MAIL_KINDS = ['password_reset', 'password_changed'] as const;
export type AccountMailKind = (typeof ACCOUNT_MAIL_KINDS)[number];

export function isAccountMailKind(value: string): value is AccountMailKind {
  return ACCOUNT_MAIL_KINDS.some((kind) => kind === value);
}

export const accountMailJobSchema = z.object({
  userId: z.uuid(),
});

export type AccountMailJob = z.infer<typeof accountMailJobSchema>;
