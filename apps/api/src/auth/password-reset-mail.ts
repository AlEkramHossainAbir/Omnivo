import { Inject, Injectable } from '@nestjs/common';
import { PASSWORD_RESET_TTL_MINUTES, resetPasswordLink } from '@omnivo/contracts';
import { type Db, passwordResets, users } from '@omnivo/db';
import { and, eq } from 'drizzle-orm';

import type { WorkerConfig } from '../config.js';
import { CONFIG, DB } from '../infra/tokens.js';
import { MailService } from '../mail/mail.service.js';
import { passwordChangedEmail } from '../mail/password-changed-email.js';
import { passwordResetEmail } from '../mail/password-reset-email.js';
import { newVerificationToken } from './verification-token.js';

// Step 30: the worker's two account emails (account-mail-job.ts). password_resets and users are
// global tables with no RLS, so the plain pool (omnivo_app) reads them, with no tenant context.
@Injectable()
export class PasswordResetMail {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: MailService,
  ) {}

  // The "Forgot password?" link, in VerificationEmailHandler's three steps. The token is made here,
  // right before sending, so it never sits in Redis, in the API's memory or in a backup. The same
  // kind of token as the confirmation link's: 32 random bytes, only the SHA-256 stored.
  async sendResetLink(userId: string): Promise<void> {
    const { token, hash } = newVerificationToken();

    // Step 1 (own transaction): check there is still something to send, and store the new hash.
    // It commits BEFORE the email goes out: a link in someone's inbox has to work already.
    const context = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          sentAt: passwordResets.sentAt,
          usedAt: passwordResets.usedAt,
          email: users.email,
          fullName: users.fullName,
          language: users.language,
        })
        .from(passwordResets)
        .innerJoin(users, eq(users.id, passwordResets.userId))
        .where(eq(passwordResets.userId, userId))
        // Only the link's row: a new request at the same moment waits for us
        .for('update', { of: passwordResets });
      // Nothing to send: no row (the account was deleted), a link already out (sent_at set: this
      // job ran before and crashed after the send, or a newer request's job sent first; a second
      // email would only kill the first link), or the link was used already. No row: undefined,
      // which is not null, so it ends here too
      if (row?.sentAt !== null || row.usedAt !== null) return null;

      // A fresh hour from now, not from the request: the hour counts from the email it is in
      await tx
        .update(passwordResets)
        .set({
          tokenHash: hash,
          expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000),
        })
        .where(eq(passwordResets.userId, userId));
      return row;
    });
    if (!context) return;

    // Step 2: the email, outside any transaction, so a slow mail server holds no lock. If this
    // throws, the job is retried: step 1 runs again with a new token, and this unsent link simply
    // never works.
    await this.mail.send(
      passwordResetEmail({
        to: context.email,
        fullName: context.fullName,
        link: resetPasswordLink(this.config.appOrigin, token),
        language: context.language ?? 'en',
      }),
    );

    // Step 3: mark it sent, only if the hash is still ours. A newer request while we were sending
    // set it back to NULL, and its row waits for its own email: it must not look sent.
    await this.db
      .update(passwordResets)
      .set({ sentAt: new Date() })
      .where(and(eq(passwordResets.userId, userId), eq(passwordResets.tokenHash, hash)));
  }

  // "Your password was changed" (decision H5). No token and no state: a retry after a crash can
  // send it twice, which is harmless. An account deleted meanwhile gets nothing.
  async sendPasswordChanged(userId: string): Promise<void> {
    const [user] = await this.db
      .select({ email: users.email, fullName: users.fullName, language: users.language })
      .from(users)
      .where(eq(users.id, userId));
    if (!user) return;
    await this.mail.send(
      passwordChangedEmail({
        to: user.email,
        fullName: user.fullName,
        signInLink: `${this.config.appOrigin}/login`,
        language: user.language ?? 'en',
      }),
    );
  }
}
