import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { type Job, UnrecoverableError, Worker } from 'bullmq';

import type { WorkerConfig } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import { MailService } from '../mail/mail.service.js';
import { shopperCodeEmail } from '../mail/shopper-code-email.js';
import { SHOPPER_MAIL_QUEUE, shopperCodeJobSchema } from '../shopper-mail/shopper-mail-job.js';

// Step 35a: the worker's side of the shopper-mail queue. Its own BullMQ worker, like the SMS's
// (sms-runner.ts): a shopper watching their inbox must not wait behind the outbox's emails.
@Injectable()
export class ShopperMailRunner implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(ShopperMailRunner.name);
  private worker: Worker | null = null;

  constructor(
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: MailService,
  ) {}

  onApplicationBootstrap(): void {
    this.worker = new Worker(SHOPPER_MAIL_QUEUE, (job) => this.process(job), {
      connection: { url: this.config.redisUrl },
      concurrency: 5,
    });
    this.worker.on('error', (error) => {
      this.logger.warn(`queue ${SHOPPER_MAIL_QUEUE}: ${error.message}`);
    });
    // The job's id only: its data is an email and a code
    this.worker.on('failed', (job, error) => {
      this.logger.warn(`shopper email ${String(job?.id)} failed: ${error.message}`);
    });
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }

  private async process(job: Job): Promise<void> {
    const message = shopperCodeJobSchema.safeParse(job.data);
    // A job we cannot read will never become readable: no retries
    if (!message.success) {
      throw new UnrecoverableError(`shopper email ${String(job.id)} has broken data`);
    }
    await this.mail.send(shopperCodeEmail(message.data));
  }
}
