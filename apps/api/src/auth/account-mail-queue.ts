import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';

import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import {
  ACCOUNT_MAIL_QUEUE,
  type AccountMailKind,
  accountMailJobSchema,
} from './account-mail-job.js';

// How long one hand-over to Redis may take, as in sms-queue.ts: BullMQ waits for its connection
// before it adds a job, and the person on the "Forgot password?" page is waiting too
const ADD_TIMEOUT_MS = 3_000;

const DAY_S = 24 * 60 * 60;

// Step 30: the API's side of the account-mail queue. AuthService calls it after its transaction has
// committed: a job added before the commit could reach the worker before the row it reads exists.
@Injectable()
export class AccountMailQueue implements OnApplicationShutdown {
  private readonly logger = new Logger(AccountMailQueue.name);
  private queue: Queue | null = null;

  constructor(@Inject(CONFIG) private readonly config: Pick<Config, 'redisUrl'>) {}

  // Made on the first email, not when the API starts, like the website's queue: a queue made at
  // start would hold a Redis connection open (and try it in tests that have no Redis)
  private get mail(): Queue {
    if (this.queue === null) {
      this.queue = new Queue(ACCOUNT_MAIL_QUEUE, {
        connection: { url: this.config.redisUrl, enableOfflineQueue: false },
      });
      // As in worker/queues.ts: without a listener, every failed reconnect is an unhandled error
      this.queue.on('error', (error) => {
        this.logger.warn(`queue ${ACCOUNT_MAIL_QUEUE}: ${error.message}`);
      });
    }
    return this.queue;
  }

  // Never throws. The answer is 204 whatever happens (the page must not tell who has an account),
  // and the reset itself is saved by now. A lost link costs one more click on "Send the link
  // again"; a lost "password changed" email costs nothing the person can act on. Both are logged.
  async add(kind: AccountMailKind, userId: string): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        // No job id: two requests a minute apart are two jobs, and the row's sent_at stops the
        // second one from sending a second email for the same link (password-reset-mail.ts)
        this.mail.add(kind, accountMailJobSchema.parse({ userId }), {
          // 5 tries over about 2.5 minutes (10, 20, 40 and 80 seconds apart): a mail server that
          // is down longer than that is noticed in the logs, and the person asks again
          attempts: 5,
          backoff: { type: 'exponential', delay: 10_000 },
          removeOnComplete: { age: DAY_S },
          removeOnFail: { age: 7 * DAY_S },
        }),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`no answer from Redis in ${String(ADD_TIMEOUT_MS)} ms`));
          }, ADD_TIMEOUT_MS);
        }),
      ]);
      return true;
    } catch (error) {
      this.logger.error(
        `The ${kind} email for user ${userId} was not queued: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.queue?.close();
  }
}
