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
import { STORAGE_QUEUE, storagePurgeJobSchema } from '../storage/storage-purge-job.js';
import { StorageService } from '../storage/storage.service.js';
import { shopIconKey, shopImageKey, STOREFRONT_IMAGE_SIZE_NAMES } from '../storefront/media.js';

// Step 31b (R5): the worker's side of the storage queue (storage/storage-purge-queue.ts): the files
// of a workspace the console deleted, after the delete's commit. Its own BullMQ worker, like the
// website's purge: only worker/ may run a BullMQ Worker (.dependency-cruiser.cjs).
@Injectable()
export class StoragePurgeRunner implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(StoragePurgeRunner.name);
  private worker: Worker | null = null;

  constructor(
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly storage: StorageService,
  ) {}

  onApplicationBootstrap(): void {
    this.worker = new Worker(STORAGE_QUEUE, (job) => this.process(job), {
      connection: { url: this.config.redisUrl },
      // One at a time: a rare job that is never urgent, and a slow storage gets no burst
      concurrency: 1,
    });
    this.worker.on('error', (error) => {
      this.logger.warn(`queue ${STORAGE_QUEUE}: ${error.message}`);
    });
    this.worker.on('failed', (job, error) => {
      this.logger.warn(`storage purge ${String(job?.id)} failed: ${error.message}`);
    });
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }

  private async process(job: Job): Promise<void> {
    const data = storagePurgeJobSchema.safeParse(job.data);
    // A job we can't read never becomes readable: no retries
    if (!data.success) throw new UnrecoverableError(`Job ${String(job.id)} has broken data`);
    const { tenantId, files, shopImages } = data.data;
    // A shop picture is several files (26g): the names come from the same functions the image job
    // writes with, so a size added there is deleted here with no change
    const keys = [
      ...files,
      ...shopImages.flatMap((id) => [
        ...STOREFRONT_IMAGE_SIZE_NAMES.map((size) => shopImageKey(id, size)),
        shopIconKey(id),
      ]),
    ];
    // DeleteObject answers 204 for a key that is not there, so a retry after a half-done run
    // deletes the rest and passes
    for (const key of keys) await this.storage.delete(key);
    this.logger.log(`deleted workspace ${tenantId}: ${String(keys.length)} files deleted`);
  }
}
