import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';

import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import { WEBSITE_PURGE_JOB, WEBSITE_QUEUE, websitePurgeJobSchema } from './website-purge-job.js';

// How long one hand-over to Redis may take, as in sms-queue.ts: BullMQ waits for its connection
// before it adds a job, and the person who pressed Publish is waiting too
const ADD_TIMEOUT_MS = 3_000;

const DAY_S = 24 * 60 * 60;

// Step 23c: the API's side of the website queue. Publish and "Put back" call it after their
// transaction has committed: a purge before the commit would let the CDN fetch the page again
// while it still shows the old release, and keep that for 5 more minutes.
@Injectable()
export class WebsitePurgeQueue implements OnApplicationShutdown {
  private readonly logger = new Logger(WebsitePurgeQueue.name);
  private queue: Queue | null = null;

  constructor(@Inject(CONFIG) private readonly config: Pick<Config, 'redisUrl'>) {}

  // Made on the first release, not when the API starts: most API processes never publish, and a
  // queue made at start would hold a Redis connection open (and try it in tests with no Redis)
  private get website(): Queue {
    if (this.queue === null) {
      this.queue = new Queue(WEBSITE_QUEUE, {
        connection: { url: this.config.redisUrl, enableOfflineQueue: false },
      });
      // As in worker/queues.ts: without a listener, every failed reconnect is an unhandled error
      this.queue.on('error', (error) => {
        this.logger.warn(`queue ${WEBSITE_QUEUE}: ${error.message}`);
      });
    }
    return this.queue;
  }

  // Never throws. The release is in the database by now and the website shows it within 5
  // minutes anyway: failing the console's answer would only make the person publish again, which
  // the API refuses (plan_release_unchanged)
  async released(release: number): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.website.add(WEBSITE_PURGE_JOB, websitePurgeJobSchema.parse({ release }), {
          // One job per release: BullMQ ignores an add whose id it already has
          jobId: `purge-release-${String(release)}`,
          // 5 tries over about 2.5 minutes (10, 20, 40 and 80 seconds apart). After that the CDN's
          // own 5 minutes are nearly over, so a sixth try would clear nothing
          attempts: 5,
          backoff: { type: 'exponential', delay: 10_000 },
          // Kept a day (done) or a week (failed) for "did the purge run?", like the outbox's jobs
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
        `The website's purge for release ${String(release)} was not queued: ${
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
