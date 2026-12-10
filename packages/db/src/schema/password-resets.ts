import { pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { users } from './users.js';

// The "Forgot password?" link (step 30). One row per person, made by the first request and reused
// by every later one: a new request writes over the row, which kills the old link at once (only one
// link per person ever works). A global table like users and sessions: a person's password is not
// a workspace's, so there is no tenant_id and no RLS. omnivo_app gets its rights from the init
// script's default privileges (01-roles.sql); the worker's email job connects as omnivo_app too.
//
// The link's token is never stored, only its SHA-256, like email_verifications and invitations: a
// leaked database dump cannot reset anyone's password.
export const passwordResets = pgTable(
  'password_resets',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    // NULL until the worker makes the link, right before the email goes out, so the token never
    // sits in Redis or in a backup. A new request sets it back to NULL first (the old link dies),
    // and a used link sets it to NULL again (it works once).
    tokenHash: text('token_hash'),
    // 60 minutes from the email (PASSWORD_RESET_TTL_MINUTES), written again by the worker
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    // Set by the worker once the mail server has taken the email. NULL = an email still to send
    sentAt: timestamp('sent_at', { withTimezone: true }),
    // When the link set a new password. Kept for support ("did they reset it?"); a new request
    // sets it back to NULL
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // The link's lookup: by the token's hash, before anyone is known. Unique, and many NULLs are allowed
  (table) => [uniqueIndex('password_resets_token_hash_idx').on(table.tokenHash)],
);
