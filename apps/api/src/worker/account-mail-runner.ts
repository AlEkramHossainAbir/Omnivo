import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { type Job, UnrecoverableError, Worker } from 'bullmq';

import {
  ACCOUNT_MAIL_QUEUE,
  accountMailJobSchema,
  isAccountMailKind,
} from '../auth/account-mail-job.js';
import { PasswordResetMail } from '../auth/password-reset-mail.js';
import type { WorkerConfig } from '../config.js';
import { CONFIG } from '../infra/tokens.js';

// Step 30: the worker's side of the account-mail queue (auth/account-mail-queue.ts). Its own BullMQ
// worker, like the website's purge (website-purge-runner.ts): the jobs are not outbox events, and
// only worker/ may run a BullMQ Worker (.dependency-cruiser.cjs).
@Injectable()
export class AccountMailRunner implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(AccountMailRunner.name);
  private worker: Worker | null = null;

  constructor(
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: PasswordResetMail,
  ) {}

  onApplicationBootstrap(): void {
    this.worker = new Worker(ACCOUNT_MAIL_QUEUE, (job) => this.process(job), {
      connection: { url: this.config.redisUrl },
      // Two at a time: each is one quick read and one email, and a person who asked for a link
      // should not wait behind a burst of "password changed" emails
      concurrency: 2,
    });
    this.worker.on('error', (error) => {
      this.logger.warn(`queue ${ACCOUNT_MAIL_QUEUE}: ${error.message}`);
    });
    this.worker.on('failed', (job, error) => {
      this.logger.warn(`account email ${String(job?.id)} failed: ${error.message}`);
    });
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }

  private async process(job: Job): Promise<void> {
    const data = accountMailJobSchema.safeParse(job.data);
    // A job we cannot read will never become readable: no retries
    if (!data.success || !isAccountMailKind(job.name)) {
      throw new UnrecoverableError(`Job ${String(job.id)} has broken data`);
    }
    const { userId } = data.data;
    switch (job.name) {
      case 'password_reset':
        await this.mail.sendResetLink(userId);
        return;
      case 'password_changed':
        await this.mail.sendPasswordChanged(userId);
        return;
      default: {
        // A kind added to ACCOUNT_MAIL_KINDS without a case here fails the type check
        const unknownKind: never = job.name;
        throw new UnrecoverableError(
          `Job ${String(job.id)} has an unknown kind ${String(unknownKind)}`,
        );
      }
    }
  }
}
