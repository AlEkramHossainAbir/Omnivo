import { z } from 'zod';

// Step 23c: after a release, the CDN's copy of the website's pricing page is cleared, so the new
// prices show within seconds instead of after the page's 5 minutes at the CDN (decision 3).
//
// Not an outbox event: an outbox row belongs to a workspace (outbox_events.tenant_id is NOT NULL)
// and a release belongs to none. So the API puts the job on its own BullMQ queue right after the
// release's transaction commits (website-purge-queue.ts), like the SMS (sms/sms-job.ts). A job that
// never gets there costs little: the CDN drops its copy by itself 5 minutes later.

export const WEBSITE_QUEUE = 'website';
export const WEBSITE_PURGE_JOB = 'website.purge';

// The release's number: only for the job's id and the log line. The worker always clears the
// same pages, whatever the number, because the CDN's next copy is whatever release is newest then
export const websitePurgeJobSchema = z.object({
  release: z.number().int().min(1),
});

export type WebsitePurgeJob = z.infer<typeof websitePurgeJobSchema>;

// The website's pages that show prices. Only the home page (its #pricing section); the preview
// page is never cached, so it is never cleared. A new page with prices is one more path here
export const WEBSITE_PRICING_PATHS = ['/'] as const;
