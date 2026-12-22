import { z } from 'zod';

// Step 31b (R5): the files of a deleted workspace, deleted from the storage after the delete's
// commit. Not an outbox event: an outbox row belongs to a workspace (outbox_events.tenant_id is NOT
// NULL), and this one is gone. So the API puts the job on its own BullMQ queue right after the
// commit (storage-purge-queue.ts), like the website's purge (website/website-purge-job.ts).

export const STORAGE_QUEUE = 'storage';
export const STORAGE_PURGE_JOB = 'storage.purge';

// 10,000 each: a Redis job of a few hundred KB at most. A workspace the console may delete has a
// handful of files; a bigger list is the 3-month job's, which then sends several jobs
export const storagePurgeJobSchema = z.object({
  // The workspace's id: the job's id and the log line
  tenantId: z.uuid(),
  // Keys as stored (attachments, document_files, report_exports)
  files: z.array(z.string().min(1)).max(10_000),
  // Shop pictures by id: the worker names their files with storefront/media.ts
  shopImages: z.array(z.uuid()).max(10_000),
});

export type StoragePurgeJob = z.infer<typeof storagePurgeJobSchema>;
