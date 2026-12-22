import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';

import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import { STORAGE_PURGE_JOB, STORAGE_QUEUE, type StoragePurgeJob } from './storage-purge-job.js';

// How long one hand-over to Redis may take, as in account-mail-queue.ts: the super admin who
// pressed Delete is waiting for the answer
const ADD_TIMEOUT_MS = 3_000;

const DAY_S = 24 * 60 * 60;

// Step 31b (R5): the API's side of the storage queue. ConsolePeopleService calls it after the
// delete has committed. The worker's side is worker/storage-purge-runner.ts.
@Injectable()
export class StoragePurgeQueue implements OnApplicationShutdown {
  private readonly logger = new Logger(StoragePurgeQueue.name);
  private queue: Queue | null = null;

  constructor(@Inject(CONFIG) private readonly config: Pick<Config, 'redisUrl'>) {}

  // Made on the first job, not when the API starts: a queue made at start would hold a Redis
  // connection open (and try it in tests that have no Redis, or delete nothing with files)
  private get storage(): Queue {
    if (this.queue === null) {
      this.queue = new Queue(STORAGE_QUEUE, {
        connection: { url: this.config.redisUrl, enableOfflineQueue: false },
      });
      // As in worker/queues.ts: without a listener, every failed reconnect is an unhandled error
      this.queue.on('error', (error) => {
        this.logger.warn(`queue ${STORAGE_QUEUE}: ${error.message}`);
      });
    }
    return this.queue;
  }

  // Never throws: the rows are deleted by now, and a lost job only leaves files nobody can reach
  // (R5). The log says which workspace, so they can be found by hand
  async add(job: StoragePurgeJob): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.storage.add(STORAGE_PURGE_JOB, job, {
          // One job per workspace: a second add (a retried request) changes nothing
          jobId: `purge-${job.tenantId}`,
          // 8 tries from 30 seconds apart, doubling: about two hours. A storage down longer than
          // that is noticed in the logs
          attempts: 8,
          backoff: { type: 'exponential', delay: 30_000 },
          removeOnComplete: { age: DAY_S },
          removeOnFail: { age: 30 * DAY_S },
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
        `The files of deleted workspace ${job.tenantId} were not queued for deletion: ${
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
