import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';

import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import {
  SHOPPER_CODE_JOB,
  SHOPPER_MAIL_QUEUE,
  type ShopperCodeJob,
  shopperCodeJobSchema,
} from './shopper-mail-job.js';

// How long one hand-over to Redis may take, as in sms/sms-queue.ts: the shopper is waiting
const ADD_TIMEOUT_MS = 3_000;

// Step 35a: the API's side of the shopper-mail queue. Only after the code's row is committed: an
// email for a row that rolled back would carry a code for nothing.
@Injectable()
export class ShopperMailQueue implements OnApplicationShutdown {
  private readonly logger = new Logger(ShopperMailQueue.name);
  private queue: Queue | null = null;

  constructor(@Inject(CONFIG) private readonly config: Pick<Config, 'redisUrl'>) {}

  // Made on the first code, not when the API starts (sms-queue.ts says why)
  private get mail(): Queue {
    if (this.queue === null) {
      this.queue = new Queue(SHOPPER_MAIL_QUEUE, {
        connection: { url: this.config.redisUrl, enableOfflineQueue: false },
      });
      // Without a listener, every failed reconnect is an unhandled error
      this.queue.on('error', (error) => {
        this.logger.warn(`queue ${SHOPPER_MAIL_QUEUE}: ${error.message}`);
      });
    }
    return this.queue;
  }

  // Never throws: the page says "we sent a code" either way, and "Send a new code" is the way on.
  // The log never names the email or the code
  async sendCode(message: ShopperCodeJob): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.mail.add(SHOPPER_CODE_JOB, shopperCodeJobSchema.parse(message), {
          // 3 tries in about 6 seconds: a code that comes after its ten minutes helps nobody
          attempts: 3,
          backoff: { type: 'exponential', delay: 2_000 },
          removeOnComplete: true,
          removeOnFail: true,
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
        `A sign-in code was not queued: ${error instanceof Error ? error.message : String(error)}`,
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
