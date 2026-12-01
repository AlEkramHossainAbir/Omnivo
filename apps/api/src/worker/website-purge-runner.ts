import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { type Job, UnrecoverableError, Worker } from 'bullmq';

import { PermanentJobError } from '../common/outbox/outbox.js';
import type { WorkerConfig } from '../config.js';
import { CONFIG, WEBSITE_PURGER } from '../infra/tokens.js';
import type { CloudflarePurger } from '../website/cloudflare-purge.js';
import { WEBSITE_QUEUE, websitePurgeJobSchema } from '../website/website-purge-job.js';

// Step 23c: the worker's side of the website queue (website/website-purge-queue.ts). Its own
// BullMQ worker, like the SMS's (sms-runner.ts): the job is not an outbox event, and it lives in
// worker/ because only worker/ may run a BullMQ Worker (.dependency-cruiser.cjs).
@Injectable()
export class WebsitePurgeRunner implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(WebsitePurgeRunner.name);
  private worker: Worker | null = null;

  constructor(
    @Inject(CONFIG) private readonly config: WorkerConfig,
    @Inject(WEBSITE_PURGER) private readonly purger: CloudflarePurger | null,
  ) {}

  onApplicationBootstrap(): void {
    this.worker = new Worker(WEBSITE_QUEUE, (job) => this.process(job), {
      connection: { url: this.config.redisUrl },
      // One at a time: two releases a second apart clear the same page, and Cloudflare counts
      // purges per minute
      concurrency: 1,
    });
    this.worker.on('error', (error) => {
      this.logger.warn(`queue ${WEBSITE_QUEUE}: ${error.message}`);
    });
    this.worker.on('failed', (job, error) => {
      this.logger.warn(`website purge ${String(job?.id)} failed: ${error.message}`);
    });
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }

  private async process(job: Job): Promise<void> {
    const data = websitePurgeJobSchema.safeParse(job.data);
    // A job we cannot read will never become readable: no retries
    if (!data.success) throw new UnrecoverableError(`Job ${String(job.id)} has broken data`);
    const release = String(data.data.release);
    // No Cloudflare set up (development, CI): the page has no CDN copy to clear. Done, not failed
    if (this.purger === null) {
      this.logger.log(`release ${release}: no CDN purge set up, nothing to clear`);
      return;
    }
    try {
      await this.purger.purge();
    } catch (error) {
      // A wrong token or zone: the same answer on every try, so no more tries
      if (error instanceof PermanentJobError) throw new UnrecoverableError(error.message);
      throw error;
    }
    this.logger.log(`release ${release}: the website's pricing page cleared from the CDN`);
  }
}
