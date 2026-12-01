# Step 23c: The platform's plans, part 3 — the website's pricing and the Admin console on the servers

> The implementation guide for "Phase 8 → Step 23", the third part, of [build-plan.bn.md](build-plan.bn.md).
> Step 23 has three parts:
>
> - **23a ([step-23a-plans.en.md](step-23a-plans.en.md)):** the plans, their prices and releases, in the database
>   and the API.
> - **23b ([step-23b-admin-console.en.md](step-23b-admin-console.en.md)):** the Admin console (`apps/admin`) and the
>   team's sign-in.
> - **23c (this guide):** the website's pricing section from the API, rendered on the website's own server, kept at
>   the CDN for 5 minutes and cleared on Publish; the preview page; the Admin console on both stacks, behind
>   Cloudflare Access.

> Every file in this guide was placed in a separate copy of the repo (on top of commit `7f3f338`, "qr code and 23b
> done", which is 23b) and checked on 2026-12-01: `pnpm dedupe --check`, `pnpm build`, `pnpm format`, the three ESLint
> runs, `pnpm typecheck`, `pnpm test` (1,866, of them 739 in `packages/contracts`, 307 in `apps/api`, 281 in
> `apps/app`, 274 in `apps/shop`, 119 in `packages/sync`, 44 in `packages/auth`, 30 in `apps/admin`, 29 in
> `apps/website`, 22 in `packages/ui` and 21 in `packages/i18n`), `pnpm test:integration` on Testcontainers (1,000 in
> 58 files), `pnpm test:tenant-leak` (209 in 29 files), `pnpm boundaries`, `pnpm test:openapi`, `pnpm
> test:bundle-size` (first load 256.4 KB gz of 260), the app's Playwright suite on a computer and on a phone (508
> passed and 3 skipped on purpose on the first run; the 5 that failed on a busy machine are not 23c's and passed when
> run again, part 7), the PWA tests (4), the shop's Playwright suite (50 passed, 2 skipped), the Admin console's (44)
> and the website's new one (30 passed, 2 skipped). The infra files were checked with `caddy validate`, `shellcheck`,
> `actionlint` and `docker compose config`, and the two new images were built and run together with a fake API (part
> 5). Not run: a real deploy, Cloudflare Access, the website's two Cloudflare rules and a real purge. The runbook
> (part 6) ends each of those steps with a check to run on the server.

## Goal

💸 **Publish, and the website shows the new prices.** After 23b the team can change the plans and press Publish, but
nobody outside sees it: the website still draws the made-up prices in `apps/website/src/data/plans.ts`, and the
console runs only on a developer's computer. 23c joins the two ends. The website asks the API for the newest
release and draws its pricing section from it. Cloudflare keeps the page for 5 minutes, so a busy day costs the
server almost nothing, and Publish clears that copy, so a new price shows within seconds. The console's preview
link opens a page that draws the draft before it goes out. And the console itself goes onto both stacks, at
`admin.omnivosoft.com` and `demo-admin.omnivosoft.com`, where Cloudflare Access lets only the team reach it.

## Decisions

These were agreed before the code was written (2026-11-30):

1. The whole website becomes a server (`output: 'server'` with the Node adapter, like the shop), in its own
   container and its own image. One image per commit serves both stacks: the app's address comes from the stack's
   `APP_HOST` when the page is drawn, not from a build argument.
2. The home page is cached at the CDN for 5 minutes (`s-maxage=300`). The website keeps the last answer it got from
   the API, but only to use when the API fails. With nothing kept, the pricing section is hidden and the CDN may
   keep that page for 30 seconds only.
3. After a release, the API puts a purge job on a queue (no outbox: a release belongs to no workspace) and the
   worker asks Cloudflare to clear the page. The Cloudflare token lives only on the worker. Without it
   (development, CI) nothing is cleared.
4. The purge clears the page by its address. A Cache Rule on the website's host leaves the query string out of the
   cache key, so `/?utm=…` is the same copy and is cleared with it.
5. The preview is a page of its own, without the 3D book. Its script reads the token from the address's `#` part
   and posts it to the website's own server, which asks the API and sends back the pricing section.
6. Plans are cards; modules and add-ons are a list under the cards.
7. The "2 months free" pill on the Yearly switch shows only when every plan saves the same whole number of months.
   Otherwise each card says what it saves.
8. The console's files go into the `web` (Caddy) image, beside the app's, not into an image of their own.
9. The console's host also passes `/staff-auth/*` and `/admin/*` to the API, so the console calls the API on its
   own address. The API's host answers 404 to those paths, so every staff route is reached only through
   Cloudflare Access.
10. The Access application is made before the tunnel's hostname, and `deploy.sh` stops if the console answers
    `200` (that would mean Access is missing).
11. The website stays `noindex` until production's `.env` says `SITE_INDEXABLE=true`.
12. A preview before Publish is not required, and there is no second person's approval, yet.

My own decisions while writing the code are numbered from 89 (23a and 23b used 15 to 88) and named where they apply.

<!-- PART 23c.1 -->

## Part 1: Clear the page after a release

The website's home page will be kept at Cloudflare for 5 minutes (part 2). Without this part, a new price would show
up to 5 minutes after Publish. This part makes the API ask the worker to clear the page as soon as a release is
saved, and the worker ask Cloudflare. It comes first because it is all API code, and the website in part 2 can then
rely on it.

**Why a queue job and not the outbox (decision 89).** Every other "after the change, do this" in the API is an outbox row,
written in the same transaction as the change. An outbox row belongs to a workspace (`outbox_events.tenant_id` is
`NOT NULL`, and the relay runs each job inside that workspace). A release belongs to no workspace. So the API puts
the job on its own BullMQ queue right after the release's transaction commits, as the shop's SMS already do
(`sms/sms-queue.ts`). The outbox exists so that a job is never lost. Here a lost job costs little: the CDN drops its
copy by itself 5 minutes later. That is why the simpler way is good enough (decision 3).

### The job

```ts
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
```

The job carries only the release's number. The worker does not read it to choose what to clear: it always clears
the same page, because the CDN's next copy will show whatever release is newest at that moment. The number is there
for the job's id and the log line.

`WEBSITE_PRICING_PATHS` lists the pages that show prices. Today that is only the home page, where the pricing
section is. The preview page (part 3) is never cached, so it is never cleared. If a `/pricing` page is added one
day, it is one more path here, and the worker clears it too.

### The API's side

```ts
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
```

This is a copy of `SmsQueue`'s shape, for the same reasons:

- **The queue is made on the first release**, not when the API starts. Almost no API request publishes, and a queue
  made at start would keep a Redis connection open in every API process (and try to open one in tests with no
  Redis).
- **`enableOfflineQueue: false` and the 3-second race.** With Redis away, BullMQ waits for its connection before it
  adds a job. The person who pressed Publish is waiting too. After 3 seconds the method gives up.
- **It never throws.** By the time it runs, the release is saved. If the method threw, the console would show an
  error for a release that worked, and a second press of Publish would be refused (`plan_release_unchanged`). It
  logs the failure and answers `false`.

The job's options:

- **`jobId: purge-release-<n>`.** BullMQ ignores an `add` whose id it already has, so the same release can never
  make two purges. BullMQ does not allow `:` in a custom id, so the parts are joined with `-`.
- **5 tries, 10 seconds apart and doubling** (10, 20, 40, 80 seconds: about 2.5 minutes in all). A Cloudflare hiccup
  usually lasts seconds. After 2.5 minutes the CDN's own 5 minutes are more than half over, so more tries would
  clear almost nothing (decision 90).
- **Kept a day when done and a week when failed**, like the outbox's jobs, so "did the purge run?" has an answer.

```diff
@@ -23,6 +23,7 @@ import type { Transaction } from '../common/tenant/with-tenant.js';
 import { platformAudit } from '../platform/platform-audit.js';
 import { PlatformDb } from '../platform/platform-db.js';
 import { currentStaffId } from '../platform/staff-context.js';
+import { WebsitePurgeQueue } from '../website/website-purge-queue.js';
 import { planChanges } from './plan-changes.js';
 import { lockDraft } from './plan-draft-lock.js';
 import { readDraftSnapshot, readRelease, readReleaseSummaries } from './plan-read.js';
@@ -62,7 +63,10 @@ function mapped(error: unknown): unknown {
 // contracts). Publish and restore make a release; nothing here changes a product's fields.
 @Injectable()
 export class PlanReleasesService {
-  constructor(private readonly platformDb: PlatformDb) {}
+  constructor(
+    private readonly platformDb: PlatformDb,
+    private readonly website: WebsitePurgeQueue,
+  ) {}
 
   // The draft as Publish would copy it, the release on the website now, and what would change
   draft(): Promise<PlanDraft> {
@@ -136,9 +140,10 @@ export class PlanReleasesService {
     );
   }
 
-  // The draft, whole, as the next release (decision 3)
-  publish(input: PublishPlansInput): Promise<PlanReleaseSummary> {
-    return this.platformDb.staff(async (tx) => {
+  // The draft, whole, as the next release (decision 3). Step 23c: once it has committed, the
+  // website's page is cleared from the CDN, so the new prices show within seconds
+  async publish(input: PublishPlansInput): Promise<PlanReleaseSummary> {
+    const published = await this.platformDb.staff(async (tx) => {
       await lockDraft(tx);
       const live = await readRelease(tx);
       checkBasedOn(live?.summary.number ?? null, input.basedOn);
@@ -174,12 +179,14 @@ export class PlanReleasesService {
       });
       return release;
     });
+    await this.website.released(published.number);
+    return published;
   }
 
   // An earlier release's snapshot again, as the next release. The draft does not change: the
   // console then shows the draft's own changes against the release put back
-  restore(id: string, input: RestorePlanReleaseInput): Promise<PlanReleaseSummary> {
-    return this.platformDb.staff(async (tx) => {
+  async restore(id: string, input: RestorePlanReleaseInput): Promise<PlanReleaseSummary> {
+    const restored = await this.platformDb.staff(async (tx) => {
       await lockDraft(tx);
       const target = await readRelease(tx, id);
       if (!target) throw notFound('Plan release');
@@ -210,6 +217,9 @@ export class PlanReleasesService {
       });
       return release;
     });
+    // As after a publish: the website shows the release put back within seconds
+    await this.website.released(restored.number);
+    return restored;
   }
 }
 
```

Publish and "Put back" call it **after** `platformDb.staff(...)` has returned, which is after the commit. If the
call were inside the transaction, the worker could clear the page before the commit, Cloudflare would fetch the page
again while the API still answered the old release, and the old prices would stay for 5 more minutes. A refused
publish (`plan_release_conflict`, `plan_release_unchanged`) throws inside the transaction, so it never reaches the
call: no release, no purge.

The two methods become `async` because they now `await` two things in a row. Their return type is the same.

```diff
@@ -1,6 +1,7 @@
 import { Module } from '@nestjs/common';
 
 import { PlatformModule } from '../platform/platform.module.js';
+import { WebsitePurgeQueue } from '../website/website-purge-queue.js';
 import { AdminPlanReleasesController } from './admin-plan-releases.controller.js';
 import { AdminPlansController } from './admin-plans.controller.js';
 import { PlanReleasesService } from './plan-releases.service.js';
@@ -10,10 +11,11 @@ import { PublicPlansService } from './public-plans.service.js';
 
 // Step 23a: what Omnivo sells (decisions 2–7). The console's half (admin-*) and the website's half
 // (public-*) share the readers (plan-read.ts), never a service, like the storefront's two halves:
-// the website's runs as omnivo_public, the console's as omnivo_platform (PlatformDb)
+// the website's runs as omnivo_public, the console's as omnivo_platform (PlatformDb). Step 23c: a
+// release asks the worker to clear the website's page from the CDN (WebsitePurgeQueue)
 @Module({
   imports: [PlatformModule],
   controllers: [AdminPlansController, AdminPlanReleasesController, PublicPlansController],
-  providers: [PlansService, PlanReleasesService, PublicPlansService],
+  providers: [PlansService, PlanReleasesService, PublicPlansService, WebsitePurgeQueue],
 })
 export class PlansModule {}
```

`WebsitePurgeQueue` is a provider of the plans module only. It reads `CONFIG`, which `InfraModule` gives to every
module.

```diff
@@ -70,6 +70,10 @@ module.exports = {
           // goes into the outbox table; SmsQueue adds it only after the order's transaction has
           // committed, so the rollback this rule guards against cannot happen to it
           '^apps/api/src/sms/sms-queue\\.ts$',
+          // Step 23c: the second. A release belongs to no workspace, so it has no outbox row to
+          // write (outbox_events.tenant_id is NOT NULL); WebsitePurgeQueue adds its job only after
+          // the release's transaction has committed
+          '^apps/api/src/website/website-purge-queue\\.ts$',
         ],
       },
       to: { path: 'node_modules/bullmq/' },
```

The `queue-only-in-worker` rule stops API code from importing BullMQ: a job put on a queue from a request is lost
when the request's transaction rolls back. `SmsQueue` was its one exception, and this is the second, for the same
reason: the job is added only after the commit. Without this line, `pnpm boundaries` fails on the new file.

### Cloudflare's purge

```ts
import { z } from 'zod';

import { PermanentJobError } from '../common/outbox/outbox.js';

// Step 23c: clears the CDN's copy of the website's pricing pages. Cloudflare's "purge by URL"
// (POST /zones/<zone>/purge_cache with { files }), which every Cloudflare plan has. The website's
// Cache Rule leaves the query string out of the cache key, so clearing "/" also clears "/?utm=…"
// (docs/vps-deploy.en.md).

const PURGE_API = 'https://api.cloudflare.com/client/v4/zones';

// Cloudflare answers in about a second. 15 seconds is a slow network, not an answer to wait for:
// the job tries again 10 seconds later
const TIMEOUT_MS = 15_000;

// What the worker's config gives (config.ts → websitePurgeConfig): the zone, a token that may only
// purge that zone's cache, and the whole addresses to clear
export interface WebsitePurgeSettings {
  zoneId: string;
  token: string;
  urls: readonly string[];
}

// Only what the code reads. Cloudflare's answer has more (result.id, messages); a field added there
// must not fail a purge that worked
const answerSchema = z.object({
  success: z.boolean(),
  errors: z.array(z.object({ code: z.number(), message: z.string() })).default([]),
});

export class CloudflarePurger {
  // fetch is a parameter so the unit test can answer for Cloudflare (as the courier adapter does)
  constructor(
    private readonly settings: WebsitePurgeSettings,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  // Resolves once Cloudflare said success. Throws PermanentJobError when trying again cannot help
  // (a wrong zone or token: 400, 401, 403) and a plain Error when it can (no answer, 429, 5xx), so
  // the job's retries are spent only where they may work. Never logs or throws the token
  async purge(): Promise<void> {
    let response: Response;
    try {
      response = await this.fetchFn(`${PURGE_API}/${this.settings.zoneId}/purge_cache`, {
        method: 'POST',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${this.settings.token}`,
          'Content-Type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({ files: this.settings.urls }),
      });
    } catch (error) {
      // Only the error's name in the message, which BullMQ keeps on the job; the error itself
      // stays as the cause for a debugger. The token is in a header, never in either
      throw new Error(
        `Cloudflare did not answer (${error instanceof Error ? error.name : 'unknown error'})`,
        { cause: error },
      );
    }

    const body = answerSchema.safeParse(await response.json().catch(() => null));
    const codes = body.success ? body.data.errors.map((error) => error.code).join(', ') : '';
    const said = `HTTP ${String(response.status)}${codes === '' ? '' : `, codes ${codes}`}`;

    if (response.ok && body.success && body.data.success) return;
    // The token or the zone is wrong, or the token may not purge: the same answer on every try
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new PermanentJobError(`Cloudflare refused the purge (${said})`);
    }
    // 429 (too many purges in a minute), 5xx, or a 200 that is not a success: worth another try.
    // The worker logs each failed try (website-purge-runner.ts)
    throw new Error(`Cloudflare did not purge (${said})`);
  }
}
```

Cloudflare's "purge by URL" is `POST /zones/<zone>/purge_cache` with `{ "files": [addresses] }`. Every Cloudflare
plan has it. It needs the zone's id and an API token. The token is made in Cloudflare with one permission only,
"Zone → Cache Purge" on that zone, so a stolen token can only clear the cache, never change DNS or the tunnel.

- **`fetchFn` is a parameter**, so the unit test answers for Cloudflare without the network, as the courier
  adapter's test does.
- **15 seconds** is the longest one call may take. Cloudflare answers in about a second; a call that takes 15 is
  better tried again 10 seconds later.
- **Three kinds of failure.** 400, 401 and 403 mean the zone or the token is wrong, or the token may not purge.
  The same call will get the same answer on every try, so it throws `PermanentJobError` and the worker stops at once
  (decision 92). 429 (too many purges in a minute), 5xx, no answer, or a `200` whose body does not say
  `"success": true` may work a little later, so it throws a plain `Error` and the job tries again.
- **`answerSchema` reads only `success` and `errors`.** Cloudflare's answer has more fields. If the code parsed all
  of them strictly, a new field added by Cloudflare would turn a purge that worked into a failure.
- **The token never goes into a message.** The messages name the HTTP status and Cloudflare's error codes only.
  When `fetch` itself fails, only the error's name goes into the message, which BullMQ keeps on the job; the error
  is still attached as `cause` (the `preserve-caught-error` lint rule asks for it) for a debugger. The token is in a
  header, which is in neither.

### The settings

```diff
@@ -2,6 +2,8 @@ import { hkdfSync } from 'node:crypto';
 
 import { z } from 'zod';
 
+import { WEBSITE_PRICING_PATHS } from './website/website-purge-job.js';
+
 // Both processes (API and worker) read the same .env, but each checks only what it uses. So the
 // worker never holds the JWT secret, and the API never holds the SMTP password.
 const sharedEnvSchema = z.object({
@@ -114,6 +116,18 @@ const workerEnvSchema = sharedEnvSchema
     // an account that bounces too much, and then the invitations stop too). Left out: SMTP_URL,
     // outside production only (smsConfig)
     SMS_SMTP_URL: z.url().optional(),
+    // Step 23c: clearing the CDN's copy of the website's pricing page after a release (decision
+    // 3). SITE_ORIGIN is the website's public address (https://omnivosoft.com); the zone and a
+    // token that may only purge that zone's cache come from Cloudflare. All three, or none: with
+    // none (development, CI) the job does nothing and the CDN's 5 minutes do the work
+    SITE_ORIGIN: z.url().optional(),
+    CLOUDFLARE_ZONE_ID: z
+      .string()
+      .regex(/^[0-9a-f]{32}$/, {
+        message: 'CLOUDFLARE_ZONE_ID is 32 hex digits (the zone overview)',
+      })
+      .optional(),
+    CLOUDFLARE_PURGE_TOKEN: z.string().min(20).optional(),
   });
 
 const DAY = 24 * 60 * 60;
@@ -191,6 +205,28 @@ function smsConfig(e: z.output<typeof workerEnvSchema>) {
   return { mailUrl: e.SMS_SMTP_URL ?? e.SMTP_URL };
 }
 
+// Step 23c: what the worker's website job clears, or null when it clears nothing. A half-set trio
+// is a typo in .env, and a typo here would only show as prices that take 5 minutes to change: the
+// worker refuses to start instead, and says which name is missing
+function websitePurgeConfig(e: z.output<typeof workerEnvSchema>) {
+  const { SITE_ORIGIN: site, CLOUDFLARE_ZONE_ID: zoneId, CLOUDFLARE_PURGE_TOKEN: token } = e;
+  if (site === undefined && zoneId === undefined && token === undefined) return null;
+  if (site === undefined || zoneId === undefined || token === undefined) {
+    const missing = [
+      site === undefined && 'SITE_ORIGIN',
+      zoneId === undefined && 'CLOUDFLARE_ZONE_ID',
+      token === undefined && 'CLOUDFLARE_PURGE_TOKEN',
+    ].filter((name) => name !== false);
+    throw new Error(
+      `Invalid environment — the website's purge needs SITE_ORIGIN, CLOUDFLARE_ZONE_ID and CLOUDFLARE_PURGE_TOKEN together. Missing: ${missing.join(', ')}.`,
+    );
+  }
+  // Whole addresses, as Cloudflare's purge by URL wants them. new URL(…).origin drops a path or a
+  // "/" at the end, so "https://omnivosoft.com/" in .env still clears https://omnivosoft.com/
+  const origin = new URL(site).origin;
+  return { zoneId, token, urls: WEBSITE_PRICING_PATHS.map((path) => new URL(path, origin).href) };
+}
+
 function parseEnv<S extends z.ZodType>(schema: S, env: Record<string, string | undefined>) {
   const parsed = schema.safeParse(env);
   if (!parsed.success) {
@@ -308,6 +344,8 @@ export function loadWorkerConfig(env: Record<string, string | undefined>) {
     payments,
     // Step 28a: the worker books the API parcels and polls the ones on their way
     shipping: shippingConfig(e, payments),
+    // Step 23c: the CDN purge after a release; null = nothing to clear
+    websitePurge: websitePurgeConfig(e),
     relay: {
       // How long the relay sleeps when it found nothing to publish. One second keeps an invitation
       // email about a second behind the click, for one cheap index read per second.
```

Three names, read only by the worker (the API's config never sees the token):

- `SITE_ORIGIN`: the website's public address, `https://omnivosoft.com` or `https://demo-site.omnivosoft.com`.
- `CLOUDFLARE_ZONE_ID`: the zone's id, 32 hex digits, from the zone's overview page in Cloudflare.
- `CLOUDFLARE_PURGE_TOKEN`: the token above.

**All three or none** (decision 91). With none, `websitePurge` is `null` and the job does nothing, which is right
for development and CI, where there is no CDN. With some but not all, the worker refuses to start and names what is
missing. A half-set trio is a typo in `.env`. If the worker started anyway, the only sign would be prices that take
5 minutes to change, and nobody would look for the cause. (Part 5 narrows this rule: the stack's `compose.yml`
always gives the worker `SITE_ORIGIN`, so there the zone and the token are what switch the purge on.)

In `websitePurgeConfig` the three values are copied into local constants first. TypeScript narrows a local constant
after `=== undefined`, but not a property of `e`, so after the two `if`s the return statement has three `string`s
and needs no `!` and no cast. `.filter((name) => name !== false)` keeps the names of the missing ones; TypeScript
infers that the result is `string[]`.

`new URL(site).origin` drops a path or a `/` at the end, so `https://omnivosoft.com/` and `https://omnivosoft.com`
in `.env` both give `https://omnivosoft.com/` to clear. Cloudflare's purge by URL needs the whole address, exactly
as a visitor's browser asks for it.

```diff
@@ -69,3 +69,9 @@ MAIL_FROM=Omnivo <no-reply@omnivo.app>
 # The SMS (shop phone codes) are emails to <phone>@sms.invalid in Mailpit. Left out: SMTP_URL. Only
 # production must set it, so the SMS never go to the real email service
 # SMS_SMTP_URL=smtp://localhost:1025
+# Step 23c: the worker clears the website's pricing page from Cloudflare's cache after each release.
+# All three or none; left out (development, CI), it clears nothing and the CDN's 5 minutes do it.
+# The token is a Cloudflare API token with only "Zone → Cache Purge" on that zone
+# SITE_ORIGIN=https://omnivosoft.com
+# CLOUDFLARE_ZONE_ID=<32 hex digits, from the zone's overview>
+# CLOUDFLARE_PURGE_TOKEN=<a Cache Purge token>
```

Commented out, like `SMS_SMTP_URL`: a developer's `.env` does not need them.

### The worker's side

```diff
@@ -21,3 +21,7 @@ export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');
 // one per provider that books by API
 export const SHIPPING_CONFIG = Symbol('SHIPPING_CONFIG');
 export const COURIERS = Symbol('COURIERS');
+
+// Step 23c: the worker's Cloudflare purge for the website, or null where none is set up
+// (website/cloudflare-purge.ts)
+export const WEBSITE_PURGER = Symbol('WEBSITE_PURGER');
```

A Nest token for the purger, as `COURIERS` is for the courier adapters: the runner asks for "the purger", and the
module decides whether there is one.

```ts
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
```

A BullMQ worker of its own, like `SmsRunner`, next to the outbox's queues. It lives in `worker/` because only
`worker/` may run a BullMQ `Worker` (the same dependency rule).

- **`concurrency: 1`.** Two releases a second apart would clear the same page twice at the same moment. One at a
  time is enough, and Cloudflare counts purges per minute.
- **No purger = done.** In development and CI the purger is `null`. The job is marked done, not failed, so failed
  jobs do not pile up in Redis for a week (decision 93).
- **`PermanentJobError` becomes BullMQ's `UnrecoverableError`**, which tells BullMQ to skip the remaining tries. Any
  other error is thrown as it is, and BullMQ tries again after the backoff.
- **`failed` is logged with the job's id and the message**, which names the status and the codes, never the token.

```diff
@@ -17,6 +17,7 @@ import {
   RELAY_DB,
   SHIPPING_CONFIG,
   STORAGE_CONFIG,
+  WEBSITE_PURGER,
   WITH_TENANT,
 } from '../infra/tokens.js';
 import { PostingService } from '../journal/posting.service.js';
@@ -72,11 +73,13 @@ import { ShopCodReceipts } from '../storefront/shipping/cod-receipts.js';
 import { ShipmentNews } from '../storefront/shipping/shipment-news.js';
 import { ShipmentPoll } from '../storefront/shipping/shipment-poll.js';
 import { SyncLogCleanup } from '../sync/sync-log-cleanup.js';
+import { CloudflarePurger } from '../website/cloudflare-purge.js';
 import { EventHandlers } from './handlers.js';
 import { JobRunner } from './job-runner.js';
 import { OutboxRelay } from './outbox-relay.js';
 import { Queues } from './queues.js';
 import { SmsRunner } from './sms-runner.js';
+import { WebsitePurgeRunner } from './website-purge-runner.js';
 
 // The worker process: no HTTP server, no controllers — the relay and the queue workers. It does
 // not import InfraModule: that one brings the API's things (auth, the permission cache) which the
@@ -200,6 +203,14 @@ export class WorkerModule implements OnApplicationShutdown {
         ValueAccess,
         SmsQueue,
         { provide: REDIS, useFactory: () => new Redis(config.redisUrl, { lazyConnect: true }) },
+        // Step 23c: after a release, clear the website's pricing page from the CDN. null where
+        // .env sets no Cloudflare (development, CI): the runner then only marks the job done
+        {
+          provide: WEBSITE_PURGER,
+          useFactory: () =>
+            config.websitePurge === null ? null : new CloudflarePurger(config.websitePurge),
+        },
+        WebsitePurgeRunner,
       ],
     };
   }
```

The purger is made once, from the worker's config, or `null`. The runner gets it by the `WEBSITE_PURGER` token, so
the test can hand it a purger with a fake `fetch`.

### Tests

```ts
import { describe, expect, it } from 'vitest';

import { PermanentJobError } from '../common/outbox/outbox.js';
import { CloudflarePurger, type WebsitePurgeSettings } from './cloudflare-purge.js';

const SETTINGS: WebsitePurgeSettings = {
  zoneId: '023e105f4ecef8ad9ca31a8372d0c353',
  token: 'Y8wq2m4b1c3d5e6f7g8h9i0jKlMnOpQrStUvWxYz',
  urls: ['https://omnivosoft.com/'],
};

// A fetch that answers one body and remembers what it was asked, as the courier adapter's test does
function answering(body: unknown, status = 200) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchFn: typeof fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init });
    return Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  };
  return { calls, fetchFn };
}

// Cloudflare's own error shape: { success: false, errors: [{ code, message }] }
function refused(code: number, status: number) {
  return answering({ success: false, errors: [{ code, message: 'Authentication error' }] }, status);
}

describe('Cloudflare purge (step 23c)', () => {
  it('asks the zone to clear the page by its address, with the token as a bearer', async () => {
    const { calls, fetchFn } = answering({ success: true, errors: [], result: { id: 'p1' } });
    await new CloudflarePurger(SETTINGS, fetchFn).purge();
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe(
      'https://api.cloudflare.com/client/v4/zones/023e105f4ecef8ad9ca31a8372d0c353/purge_cache',
    );
    expect(call?.init?.method).toBe('POST');
    expect(new Headers(call?.init?.headers).get('Authorization')).toBe(`Bearer ${SETTINGS.token}`);
    expect(call?.init?.body).toBe(JSON.stringify({ files: ['https://omnivosoft.com/'] }));
  });

  // The same answer on every try: no retries, and the token never in the message
  it.each([400, 401, 403])('stops at once on HTTP %i', async (status) => {
    const purge = new CloudflarePurger(SETTINGS, refused(10000, status).fetchFn).purge();
    await expect(purge).rejects.toBeInstanceOf(PermanentJobError);
    await expect(purge).rejects.toThrow(`HTTP ${String(status)}, codes 10000`);
    await expect(purge).rejects.not.toThrow(SETTINGS.token);
  });

  it.each([429, 500, 503])('tries again on HTTP %i', async (status) => {
    const purge = new CloudflarePurger(SETTINGS, refused(971, status).fetchFn).purge();
    await expect(purge).rejects.toThrow(`Cloudflare did not purge (HTTP ${String(status)}`);
    await expect(purge).rejects.not.toBeInstanceOf(PermanentJobError);
  });

  // A 200 is not a purge: only success: true is
  it('tries again on a 200 that is not a success, or not JSON', async () => {
    await expect(
      new CloudflarePurger(SETTINGS, answering({ success: false, errors: [] }).fetchFn).purge(),
    ).rejects.toThrow('HTTP 200');
    await expect(
      new CloudflarePurger(SETTINGS, answering('<html>Bad gateway</html>').fetchFn).purge(),
    ).rejects.toThrow('HTTP 200');
  });

  it('tries again when Cloudflare does not answer, naming only the error', async () => {
    const timeout: typeof fetch = () =>
      Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'));
    await expect(new CloudflarePurger(SETTINGS, timeout).purge()).rejects.toThrow(
      'Cloudflare did not answer (TimeoutError)',
    );
  });
});
```

The unit test checks the request (address, method, bearer token, body) and each kind of answer. `it.each` runs the
same check for 400, 401 and 403 (stop at once) and for 429, 500 and 503 (try again). A `200` that says
`"success": false`, or that is not JSON at all (a proxy's error page), must not count as a purge.

```diff
@@ -20,6 +20,15 @@ function env(extra: Record<string, string>): Record<string, string> {
   };
 }
 
+// The worker's own values; the rest come from env() above
+function workerEnv(extra: Record<string, string>): Record<string, string> {
+  return env({
+    WORKER_DATABASE_URL: 'postgres://omnivo_worker:worker@localhost:5432/omnivo',
+    SMTP_URL: 'smtp://localhost:1025',
+    ...extra,
+  });
+}
+
 describe('storefront config', () => {
   it('serves the photos from the storage bucket in dev, on localhost', () => {
     const { storefront } = loadConfig(env({}));
@@ -177,14 +186,6 @@ describe('admin config', () => {
 
 // Real email: the emails may go to the real email service (Resend), the SMS never do
 describe('mail config', () => {
-  // The worker's own values; the rest come from env() above
-  function workerEnv(extra: Record<string, string>): Record<string, string> {
-    return env({
-      WORKER_DATABASE_URL: 'postgres://omnivo_worker:worker@localhost:5432/omnivo',
-      SMTP_URL: 'smtp://localhost:1025',
-      ...extra,
-    });
-  }
   const resend = 'smtps://resend:re_test_key@smtp.resend.com:465';
 
   it('sends the SMS where the emails go outside production (Mailpit)', () => {
@@ -207,3 +208,47 @@ describe('mail config', () => {
     );
   });
 });
+
+// Step 23c: the website's CDN purge after a release. All three names or none
+describe('website purge config', () => {
+  const ZONE = '023e105f4ecef8ad9ca31a8372d0c353';
+  const TOKEN = 'Y8wq2m4b1c3d5e6f7g8h9i0jKlMnOpQrStUvWxYz';
+
+  it('clears nothing where no Cloudflare is set up (development, CI)', () => {
+    expect(loadWorkerConfig(workerEnv({})).websitePurge).toBeNull();
+  });
+
+  it('clears the pricing page by its whole address, without a doubled slash', () => {
+    const config = loadWorkerConfig(
+      workerEnv({
+        SITE_ORIGIN: 'https://omnivosoft.com/',
+        CLOUDFLARE_ZONE_ID: ZONE,
+        CLOUDFLARE_PURGE_TOKEN: TOKEN,
+      }),
+    );
+    expect(config.websitePurge).toEqual({
+      zoneId: ZONE,
+      token: TOKEN,
+      urls: ['https://omnivosoft.com/'],
+    });
+  });
+
+  // A half-set trio would only show as prices that take 5 minutes to change: refused at the start
+  it('refuses a token without its zone and site, and names what is missing', () => {
+    expect(() => loadWorkerConfig(workerEnv({ CLOUDFLARE_PURGE_TOKEN: TOKEN }))).toThrow(
+      /Missing: SITE_ORIGIN, CLOUDFLARE_ZONE_ID\./,
+    );
+  });
+
+  it('refuses a zone id that is not one', () => {
+    expect(() =>
+      loadWorkerConfig(
+        workerEnv({
+          SITE_ORIGIN: 'https://omnivosoft.com',
+          CLOUDFLARE_ZONE_ID: 'omnivosoft.com',
+          CLOUDFLARE_PURGE_TOKEN: TOKEN,
+        }),
+      ),
+    ).toThrow(/CLOUDFLARE_ZONE_ID/);
+  });
+});
```

`workerEnv` moves from inside the mail tests to the top of the file, so the new tests can use it too. The new
tests: no names = `null`; all three = the whole address, with a `/` at the end of `SITE_ORIGIN` not doubled; a token
alone is refused and the message names the two missing names; a zone id that is a domain name is refused.

```ts
import { type Job, Queue } from 'bullmq';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { testWorkerConfig } from '../testing/app.js';
import { startRedis, type TestRedis } from '../testing/containers.js';
import { CloudflarePurger } from '../website/cloudflare-purge.js';
import { WEBSITE_QUEUE } from '../website/website-purge-job.js';
import { WebsitePurgeQueue } from '../website/website-purge-queue.js';
import { WebsitePurgeRunner } from './website-purge-runner.js';

// Step 23c: the website queue end to end on a real Redis: the API's side adds the job
// (WebsitePurgeQueue), the worker's side takes it (WebsitePurgeRunner) and calls Cloudflare, here a
// fake fetch. No database: a purge reads none.

let redis: TestRedis;
let producer: WebsitePurgeQueue;
let queue: Queue;
let runner: WebsitePurgeRunner | null = null;

// A purger whose "Cloudflare" answers with this status, and counts the calls
function purgerAnswering(status: number) {
  const calls = { count: 0 };
  const fetchFn: typeof fetch = () => {
    calls.count += 1;
    const body = status === 200 ? { success: true, errors: [] } : { success: false, errors: [] };
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  const purger = new CloudflarePurger(
    { zoneId: '023e105f4ecef8ad9ca31a8372d0c353', token: 'test-token', urls: ['https://x.test/'] },
    fetchFn,
  );
  return { calls, purger };
}

function startRunner(purger: CloudflarePurger | null): void {
  const config = testWorkerConfig({
    // Never opened: the runner reads only the Redis address
    databaseUrl: 'postgres://omnivo_app:x@127.0.0.1:1/omnivo',
    workerDatabaseUrl: 'postgres://omnivo_worker:x@127.0.0.1:1/omnivo',
    redisUrl: redis.url,
  });
  runner = new WebsitePurgeRunner(config, purger);
  runner.onApplicationBootstrap();
}

// The job's state once the runner has had its go: done, failed for good, or waiting for a retry
async function settled(release: number): Promise<{ state: string; job: Job }> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const job = await queue.getJob(`purge-release-${String(release)}`);
    const state = job ? await job.getState() : 'missing';
    if (job && ['completed', 'failed', 'delayed'].includes(state)) return { state, job };
    if (Date.now() > deadline) throw new Error(`release ${String(release)} is still ${state}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

beforeAll(async () => {
  redis = await startRedis();
  producer = new WebsitePurgeQueue({ redisUrl: redis.url });
  queue = new Queue(WEBSITE_QUEUE, { connection: { url: redis.url } });
}, 120_000);

afterEach(async () => {
  await runner?.beforeApplicationShutdown();
  runner = null;
});

afterAll(async () => {
  await producer.onApplicationShutdown();
  await queue.close();
  await redis.container.stop();
});

describe('the website purge (step 23c)', () => {
  it('clears the page once, and a second add for the same release is the same job', async () => {
    const { calls, purger } = purgerAnswering(200);
    expect(await producer.released(1)).toBe(true);
    expect(await producer.released(1)).toBe(true);
    startRunner(purger);
    expect((await settled(1)).state).toBe('completed');
    expect(calls.count).toBe(1);
  });

  // Development and CI: no Cloudflare in .env. The job is done, not failed, so nothing piles up
  it('marks the job done where no purge is set up', async () => {
    await producer.released(2);
    startRunner(null);
    expect((await settled(2)).state).toBe('completed');
  });

  // A wrong token answers the same on every try: one call, then failed for good
  it('gives up at once when Cloudflare refuses the token', async () => {
    const { calls, purger } = purgerAnswering(403);
    await producer.released(3);
    startRunner(purger);
    const { state, job } = await settled(3);
    expect(state).toBe('failed');
    expect(job.attemptsMade).toBe(1);
    expect(job.failedReason).toContain('HTTP 403');
    expect(calls.count).toBe(1);
  });

  // Cloudflare down: the job waits for its next try, 10 seconds later (not waited for here)
  it('tries again later when Cloudflare is down', async () => {
    const { calls, purger } = purgerAnswering(503);
    await producer.released(4);
    startRunner(purger);
    const { state, job } = await settled(4);
    expect(state).toBe('delayed');
    expect(job.attemptsMade).toBe(1);
    expect(calls.count).toBe(1);
  });

  // Redis away: the API's answer is not held up past 3 seconds, and nothing throws
  it('answers false instead of throwing when Redis does not answer', async () => {
    const nowhere = new WebsitePurgeQueue({ redisUrl: 'redis://127.0.0.1:1' });
    const started = Date.now();
    expect(await nowhere.released(5)).toBe(false);
    expect(Date.now() - started).toBeLessThan(4_000);
    await nowhere.onApplicationShutdown();
  });
});
```

This test runs the real queue on a real Redis (Testcontainers): `WebsitePurgeQueue` adds the job as the API does,
and `WebsitePurgeRunner` takes it as the worker does. Only Cloudflare is fake. It needs no database, so it starts
only Redis. The config's database addresses point at port 1 and are never opened.

`settled()` waits until the job is done, failed for good, or waiting for its next try. A job in `delayed` after one
failed try is how "tries again later" looks in BullMQ, so the 503 test does not wait the 10 seconds. The last test
points the queue at a closed port and checks that `released()` answers `false` within the 3 seconds, instead of
throwing or hanging.

```diff
@@ -17,6 +17,7 @@ import {
   publicPlanSchema,
   type StaffRole,
 } from '@omnivo/contracts';
+import { Queue } from 'bullmq';
 import postgres from 'postgres';
 import { afterAll, beforeAll, describe, expect, it } from 'vitest';
 
@@ -29,6 +30,7 @@ import {
   type TestRedis,
 } from '../testing/containers.js';
 import { bearer, type SignedIn, signUp } from '../testing/http.js';
+import { WEBSITE_PURGE_JOB, WEBSITE_QUEUE } from '../website/website-purge-job.js';
 
 // Step 23a: the plans API end to end, against a real database (migrations 0090 and 0091 included).
 // The tests in "the draft, publish and the website" run in order and build on each other, like a
@@ -450,6 +452,33 @@ describe('the draft, publish and the website', () => {
     expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
   });
 
+  // Step 23c: every release so far (two publishes, a put back, the publish that won the race) asked
+  // the worker to clear the website's page from the CDN, once each. The refused ones asked nothing.
+  // No worker runs in this test, so the jobs wait in Redis as the API left them
+  it('asks the worker to clear the website once after each release, and never for a refusal', async () => {
+    const queue = new Queue(WEBSITE_QUEUE, { connection: { url: redis.url } });
+    try {
+      const jobs = await queue.getJobs(['waiting', 'delayed', 'active', 'completed', 'failed']);
+      const seen = jobs
+        .map((job) => ({ id: job.id, name: job.name, data: job.data as unknown }))
+        .sort((a, b) => String(a.id).localeCompare(String(b.id)));
+      expect(seen).toEqual(
+        [1, 2, 3, 4].map((release) => ({
+          id: `purge-release-${String(release)}`,
+          name: WEBSITE_PURGE_JOB,
+          data: { release },
+        })),
+      );
+      // Tries enough to ride out a Cloudflare hiccup, and no more than the CDN's own 5 minutes
+      expect(jobs[0]?.opts).toMatchObject({
+        attempts: 5,
+        backoff: { type: 'exponential', delay: 10_000 },
+      });
+    } finally {
+      await queue.close();
+    }
+  });
+
   it('empties both prices for Talk to us in one save, and hides a plan off the website', async () => {
     const talkRes = await edit(growthId, 'growth', {
       contactSales: true,
```

The plans test already makes four releases in order (two publishes, a "Put back", and the publish that won the
race), and refuses several. The new test reads the `website` queue: exactly one job per release, numbered 1 to 4,
and none for a refusal. No worker runs in this test, so the jobs wait in Redis as the API left them.

### Checks for part 1

```bash
pnpm --filter @omnivo/api typecheck
pnpm exec eslint apps/api
pnpm boundaries
pnpm --filter @omnivo/api test
cd apps/api && npx vitest run src/worker/ src/plans/plans.int.spec.ts --maxWorkers=3
```

Broken on purpose, to see that the tests notice:

- Without the purge call in `restore`, the plans test fails: release 3 has no job.
- Without the `PermanentJobError` line in the runner, the 403 job waits for a retry (`delayed`) instead of failing,
  and the runner test fails.
- Without the new line in `.dependency-cruiser.cjs`, `pnpm boundaries` reports `queue-only-in-worker` for
  `website-purge-queue.ts`.

<!-- END PART 23c.1 -->

<!-- PART 23c.2 -->

## Part 2: The website on its own server, with prices from the API

Until now the website was plain files, built once. Its prices were typed into `src/data/plans.ts`, and the app's
address was written into the files at build time (`PUBLIC_APP_URL`), so the demo and production needed two
different builds. This part turns the website into a small Node server, like the shop. Each time it draws the home
page, it asks the API for the newest release and draws the pricing section from it. It reads the app's address when
it starts, not when it is built, so one image serves both stacks (decision 1).

The CDN keeps the drawn page for 5 minutes, and part 1's purge clears it after a release. The server itself keeps
nothing fresh in memory. It keeps only the last good answer, to fall back on when the API fails (decision 2).

My own decisions in this part are 95 to 102.

### The packages

```diff
@@ -7,22 +7,30 @@
     "dev": "astro dev --port 4341",
     "build": "astro check && astro build",
     "preview": "astro preview --port 4341",
-    "typecheck": "astro check"
+    "start": "node dist/server/entry.mjs",
+    "typecheck": "astro check",
+    "test": "vitest run"
   },
   "dependencies": {
+    "@astrojs/node": "~11.1.11",
     "@fontsource-variable/geist": "^5.3.0",
     "@fontsource-variable/geist-mono": "^5.3.0",
     "@fontsource/atma": "^5.3.0",
     "@fontsource/noto-sans-bengali": "^5.3.0",
     "@fontsource/tiro-bangla": "^5.3.0",
     "@hugeicons/core-free-icons": "^4.3.5",
+    "@omnivo/contracts": "workspace:*",
+    "@omnivo/i18n": "workspace:*",
     "astro": "^7.4.7",
+    "decimal.js": "^10.6.0",
     "three": "^0.187.0"
   },
   "devDependencies": {
     "@astrojs/check": "^0.9.12",
     "@omnivo/config": "workspace:*",
+    "@types/node": "^26.6.2",
     "@types/three": "^0.187.0",
-    "typescript": "^6.0.3"
+    "typescript": "^6.0.3",
+    "vitest": "^5.0.1"
   }
 }
```

- **`@astrojs/node`** is the shop's adapter, at the same version (`~11.1.11`), so both servers behave alike behind
  Caddy.
- **`@omnivo/contracts`** gives the API's answer its type and its schema (`publicPlanCatalogSchema`). The website
  checks the answer with the same schema the API was built from, so a change in the contract is a type error here,
  not a broken page in production.
- **`@omnivo/i18n`** is only for `formatMoney` from its `/format` entry. That entry imports nothing but types from
  the rest of the package (its own comment says why), so i18next never reaches the website's server code.
- **`decimal.js`**: a price is a decimal string ("15000.00"). The yearly price per month and the saving are
  worked out with `Decimal`, never with a JavaScript `number`, as everywhere in Omnivo.
- **`start`** runs the built server, like the shop's. Part 5's container runs it.
- **`test`** is new: the website had no unit tests until now. `turbo run test` picks it up, so CI runs it without a
  change to the workflow.

Remove `apps/website/src/data/plans.ts`: nothing imports it any more, and its placeholder prices must never come
back by mistake.

### The server

```diff
@@ -1,9 +1,19 @@
+import node from '@astrojs/node';
 import { defineConfig, envField } from 'astro/config';
 
-// The marketing site is the same for every visitor, so every page is built ahead of time
-// (static output). It needs no server, and a CDN can serve it as plain files.
+// Step 23c (decision 1): every page is drawn per request on a Node server, like the shop. The
+// pricing section comes from the API's newest release, and the CDN keeps the drawn page for 5
+// minutes (src/server/plans.ts), so a busy day still costs the server almost nothing. One image
+// serves both stacks: nothing that differs between them is read at build time.
 export default defineConfig({
-  output: 'static',
+  output: 'server',
+  adapter: node({
+    // `node dist/server/entry.mjs` is the whole server. It reads HOST and PORT from the environment
+    mode: 'standalone',
+    // The website takes no form posts today; part 3's preview posts one token (under 1 KB). The
+    // default is 1 GB, which would let anyone make the server read a huge body into memory
+    bodySizeLimit: 8 * 1024,
+  }),
   trailingSlash: 'never',
   build: { format: 'file' },
   vite: {
@@ -12,15 +22,25 @@ export default defineConfig({
     // default 500 KB warning only hides a real one. Anything else this large is still flagged
     build: { chunkSizeWarningLimit: 600 },
   },
+  // "secret" is Astro's word for "read when the server runs, never written into the build"
+  // (src/server/config.ts). Neither value is a secret in the usual sense, and neither reaches a
+  // browser script (context: 'server'): the page writes the app's address into its HTML itself
   env: {
     schema: {
-      // Where "Start free trial" and the workspace form send the visitor. It is read at build
-      // time, so staging and production build with their own value
-      PUBLIC_APP_URL: envField.string({
-        context: 'client',
-        access: 'public',
+      // Where Sign in, Start free trial, the workspace form and the plans' buttons go. The stack
+      // sets https://${APP_HOST}; the default is the app's dev server
+      APP_URL: envField.string({
+        context: 'server',
+        access: 'secret',
         default: 'http://localhost:5173',
       }),
+      // The ERP API as the website's server reaches it: http://api:3000 inside the stack, the
+      // API's dev server by default. A browser never calls it
+      API_URL: envField.string({
+        context: 'server',
+        access: 'secret',
+        default: 'http://localhost:3000',
+      }),
     },
   },
 });
```

- **`output: 'server'` and `mode: 'standalone'`**: the same shape as the shop. `node dist/server/entry.mjs` is the
  whole server, and it reads `HOST` and `PORT` from the environment.
- **`bodySizeLimit: 8 * 1024`**: Astro's default is 1 GB. The website takes no form today, and part 3's preview
  posts one token, well under 1 KB. A small limit means nobody can make the server read a huge body into memory.
- **`build: { format: 'file' }` and `trailingSlash: 'never'` stay** as they were, so every address the site had
  still works.
- **`APP_URL` and `API_URL` replace `PUBLIC_APP_URL` (decision 95).** They are `context: 'server'` and
  `access: 'secret'`. In Astro, "secret" means "read from the environment when the server runs, never written into
  the build". Neither value is a real secret. They are declared this way because a `public` value is fixed when the
  image is built, and decision 1 needs one image for both stacks. The defaults are the dev servers' addresses, so
  `pnpm dev` works with no `.env`. Part 5 sets both in `compose.yml` (`https://${APP_HOST}` and `http://api:3000`).

```ts
// Step 23c: the website server's two addresses (astro.config.ts declares them). A plain function of
// the values, so the unit tests check the rules without Astro's env module (src/server/site.ts
// reads that one).
export interface WebsiteConfig {
  // The app's address, without a "/" at its end: pages add "/login", "/sign-up?plan=…"
  appUrl: string;
  // The API's address, without a "/" at its end: routes add "/public/v1/…"
  apiUrl: string;
}

// http or https only. A typo such as "api:3000" reads as the scheme "api:" and would fail every
// page with "fetch failed" and nothing to say why; it fails here instead, naming the setting. A
// path is kept (an API behind a proxy at "/api"), and the "/" at its end is dropped
function address(name: string, value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not an address: ${value}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${name} must start with http:// or https://, not ${url.protocol}`);
  }
  return url.href.replace(/\/+$/, '');
}

export function websiteConfigOf(appUrl: string, apiUrl: string): WebsiteConfig {
  return { appUrl: address('APP_URL', appUrl), apiUrl: address('API_URL', apiUrl) };
}
```

The two addresses are checked once, when the first page loads this file (through `site.ts` below):

- **http or https only.** A value like `api:3000` is a valid URL to `new URL()`: its scheme is `api:`. Every page
  would then fail with "fetch failed" and nothing to say why. Here the page fails with "API_URL must start with
  http:// or https://, not api:", which names the setting to fix. The shop's `shopConfigOf` does the same for the
  same reason.
- **The `/` at the end is dropped**, so `${appUrl}/login` never becomes `//login`. A path is kept, for an API behind
  a proxy at `/api`.
- **A plain function**, so the unit test can call it without Astro's env module, which exists only inside Astro.

```ts
import { API_URL, APP_URL } from 'astro:env/server';

import { websiteConfigOf } from './config';
import { createPlanReader } from './plan-reader';

// Step 23c: the website server's one config and one plan reader, made when the first page imports
// this file. One reader per process, because it keeps the last good answer (plan-reader.ts). Only
// the pages import this file: the unit tests use config.ts and plan-reader.ts, which do not need
// Astro's env module.
export const config = websiteConfigOf(APP_URL, API_URL);

export const plans = createPlanReader({ apiUrl: config.apiUrl });
```

The one place that reads `astro:env/server`. It makes the config and **one plan reader per process**: the reader
keeps the last good answer, so two readers would keep two different ones. The module runs when the first page
imports it. A wrong setting therefore fails the first request (Astro answers 500 and logs the message), not the
start of the server. That is how the shop behaves too.

### Reading the release

```ts
import { type PublicPlanCatalog, publicPlanCatalogSchema, routes } from '@omnivo/contracts';

// Step 23c (decision 2): how the website's server gets the newest release for the pricing section.
//
// It asks the API on every page it draws. There is no "fresh for a minute" copy in memory: the
// CDN in front already keeps the page for 5 minutes, and Publish clears the CDN. A copy here would
// outlive that clearing: Cloudflare would fetch the page again at once, get the old copy from this
// memory, and keep the old prices for 5 more minutes.
//
// What it does keep is the last good answer, only to use when the API fails (down, slow, a 5xx, a
// body that breaks the contract). A marketing page that loses its prices for a minute is worse
// than one that shows the prices of a minute ago.

export type PlanRead =
  // The API answered now
  | { state: 'fresh'; catalog: PublicPlanCatalog }
  // The API failed; this is the last answer it gave this process
  | { state: 'kept'; catalog: PublicPlanCatalog }
  // The API failed and nothing was kept (the server just started): the section is hidden
  | { state: 'none' };

export interface PlanReader {
  read(): Promise<PlanRead>;
}

export interface PlanReaderOptions {
  apiUrl: string;
  // How long a page waits for the API before it uses the kept answer. The page is drawn for the
  // CDN, so a visitor rarely waits at all, but a page that hangs 8 seconds when the API does is
  // worse than one with a minute-old price
  timeoutMs?: number;
  // For the tests, which answer without a network and keep the log quiet
  fetch?: typeof fetch;
  warn?: (message: string) => void;
}

export function createPlanReader({
  apiUrl,
  timeoutMs = 3_000,
  fetch: send = fetch,
  warn = (message) => {
    console.warn(message);
  },
}: PlanReaderOptions): PlanReader {
  const path = routes.publicPlans.plans.path;
  let kept: PublicPlanCatalog | null = null;

  // The catalog, or null after a log line that says why not. Never throws: every failure ends in
  // the kept answer or a page without prices, never in a 500 for the whole home page
  async function ask(): Promise<PublicPlanCatalog | null> {
    let response: Response;
    try {
      response = await send(`${apiUrl}${path}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      warn(`[plans] GET ${path} got no answer: ${String(error)}`);
      return null;
    }
    if (response.status !== 200) {
      warn(`[plans] GET ${path} answered ${String(response.status)}`);
      return null;
    }
    const body: unknown = await response.json().catch(() => null);
    const parsed = publicPlanCatalogSchema.safeParse(body);
    if (!parsed.success) {
      warn(`[plans] GET ${path} answered a body that breaks the contract`);
      return null;
    }
    // The newest release is never a preview. One that says so (a routing mistake that sent the
    // preview route's answer) must not reach the cached page, nor be kept
    if (parsed.data.preview) {
      warn(`[plans] GET ${path} answered a preview`);
      return null;
    }
    return parsed.data;
  }

  return {
    async read() {
      const catalog = await ask();
      if (catalog === null)
        return kept === null ? { state: 'none' } : { state: 'kept', catalog: kept };
      // Two pages drawn at once can get their answers in either order. Release numbers only grow,
      // so the older of two answers never replaces the newer one as the kept answer
      if (kept === null || (catalog.release ?? 0) >= (kept.release ?? 0)) kept = catalog;
      return { state: 'fresh', catalog };
    },
  };
}

// The page's Cache-Control for what the reader gave (decision 2). The browser always asks again
// (max-age=0) and gets the CDN's copy; s-maxage is how long the CDN keeps it.
// - fresh: 5 minutes. A Publish clears it before then (the worker's purge job, part 1)
// - kept or none: 30 seconds, so the CDN asks again soon after the API is back. A page with no
//   prices kept for 5 minutes would hide the prices for 5 minutes after a one-second blip
export function pageCacheControl(read: PlanRead): string {
  return read.state === 'fresh'
    ? 'public, max-age=0, s-maxage=300'
    : 'public, max-age=0, s-maxage=30';
}
```

This file is the heart of decision 2.

- **It asks the API on every page it draws (decision 102).** It does not keep a fresh copy for a minute, and it
  does not even share one request between two pages drawn at the same moment. Both would break the purge. Think of
  the order of events after Publish: the API commits, the worker clears the CDN, the next visitor makes Cloudflare
  ask the website again. If the website then answered from memory, or joined a request that started before the
  commit, Cloudflare would keep the old prices for 5 more minutes, and the purge would have done nothing. The CDN is
  the cache. With it in front, the website draws the page about once per 5 minutes per CDN location, so asking the
  API every time costs nothing.
- **It keeps the last good answer**, and uses it only when the API fails. A failure is any of: no answer within
  the time, a status other than 200, a body that is not JSON, a body that breaks the contract, or an answer that
  says `preview: true`. A marketing page whose prices are a minute old is better than one whose prices are gone.
- **3 seconds (decision 97).** A visitor almost never waits for this, because the CDN answers. When the CDN does
  ask and the API hangs, 3 seconds later the page is drawn from the kept answer. The shop waits 8 seconds, because
  a shop page without its data cannot be drawn at all; this page can.
- **`read()` never throws.** If it did, an API that is down would turn the whole home page, with the 3D book and the
  sign-up form, into a 500. The worst case is the page without its pricing section.
- **A preview is refused.** The newest release always says `preview: false`. An answer that says `true` can only
  come from a mistake (a proxy rule that sends the wrong route), and a preview must never sit in the CDN for 5
  minutes. It is not kept either.
- **"Nothing published" is a good answer.** `{ release: null, products: [] }` is kept like any release: it is the
  truth before the first Publish.
- **An older answer never replaces a newer one (decision 98).** Two pages drawn at once can get their answers in
  either order. Release numbers only grow (a "Put back" is a new, higher number too), so the kept answer moves only
  forward. The page that asked still gets the answer it got, because that was the truth when it asked.
- **`warn` names the path and the status**, never a body. The log line shows why the page fell back.

`pageCacheControl` turns the result into the page's header (decision 96):

- **`max-age=0`**: a visitor's browser asks again every time, and the CDN answers it. Without it, a browser could
  keep the old prices after a Publish, and no purge reaches a browser.
- **`s-maxage=300`** when the answer is fresh, even when it says "nothing published". The first Publish clears that
  page like any other.
- **`s-maxage=30`** when the page used the kept answer or has no prices at all. The API may be back in a second.
  With 300 here, one short failure would leave old or missing prices at the CDN for 5 minutes after the API came
  back, and no Publish would follow to clear them.

### What the section shows

```ts
import type { PlanInterval, PublicPlan, PublicPlanCatalog } from '@omnivo/contracts';
import { formatMoney } from '@omnivo/i18n/format';
import { Decimal } from 'decimal.js';

// Step 23c: what the pricing section draws, worked out from a release (or a preview's draft). A
// plain function of the catalog and the app's address, so the unit tests check every rule here
// and Pricing.astro only puts the strings in place. The website is English: it reads `.en` only.

// One price as a card shows it: "৳1,250" "/ month", and the line under it
export interface PriceView {
  amount: string;
  // null for "Custom": a price with no interval
  per: '/ month' | '/ year' | null;
  billed: string;
}

export interface PlanCard {
  code: string;
  name: string;
  audience: string;
  bullets: string[];
  badge: string | null;
  highlight: boolean;
  // The two sides of the Monthly / Yearly switch. A plan with one interval shows the same on both
  monthly: PriceView;
  yearly: PriceView;
  // "Save ৳3,000 a year", under the yearly price. null when the switch's pill already says it
  saves: string | null;
  button: { label: string; href: string };
}

// A module or an add-on: a row of the list under the cards (decision 6)
export interface ExtraRow {
  code: string;
  kind: 'Module' | 'Add-on';
  name: string;
  audience: string;
  bullets: string[];
  monthly: PriceView;
  yearly: PriceView;
}

export interface PricingView {
  plans: PlanCard[];
  extras: ExtraRow[];
  // The Monthly / Yearly switch shows only when it changes something
  billingSwitch: boolean;
  // "2 months free" on the switch, or null (decision 7)
  yearlyPill: string | null;
  // A plan costs ৳0, so the intro may say "Start free"
  startsFree: boolean;
}

// PLACEHOLDER address, as before 23c: Enterprise is a conversation until step 24's sign-up
export const SALES_HREF = 'mailto:sales@omnivo.app';

// Paisa only when there is some (৳1,500, ৳1,499.50), like the shop's prices
function taka(value: Decimal): string {
  const decimals = value.isInteger() ? 0 : 2;
  return formatMoney(value.toFixed(decimals), 'en', { decimals });
}

function priceOf(product: PublicPlan, interval: PlanInterval): Decimal | null {
  const price = product.prices.find((one) => one.interval === interval);
  return price === undefined ? null : new Decimal(price.amount);
}

const CUSTOM: PriceView = {
  amount: 'Custom',
  per: null,
  billed: 'Priced for your users and branches',
};

function monthView(month: Decimal): PriceView {
  return {
    amount: taka(month),
    per: '/ month',
    billed: month.isZero() ? 'Nothing to pay' : 'Billed monthly',
  };
}

// A year's price shown per month, so the two sides of the switch compare. Rounded to the whole
// taka: ৳4,999 a year is "৳417 / month", and the exact sum is on the line under it
function yearView(year: Decimal): PriceView {
  return {
    amount: taka(year.div(12).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)),
    per: '/ month',
    billed: year.isZero() ? 'Nothing to pay' : `Billed ${taka(year)} a year`,
  };
}

// The two sides for one product. A side with no price of its own shows the other side, so a
// yearly-only plan never looks free on Monthly, and the switch only moves the plans that have both
function views(product: PublicPlan): { monthly: PriceView; yearly: PriceView } {
  if (product.contactSales) return { monthly: CUSTOM, yearly: CUSTOM };
  const month = priceOf(product, 'month');
  const year = priceOf(product, 'year');
  if (month !== null && year !== null) return { monthly: monthView(month), yearly: yearView(year) };
  if (month !== null) return { monthly: monthView(month), yearly: monthView(month) };
  if (year !== null) return { monthly: yearView(year), yearly: yearView(year) };
  // The console refuses a product with no price and no "Talk to us" (plan_price_required), so this
  // is only a release made before that rule: say nothing wrong rather than "৳0"
  return { monthly: CUSTOM, yearly: CUSTOM };
}

// What a year saves against twelve months, when both prices exist and the month is not free.
// null = nothing to compare. Zero or less = the year saves nothing
function yearlySaving(product: PublicPlan): { amount: Decimal; months: Decimal } | null {
  if (product.contactSales) return null;
  const month = priceOf(product, 'month');
  const year = priceOf(product, 'year');
  if (month === null || year === null || month.isZero()) return null;
  const amount = month.times(12).minus(year);
  return { amount, months: amount.div(month) };
}

// Decision 7: the pill shows only when every plan with both prices saves the same whole number of
// months (two plans that save 2 months and one that saves 1.5 would make "2 months free" untrue
// for one of them). Only plans count: the pill sits on the plans' switch, and an add-on priced
// another way does not take it away
function pillOf(plans: readonly PublicPlan[]): string | null {
  const savings = plans.flatMap((plan) => {
    const saving = yearlySaving(plan);
    return saving === null ? [] : [saving];
  });
  const first = savings[0];
  if (first === undefined || !first.months.isInteger() || first.months.lte(0)) return null;
  if (!savings.every((saving) => saving.months.equals(first.months))) return null;
  const months = first.months.toNumber();
  return months === 1 ? '1 month free' : `${String(months)} months free`;
}

// A plan that costs nothing on the side the visitor sees first (the month, else the year)
function isFree(product: PublicPlan): boolean {
  if (product.contactSales) return false;
  const first = priceOf(product, 'month') ?? priceOf(product, 'year');
  return first?.isZero() === true;
}

function buttonOf(product: PublicPlan, app: string): PlanCard['button'] {
  if (product.contactSales) return { label: 'Talk to us', href: SALES_HREF };
  // The plan's code goes to the app's sign-up page, which ignores it until step 24's plan flow.
  // encodeURIComponent is belt and braces: a code is [a-z0-9_] by its schema
  const href = `${app}/sign-up?plan=${encodeURIComponent(product.code)}`;
  return { label: isFree(product) ? 'Start free' : `Choose ${product.name.en}`, href };
}

const texts = (lines: PublicPlan['bullets']): string[] => lines.map((line) => line.en);

// `app` is the app's address without a "/" at its end (src/server/config.ts)
export function pricingView(catalog: PublicPlanCatalog, app: string): PricingView {
  const plans = catalog.products.filter((product) => product.type === 'plan');
  const extras = catalog.products.filter((product) => product.type !== 'plan');
  const yearlyPill = pillOf(plans);

  // Only a product with both prices looks different on the two sides (views() above)
  const billingSwitch = catalog.products.some(
    (product) =>
      !product.contactSales &&
      priceOf(product, 'month') !== null &&
      priceOf(product, 'year') !== null,
  );

  return {
    plans: plans.map((plan) => {
      const saving = yearlySaving(plan);
      return {
        code: plan.code,
        name: plan.name.en,
        audience: plan.audience.en,
        bullets: texts(plan.bullets),
        badge: plan.badge?.en ?? null,
        highlight: plan.highlight,
        ...views(plan),
        saves:
          yearlyPill === null && saving?.amount.gt(0) === true
            ? `Save ${taka(saving.amount)} a year`
            : null,
        button: buttonOf(plan, app),
      };
    }),
    extras: extras.map((extra) => ({
      code: extra.code,
      kind: extra.type === 'module' ? 'Module' : 'Add-on',
      name: extra.name.en,
      audience: extra.audience.en,
      bullets: texts(extra.bullets),
      ...views(extra),
    })),
    billingSwitch,
    yearlyPill,
    startsFree: plans.some(isFree),
  };
}

// Nothing to show: before the first publish, or a release with every product hidden. The page
// then leaves out the section and its links (decision 2)
export function isEmpty(view: PricingView): boolean {
  return view.plans.length === 0 && view.extras.length === 0;
}
```

Every rule about what the section says is in this one file. It is a plain function of the catalog and the app's
address, so the unit tests can check each rule, and `Pricing.astro` only puts the strings in place. The website is
English, so it reads only `.en` from each text.

- **`taka()`** shows paisa only when there are some (`৳1,500`, `৳1,499.50`), like the shop's prices. `formatMoney`
  groups in lakh and crore (`৳18,42,600`), as the design system says.
- **`views()` gives both sides of the Monthly / Yearly switch for every product (decision 99).** A plan with both
  prices shows the month on Monthly and the year on Yearly. A plan with only one price shows that price on both
  sides. Without this rule, a yearly-only plan would show nothing (or ৳0) on Monthly, and a visitor would read it as
  free.
- **The year is shown per month**, so the two sides compare, and the exact sum is on the line under it ("Billed
  ৳15,000 a year"). The per-month number is rounded to the whole taka, half up: ৳4,999 a year is "৳417 / month".
  Paisa there would only be noise, and the exact amount is one line below.
- **A product with no price and no "Talk to us"** cannot be saved in the console (`plan_price_required`). If an old
  release had one, it shows "Custom", not ৳0: a wrong price is worse than a vague one.
- **`yearlySaving()`** compares twelve months with the year: `month × 12 − year`, and how many months that is. A
  free month (৳0) has nothing to compare, so it returns `null`.
- **`pillOf()` is decision 7.** The pill shows only when every plan with both prices saves the same whole number of
  months. "2 months free" must be true for every card under it. A plan with no year price, a free plan and a "Talk to
  us" plan have nothing to compare, so they do not take the pill away. Only `plan` products count: the pill sits on
  the plans' switch, and an add-on priced another way should not change what the plans' switch says.
- **`saves` on a card** shows only when there is no pill. With the pill, the line would say the same thing four
  times.
- **`billingSwitch`** is true only when some product has both prices. With no such product, the switch would change
  nothing on the page, so it is left out.
- **`startsFree`**: the intro says "Start free." only when a plan costs ৳0. Before 23c that sentence was fixed
  text, and a release without a free plan would have made it untrue.
- **The buttons (decision 100).** "Talk to us" goes to the same placeholder sales address as before. A ৳0 plan says
  "Start free", the others "Choose Starter". All of them go to `/sign-up?plan=<code>`, as before; the app ignores
  `plan` until step 24.
- **`isEmpty()`**: no plans and no add-ons means nothing to price. That is the state before the first Publish, or
  a release where every product is hidden from the website.

```
---
// Step 23c: the pricing section, drawn from a release (index.astro) or, from part 3, a preview's
// draft. Every string comes worked out from src/data/pricing.ts; this file only places them.
import { CashierIcon, Tick02Icon } from '@hugeicons/core-free-icons';

import type { PricingView } from '../data/pricing';
import Icon from './Icon.astro';

interface Props {
  view: PricingView;
}

const { view } = Astro.props;
// One column per plan up to four, two at the middle width: three plans fill the row instead of
// leaving a hole where a fourth card would be (site.css reads the two values)
const columns = Math.min(view.plans.length, 4);
const gridStyle = `--cols: ${String(columns)}; --cols-md: ${String(Math.min(columns, 2))}`;
---

{/* Not a step of the book: its opaque background covers the fixed book as it scrolls up */}
<section class="pricing" id="pricing" aria-labelledby="pricing-title">
  <div class="wrap">
    <div class="pricing-head">
      <div class="pricing-intro">
        <h2 id="pricing-title">Plans for every counter</h2>
        <p class="body">
          {view.startsFree && 'Start free. '}Move up when you add people, branches or depots.
        </p>
      </div>
      {/* Monthly / Yearly switches the prices with CSS alone (:has), so it works with no script.
          The radios are sr-only inside the fieldset, which is relative. Without the switch, the
          .y lines never show (site.css), and every .m line is complete on its own */}
      {view.billingSwitch && (
        <fieldset class="seg">
          <legend class="sr-only">Billing</legend>
          <label>
            <input class="sr-only" type="radio" name="billing" value="monthly" checked />
            Monthly
          </label>
          <label>
            <input class="sr-only" type="radio" name="billing" value="yearly" id="bill-yearly" />
            Yearly
            {view.yearlyPill && <span class="save">{view.yearlyPill}</span>}
          </label>
        </fieldset>
      )}
    </div>
    {view.plans.length > 0 && (
      <ul class="plans" style={gridStyle}>
        {view.plans.map((plan) => (
          <li class="plan" data-highlight={plan.highlight ? '' : undefined}>
            <div class="plan-top">
              <h3>{plan.name}</h3>
              {plan.badge !== null && (
                <span class="pill-brand">
                  <Icon icon={Tick02Icon} size={13} />
                  {plan.badge}
                </span>
              )}
            </div>
            <p class="audience">{plan.audience}</p>
            <p class="price m">
              <b>{plan.monthly.amount}</b> {plan.monthly.per}
            </p>
            <p class="price y">
              <b>{plan.yearly.amount}</b> {plan.yearly.per}
            </p>
            <p class="billed m">{plan.monthly.billed}</p>
            <p class="billed y">{plan.yearly.billed}</p>
            {plan.saves !== null && <p class="saves y">{plan.saves}</p>}
            <a
              class:list={['btn', plan.highlight ? 'btn-primary' : 'btn-secondary']}
              href={plan.button.href}
            >
              {plan.button.label}
            </a>
            {plan.bullets.length > 0 && (
              <ul class="features">
                {plan.bullets.map((bullet) => (
                  <li>
                    <Icon icon={Tick02Icon} size={16} />
                    {bullet}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    )}
    {view.extras.length > 0 && (
      <div class="extras">
        <h3 class="extras-title">Modules and add-ons</h3>
        <ul class="extras-list">
          {view.extras.map((extra) => (
            <li class="extra">
              <div class="extra-main">
                <p class="extra-name">
                  {extra.name}
                  <span class="pill-neutral">{extra.kind}</span>
                </p>
                <p class="extra-audience">{extra.audience}</p>
                {extra.bullets.length > 0 && (
                  <ul class="extra-bullets">
                    {extra.bullets.map((bullet) => (
                      <li>{bullet}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div class="extra-price">
                <p class="price m">
                  <b>{extra.monthly.amount}</b> {extra.monthly.per}
                </p>
                <p class="price y">
                  <b>{extra.yearly.amount}</b> {extra.yearly.per}
                </p>
                <p class="billed m">{extra.monthly.billed}</p>
                <p class="billed y">{extra.yearly.billed}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    )}
    <p class="pricing-note">
      <Icon icon={CashierIcon} size={16} />
      Prices in taka.
    </p>
  </div>
</section>
```

The section moves out of `index.astro` into its own component, because part 3's preview draws the same section from
the draft. The markup is the old section's, with these changes:

- **`--cols` and `--cols-md`**: the old grid had four columns, for four plans. A release with three plans would
  leave a hole where the fourth card was. The component passes the number of plans (up to 4) to the CSS.
- **The switch and its pill** are drawn only when the view says so.
- **`data-highlight`** replaces `data-recommended`, and the pill shows the plan's own badge text. Before, both came
  from one `recommended` flag. In the console they are two settings: a highlighted card with no badge, or a badge on
  a card that is not highlighted, are both allowed.
- **Every price is drawn twice, as `.m` and `.y` lines.** The CSS shows one set, as before. When the switch is not
  on the page, `#bill-yearly` does not exist, so the `.m` lines show. That is why `views()` makes every `.m` line
  complete on its own.
- **The modules and add-ons** are a list under the cards (decision 6), one row each, with a neutral "Module" or
  "Add-on" pill and the price on the right.
- **The note under the section** is now "Prices in taka." only. The old note said the shop is an add-on on any paid
  plan. That is now whatever the release says, in the list above it.

```diff
@@ -1,8 +1,9 @@
 ---
 // The marketing landing page, "Halkhata" direction (docs/landing-prototypes/02-halkhata.html).
 // The words are the prototype's. Placeholders that must be confirmed before launch: the 14-day
-// trial, the plans' prices (src/data/plans.ts), the sales email, and the demo business names
-// (Rahman Traders and the customers on the pages).
+// trial, the sales email (src/data/pricing.ts), and the demo business names (Rahman Traders and
+// the customers on the pages). Step 23c: the plans and their prices come from the newest release
+// the Admin console published (src/server/plan-reader.ts).
 import '@fontsource-variable/geist';
 import '@fontsource-variable/geist-mono';
 import '@fontsource/noto-sans-bengali/400.css';
@@ -18,29 +19,32 @@ import '../styles/site.css';
 import {
   Alert02Icon,
   ArrowRight01Icon,
-  CashierIcon,
   DeliveryTruck01Icon,
   FactoryIcon,
   Globe02Icon,
   Medicine02Icon,
-  Tick02Icon,
   TShirtIcon,
 } from '@hugeicons/core-free-icons';
-import { PUBLIC_APP_URL } from 'astro:env/client';
 
 import Icon from '../components/Icon.astro';
-import { PLANS, type Plan } from '../data/plans';
+import Pricing from '../components/Pricing.astro';
+import { isEmpty, pricingView } from '../data/pricing';
+import { pageCacheControl } from '../server/plan-reader';
+import { config, plans } from '../server/site';
 
-const app = PUBLIC_APP_URL.replace(/\/$/, '');
+// The stack's own app address, read when the server runs, so one image serves both stacks
+const app = config.appUrl;
 const title = 'Omnivo · The khata, rewritten';
 const description =
   'The cloud ERP for Bangladeshi businesses: accounts, stock, dues, a POS counter and an online shop, in Bangla and English, and it keeps working offline.';
 
-// Where a plan's button goes. The sign-up flow for a plan comes later; until then ?plan= tells
-// the app which plan was picked (the app ignores it today). Enterprise is a conversation
-// (PLACEHOLDER address)
-const planHref = (plan: Plan): string =>
-  plan.id === 'enterprise' ? 'mailto:sales@omnivo.app' : `${app}/sign-up?plan=${plan.id}`;
+// The newest release, and how long the CDN may keep this page with it (decision 2). Never throws:
+// with the API down the page still draws, from the kept answer or without its pricing section
+const read = await plans.read();
+Astro.response.headers.set('cache-control', pageCacheControl(read));
+const pricing = read.state === 'none' ? null : pricingView(read.catalog, app);
+// Before the first publish there is nothing to price: the section and its two links go
+const showPricing = pricing !== null && !isEmpty(pricing);
 
 const pages = [
   {
@@ -120,7 +124,7 @@ const pages = [
           {pages.map((p) => (
             <a href={`#${p.id}`}>{p.en}</a>
           ))}
-          <a href="#pricing">Pricing</a>
+          {showPricing && <a href="#pricing">Pricing</a>}
         </nav>
         <div class="top-actions">
           {/* The app's sign-in page links on to sign-up ("Create workspace"), so one button
@@ -288,90 +292,7 @@ const pages = [
           </div>
         </div>
       </section>
-      {/* Not a step of the book: its opaque background covers the fixed book as it scrolls up */}
-      <section class="pricing" id="pricing" aria-labelledby="pricing-title">
-        <div class="wrap">
-          <div class="pricing-head">
-            <div class="pricing-intro">
-              <h2 id="pricing-title">Plans for every counter</h2>
-              <p class="body">Start free. Move up when you add people, branches or depots.</p>
-            </div>
-            {/* Monthly / Yearly switches the prices with CSS alone (:has), so it works with no
-                script. The radios are sr-only inside the fieldset, which is relative */}
-            <fieldset class="seg">
-              <legend class="sr-only">Billing</legend>
-              <label>
-                <input class="sr-only" type="radio" name="billing" value="monthly" checked />
-                Monthly
-              </label>
-              <label>
-                <input
-                  class="sr-only"
-                  type="radio"
-                  name="billing"
-                  value="yearly"
-                  id="bill-yearly"
-                />
-                Yearly <span class="save">2 months free</span>
-              </label>
-            </fieldset>
-          </div>
-          <ul class="plans">
-            {PLANS.map((plan) => (
-              <li class="plan" data-recommended={plan.recommended ? '' : undefined}>
-                <div class="plan-top">
-                  <h3>{plan.name}</h3>
-                  {plan.recommended && (
-                    <span class="pill-brand">
-                      <Icon icon={Tick02Icon} size={13} />
-                      Recommended
-                    </span>
-                  )}
-                </div>
-                <p class="audience">{plan.audience}</p>
-                {plan.price ? (
-                  <>
-                    <p class="price m">
-                      <b>{plan.price.monthly}</b> / month
-                    </p>
-                    <p class="price y">
-                      <b>{plan.price.yearlyPerMonth}</b> / month
-                    </p>
-                    <p class="billed m">Billed monthly</p>
-                    <p class="billed y">Billed {plan.price.yearlyTotal} a year</p>
-                  </>
-                ) : (
-                  <>
-                    <p class="price">
-                      <b>Custom</b>
-                    </p>
-                    <p class="billed">Priced for your users and branches</p>
-                  </>
-                )}
-                <a
-                  class:list={['btn', plan.recommended ? 'btn-primary' : 'btn-secondary']}
-                  href={planHref(plan)}
-                >
-                  {plan.cta}
-                </a>
-                <ul class="features">
-                  {plan.features.map((feature) => (
-                    <li>
-                      <Icon icon={Tick02Icon} size={16} />
-                      {feature}
-                    </li>
-                  ))}
-                </ul>
-              </li>
-            ))}
-          </ul>
-          <p class="pricing-note">
-            <Icon icon={CashierIcon} size={16} />
-            Prices in taka. The online shop, courier booking and online payment are an add-on on any
-            paid plan.
-          </p>
-        </div>
-      </section>
+      {showPricing && <Pricing view={pricing} />}
     </main>
 
     <footer>
@@ -381,7 +302,7 @@ const pages = [
         </a>
         <nav aria-label="Footer">
           <a href="#p1">Product</a>
-          <a href="#pricing">Pricing</a>
+          {showPricing && <a href="#pricing">Pricing</a>}
           <a href="#start">Contact</a>
         </nav>
         <span>© 2026 Omnivo</span>
@@ -431,7 +352,8 @@ const pages = [
 
       // ---------- the page counter ----------
       // The pricing section covers the book, so the book's folio would only sit on top of the
-      // pricing cards and the footer. It steps aside while pricing or the footer is on screen
+      // pricing cards and the footer. It steps aside while pricing or the footer is on screen.
+      // Without a release there is no #pricing, and the footer alone moves it
       const counter = document.querySelector<HTMLElement>('.counter');
       const after = [document.getElementById('pricing'), document.querySelector('footer')];
       if (counter) {
```

- **`await plans.read()` runs in the page's frontmatter**, once per drawn page.
- **`Astro.response.headers.set('cache-control', …)`**: the header goes on this response only. The health check
  and part 3's preview set their own.
- **`showPricing`** hides the section and both "Pricing" links (the header's and the footer's) together. A link
  to `#pricing` with no section would scroll nowhere.
- **The page counter script** already skips an element it cannot find (`if (el)`), so without `#pricing` only the
  footer moves the counter aside. Only its comment changes.

```diff
@@ -708,7 +708,8 @@ footer nav a:hover {
 }
 .plans {
   display: grid;
-  grid-template-columns: repeat(4, minmax(0, 1fr));
+  /* Pricing.astro sets --cols (one per plan, up to 4) and --cols-md (up to 2) */
+  grid-template-columns: repeat(var(--cols, 4), minmax(0, 1fr));
   gap: 20px;
   margin: 0;
   padding: 0;
@@ -716,7 +717,7 @@ footer nav a:hover {
 }
 @media (max-width: 1100px) {
   .plans {
-    grid-template-columns: repeat(2, minmax(0, 1fr));
+    grid-template-columns: repeat(var(--cols-md, 2), minmax(0, 1fr));
   }
 }
 @media (max-width: 640px) {
@@ -734,7 +735,7 @@ footer nav a:hover {
   border-radius: 14px;
   box-shadow: var(--elev-sm);
 }
-.plan[data-recommended] {
+.plan[data-highlight] {
   border-color: var(--brand);
   box-shadow: var(--elev);
 }
@@ -782,7 +783,15 @@ footer nav a:hover {
   color: var(--ink-3);
   font-variant-numeric: tabular-nums;
 }
-/* Monthly shows the .m lines, Yearly the .y lines */
+/* "Save ৳3,000 a year", under a yearly price */
+.saves {
+  font-size: 12.5px;
+  font-weight: 500;
+  color: var(--brand);
+  font-variant-numeric: tabular-nums;
+}
+/* Monthly shows the .m lines, Yearly the .y lines. Without the switch there is no #bill-yearly,
+   so the .m lines show */
 .pricing:has(#bill-yearly:checked) .m,
 .pricing:not(:has(#bill-yearly:checked)) .y {
   display: none;
@@ -811,6 +820,82 @@ footer nav a:hover {
   margin-top: 1px;
   color: var(--brand);
 }
+/* modules and add-ons: one card of rows under the plans (decision 6) */
+.extras {
+  display: grid;
+  gap: 14px;
+  margin-top: 40px;
+}
+.extras-title {
+  font-size: 18px;
+  line-height: 1.3;
+}
+.extras-list {
+  margin: 0;
+  padding: 0;
+  list-style: none;
+  background: var(--surface);
+  border: 1px solid var(--line);
+  border-radius: 14px;
+  box-shadow: var(--elev-sm);
+}
+.extra {
+  display: flex;
+  align-items: flex-start;
+  justify-content: space-between;
+  gap: 12px 32px;
+  padding: 18px 20px;
+}
+.extra + .extra {
+  border-top: 1px solid var(--line);
+}
+.extra-main {
+  display: grid;
+  gap: 4px;
+  min-width: 0;
+}
+.extra-name {
+  display: flex;
+  flex-wrap: wrap;
+  align-items: center;
+  gap: 8px;
+  font-size: 15px;
+  font-weight: 600;
+  color: var(--ink);
+}
+.pill-neutral {
+  padding: 2px 8px;
+  border-radius: 999px;
+  background: var(--subtle);
+  color: var(--ink-3);
+  font-size: 12px;
+  font-weight: 500;
+  line-height: 1.35;
+}
+.extra-audience {
+  font-size: 13px;
+  color: var(--ink-3);
+}
+.extra-bullets {
+  display: flex;
+  flex-wrap: wrap;
+  gap: 4px 16px;
+  margin: 4px 0 0;
+  padding: 0;
+  list-style: none;
+  font-size: 13.5px;
+  color: var(--ink-2);
+}
+.extra-price {
+  flex-shrink: 0;
+  text-align: right;
+}
+.extra-price .price {
+  margin-top: 0;
+}
+.extra-price .price b {
+  font-size: 22px;
+}
 .pricing-note {
   display: flex;
   align-items: center;
@@ -827,6 +912,13 @@ footer nav a:hover {
   .audience {
     min-height: 0;
   }
+  /* an add-on's price goes under its words */
+  .extra {
+    flex-direction: column;
+  }
+  .extra-price {
+    text-align: left;
+  }
 }
 
 /* the folio and progress at the bottom right, only with the book */
```

The grid reads the two column counts, with the old values as the fallback. `.saves` is the brand-colored line under
a yearly price. The add-on list is one card (radius 14px, 1px `line`, `shadow-sm`) with a 1px rule between rows,
like a list in the app. On a phone, a row's price moves under its words.

```ts
import type { APIRoute } from 'astro';

// Step 23c: the container's health check and deploy.sh's check. It never asks the API: a website
// that is up but cannot reach the API still serves its pages (without prices, plan-reader.ts), so
// it is healthy, and a restart would not bring the API back
export const GET: APIRoute = () =>
  new Response('ok', {
    headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' },
  });
```

The container's health check (part 5), copied from the shop's. It never asks the API: a website that cannot reach
the API still serves its pages, so it is healthy, and restarting it would not bring the API back.

### Lint and tests

```diff
@@ -12,7 +12,7 @@
     "build": "turbo run build",
     "typecheck": "turbo run typecheck",
     "test": "turbo run test",
-    "lint": "turbo run build --filter=./packages/* && pnpm --filter @omnivo/shop exec astro sync && NODE_OPTIONS=--max-old-space-size=4096 pnpm lint:eslint",
+    "lint": "turbo run build --filter=./packages/* && pnpm --filter @omnivo/shop --filter @omnivo/website exec astro sync && NODE_OPTIONS=--max-old-space-size=4096 pnpm lint:eslint",
     "lint:eslint": "eslint apps/api && eslint apps/app && eslint . --ignore-pattern 'apps/api/**' --ignore-pattern 'apps/app/**'",
     "format": "prettier --check .",
     "format:write": "prettier --write .",
```

The website now has a `.ts` file that imports `astro:env/server` (`site.ts`). ESLint reads the types of every
file, and `astro:env/server` gets its types from `apps/website/.astro/`, which `astro sync` writes. CI's lint ran
`astro sync` for the shop only, so the website's types would be missing there, and the lint would report every use
of `config` as an error type (decision 101).

```diff
@@ -10,6 +10,6 @@
     "noEmit": true,
     "declaration": false
   },
-  "include": [".astro/types.d.ts", "src/**/*", "astro.config.ts"],
+  "include": [".astro/types.d.ts", "src/**/*", "astro.config.ts", "vitest.config.ts"],
   "exclude": ["dist"]
 }
```

```ts
import { defineConfig } from 'vitest/config';

// Step 23c: the website's plain TypeScript (the pricing rules, the plan reader, the config). The
// Astro components are checked by `astro check` and, from part 4, in a browser.
export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    environment: 'node',
  },
});
```

The website's first unit tests, set up like the shop's. `vitest.config.ts` joins the type check's file list, so
`astro check` checks it too.

```ts
import type { PublicPlan, PublicPlanCatalog } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { isEmpty, pricingView, SALES_HREF } from './pricing';

const APP = 'https://demo.omnivosoft.com';

// A product as the API sends it, with the fields a test does not care about filled in
function product(
  code: string,
  prices: { month?: string; year?: string },
  extra: Partial<PublicPlan> = {},
): PublicPlan {
  const name = code.charAt(0).toUpperCase() + code.slice(1);
  return {
    code,
    type: 'plan',
    name: { en: name, bn: null },
    audience: { en: `For ${code}`, bn: null },
    bullets: [],
    badge: null,
    highlight: false,
    contactSales: false,
    prices: [
      ...(prices.month === undefined
        ? []
        : [
            {
              id: crypto.randomUUID(),
              interval: 'month' as const,
              currency: 'BDT' as const,
              amount: prices.month,
            },
          ]),
      ...(prices.year === undefined
        ? []
        : [
            {
              id: crypto.randomUUID(),
              interval: 'year' as const,
              currency: 'BDT' as const,
              amount: prices.year,
            },
          ]),
    ],
    ...extra,
  };
}

function catalog(products: PublicPlan[]): PublicPlanCatalog {
  return { release: 3, publishedAt: '2026-11-30T06:00:00.000Z', preview: false, products };
}

describe('pricingView', () => {
  it('draws a plan with both prices, the year per month and its sum', () => {
    const view = pricingView(
      catalog([product('starter', { month: '1500.00', year: '15000.00' })]),
      APP,
    );
    const [card] = view.plans;
    expect(card?.monthly).toEqual({ amount: '৳1,500', per: '/ month', billed: 'Billed monthly' });
    expect(card?.yearly).toEqual({
      amount: '৳1,250',
      per: '/ month',
      billed: 'Billed ৳15,000 a year',
    });
    expect(card?.button).toEqual({
      label: 'Choose Starter',
      href: 'https://demo.omnivosoft.com/sign-up?plan=starter',
    });
    expect(view.billingSwitch).toBe(true);
  });

  it('groups in lakh and crore, and shows paisa only when there is some', () => {
    const view = pricingView(
      catalog([product('growth', { month: '1842600.50', year: '450000.00' })]),
      APP,
    );
    expect(view.plans[0]?.monthly.amount).toBe('৳18,42,600.50');
    expect(view.plans[0]?.yearly.billed).toBe('Billed ৳4,50,000 a year');
  });

  it('rounds a year per month to the whole taka, half up', () => {
    // 4,999 / 12 = 416.58…; 4,998 / 12 = 416.5 exactly, which rounds up too
    const view = pricingView(
      catalog([
        product('a', { month: '500.00', year: '4999.00' }),
        product('b', { month: '500.00', year: '4998.00' }),
      ]),
      APP,
    );
    expect(view.plans.map((card) => card.yearly.amount)).toEqual(['৳417', '৳417']);
  });

  it('shows a plan with one price the same on both sides', () => {
    const view = pricingView(
      catalog([product('monthly', { month: '900.00' }), product('yearly', { year: '12000.00' })]),
      APP,
    );
    const [monthly, yearly] = view.plans;
    expect(monthly?.yearly).toEqual(monthly?.monthly);
    expect(yearly?.monthly).toEqual(yearly?.yearly);
    expect(yearly?.monthly).toEqual({
      amount: '৳1,000',
      per: '/ month',
      billed: 'Billed ৳12,000 a year',
    });
    // Neither plan has both prices, so Monthly / Yearly would change nothing
    expect(view.billingSwitch).toBe(false);
  });

  it('says Custom and Talk to us for a contact-sales plan', () => {
    const view = pricingView(catalog([product('enterprise', {}, { contactSales: true })]), APP);
    const [card] = view.plans;
    expect(card?.monthly).toEqual({
      amount: 'Custom',
      per: null,
      billed: 'Priced for your users and branches',
    });
    expect(card?.button).toEqual({ label: 'Talk to us', href: SALES_HREF });
    expect(view.billingSwitch).toBe(false);
  });

  it('starts free with a ৳0 plan', () => {
    const view = pricingView(
      catalog([
        product('free', { month: '0.00', year: '0.00' }),
        product('starter', { month: '1500.00' }),
      ]),
      APP,
    );
    expect(view.plans[0]?.monthly).toEqual({
      amount: '৳0',
      per: '/ month',
      billed: 'Nothing to pay',
    });
    expect(view.plans[0]?.button.label).toBe('Start free');
    expect(view.startsFree).toBe(true);
    expect(pricingView(catalog([product('starter', { month: '1500.00' })]), APP).startsFree).toBe(
      false,
    );
  });

  it('copies the badge, the highlight and the bullets in English', () => {
    const view = pricingView(
      catalog([
        product(
          'growth',
          { month: '4500.00' },
          {
            badge: { en: 'Most popular', bn: 'সবচেয়ে জনপ্রিয়' },
            highlight: true,
            bullets: [
              { en: 'Up to 25 users', bn: null },
              { en: 'Many branches', bn: 'অনেক শাখা' },
            ],
          },
        ),
      ]),
      APP,
    );
    expect(view.plans[0]).toMatchObject({
      badge: 'Most popular',
      highlight: true,
      bullets: ['Up to 25 users', 'Many branches'],
    });
  });

  it('puts modules and add-ons in the list, in the release’s order', () => {
    const view = pricingView(
      catalog([
        product('starter', { month: '1500.00' }),
        product('shop_addon', { month: '800.00' }, { type: 'addon' }),
        product('payroll', { month: '1200.00', year: '12000.00' }, { type: 'module' }),
      ]),
      APP,
    );
    expect(view.plans.map((card) => card.code)).toEqual(['starter']);
    expect(view.extras.map((row) => [row.code, row.kind])).toEqual([
      ['shop_addon', 'Add-on'],
      ['payroll', 'Module'],
    ]);
    // Payroll is the only one with both prices, and it is enough for the switch
    expect(view.billingSwitch).toBe(true);
  });

  it('is empty before the first publish', () => {
    const view = pricingView(
      { release: null, publishedAt: null, preview: false, products: [] },
      APP,
    );
    expect(isEmpty(view)).toBe(true);
  });
});

describe('the yearly pill (decision 7)', () => {
  it('says the months when every plan saves the same whole number', () => {
    const view = pricingView(
      catalog([
        product('free', { month: '0.00', year: '0.00' }),
        product('starter', { month: '1500.00', year: '15000.00' }),
        product('growth', { month: '4500.00', year: '45000.00' }),
        product('enterprise', {}, { contactSales: true }),
      ]),
      APP,
    );
    // The free plan and Enterprise have nothing to compare, so they do not stop the pill
    expect(view.yearlyPill).toBe('2 months free');
    // The pill says it, so no card repeats it
    expect(view.plans.every((card) => card.saves === null)).toBe(true);
  });

  it('says one month in the singular', () => {
    const view = pricingView(
      catalog([product('starter', { month: '1000.00', year: '11000.00' })]),
      APP,
    );
    expect(view.yearlyPill).toBe('1 month free');
  });

  it('gives way to a line per card when the plans save different months', () => {
    const view = pricingView(
      catalog([
        product('starter', { month: '1500.00', year: '15000.00' }),
        product('growth', { month: '4500.00', year: '49500.00' }),
      ]),
      APP,
    );
    expect(view.yearlyPill).toBeNull();
    expect(view.plans.map((card) => card.saves)).toEqual([
      'Save ৳3,000 a year',
      'Save ৳4,500 a year',
    ]);
  });

  it('gives way when the months are not whole', () => {
    // 1,500 × 12 − 15,750 = 2,250, which is 1.5 months
    const view = pricingView(
      catalog([product('starter', { month: '1500.00', year: '15750.00' })]),
      APP,
    );
    expect(view.yearlyPill).toBeNull();
    expect(view.plans[0]?.saves).toBe('Save ৳2,250 a year');
  });

  it('says nothing when the year saves nothing', () => {
    const view = pricingView(
      catalog([
        product('even', { month: '1000.00', year: '12000.00' }),
        product('dearer', { month: '1000.00', year: '13000.00' }),
      ]),
      APP,
    );
    expect(view.yearlyPill).toBeNull();
    expect(view.plans.map((card) => card.saves)).toEqual([null, null]);
  });

  it('counts plans only, never an add-on', () => {
    const view = pricingView(
      catalog([
        product('starter', { month: '1500.00', year: '15000.00' }),
        product('shop_addon', { month: '800.00', year: '9000.00' }, { type: 'addon' }),
      ]),
      APP,
    );
    expect(view.yearlyPill).toBe('2 months free');
  });
});
```

`product()` builds a product as the API sends it. Each test changes only what it is about. The cases follow the
rules above: both prices, lakh grouping and paisa, the half-up rounding (4,998 / 12 is exactly 416.5), one price on
both sides, "Talk to us", the free plan, the badge and the bullets, the add-on list, the empty release, and the pill:
the same whole months (with a free plan and "Talk to us" next to them), one month, different months, 1.5 months, no
saving, and an add-on that saves something else.

```ts
import type { PublicPlanCatalog } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { createPlanReader, pageCacheControl, type PlanRead } from './plan-reader';

const API = 'http://api:3000';

function release(n: number): PublicPlanCatalog {
  return {
    release: n,
    publishedAt: '2026-11-30T06:00:00.000Z',
    preview: false,
    products: [
      {
        code: 'starter',
        type: 'plan',
        name: { en: 'Starter', bn: null },
        audience: { en: 'For a shop', bn: null },
        bullets: [],
        badge: null,
        highlight: false,
        contactSales: false,
        prices: [
          {
            id: '00000000-0000-4000-8000-000000000001',
            interval: 'month',
            currency: 'BDT',
            amount: `${String(n)}00.00`,
          },
        ],
      },
    ],
  };
}

// A fake API: each call takes the next answer from the list. A function answer throws, as fetch
// does when nothing answers
type Answer = { status: number; body: unknown } | (() => never);

function fakeApi(answers: Answer[]) {
  const asked: string[] = [];
  // The reader always asks with a string address, so anything else is the test's own mistake
  const send: typeof fetch = (input) => {
    if (typeof input !== 'string') throw new Error('the reader asked with a Request or a URL');
    asked.push(input);
    const answer = answers.shift();
    if (answer === undefined) throw new Error('the test asked once too often');
    if (typeof answer === 'function') return Promise.reject(new Error('fetch failed'));
    return Promise.resolve(
      new Response(JSON.stringify(answer.body), {
        status: answer.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  };
  return { send, asked };
}

const fails = (): never => {
  throw new Error('fetch failed');
};

function reader(answers: Answer[]) {
  const api = fakeApi(answers);
  const warnings: string[] = [];
  const plans = createPlanReader({
    apiUrl: API,
    fetch: api.send,
    warn: (message) => warnings.push(message),
  });
  return { plans, asked: api.asked, warnings };
}

describe('createPlanReader', () => {
  it('asks the API on every read, at the public route', async () => {
    const { plans, asked } = reader([
      { status: 200, body: release(1) },
      { status: 200, body: release(2) },
    ]);
    expect(await plans.read()).toEqual({ state: 'fresh', catalog: release(1) });
    // No copy in memory: a Publish in between shows on the next read (decision 2)
    expect(await plans.read()).toEqual({ state: 'fresh', catalog: release(2) });
    expect(asked).toEqual([`${API}/public/v1/plans`, `${API}/public/v1/plans`]);
  });

  it('has nothing before any good answer', async () => {
    const { plans, warnings } = reader([fails]);
    expect(await plans.read()).toEqual({ state: 'none' });
    expect(warnings).toEqual(['[plans] GET /public/v1/plans got no answer: Error: fetch failed']);
  });

  it('falls back to the last good answer on each kind of failure', async () => {
    const { plans, warnings } = reader([
      { status: 200, body: release(4) },
      fails,
      { status: 503, body: { code: 'unavailable' } },
      { status: 200, body: { release: 'five' } },
      { status: 200, body: { ...release(5), preview: true } },
    ]);
    await plans.read();
    for (let i = 0; i < 4; i += 1) {
      expect(await plans.read()).toEqual({ state: 'kept', catalog: release(4) });
    }
    expect(warnings).toEqual([
      '[plans] GET /public/v1/plans got no answer: Error: fetch failed',
      '[plans] GET /public/v1/plans answered 503',
      '[plans] GET /public/v1/plans answered a body that breaks the contract',
      '[plans] GET /public/v1/plans answered a preview',
    ]);
  });

  it('keeps "nothing published" as a good answer too', async () => {
    const empty = { release: null, publishedAt: null, preview: false, products: [] };
    const { plans } = reader([{ status: 200, body: empty }, fails]);
    await plans.read();
    expect(await plans.read()).toEqual({ state: 'kept', catalog: empty });
  });

  it('never lets an older answer replace a newer one as the kept answer', async () => {
    // Two pages drawn at once: release 7 arrives first, then the slower request's release 6
    const { plans } = reader([
      { status: 200, body: release(7) },
      { status: 200, body: release(6) },
      fails,
    ]);
    await plans.read();
    // The page that asked gets what the API said to it
    expect(await plans.read()).toEqual({ state: 'fresh', catalog: release(6) });
    expect(await plans.read()).toEqual({ state: 'kept', catalog: release(7) });
  });

  it('gives up after its timeout', async () => {
    const plans = createPlanReader({
      apiUrl: API,
      timeoutMs: 20,
      // An API that never answers, but stops when the page's signal ends it, as fetch does
      fetch: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new Error('The operation was aborted due to timeout'));
          });
        }),
      warn: () => undefined,
    });
    expect(await plans.read()).toEqual({ state: 'none' });
  });
});

describe('pageCacheControl', () => {
  it('lets the CDN keep a fresh page 5 minutes and anything else 30 seconds', () => {
    const fresh: PlanRead = { state: 'fresh', catalog: release(1) };
    const kept: PlanRead = { state: 'kept', catalog: release(1) };
    expect(pageCacheControl(fresh)).toBe('public, max-age=0, s-maxage=300');
    expect(pageCacheControl(kept)).toBe('public, max-age=0, s-maxage=30');
    expect(pageCacheControl({ state: 'none' })).toBe('public, max-age=0, s-maxage=30');
  });
});
```

`fakeApi` answers each call with the next answer in its list. A function in the list throws, as `fetch` does when
nothing answers. The tests: every read asks the API (no copy in memory), nothing before the first good answer, each
kind of failure falls back to the kept answer and logs why, "nothing published" is kept, an older answer never
replaces a newer one, and the timeout. The timeout test's fake `fetch` never answers and ends only when the
reader's signal aborts it, as the real `fetch` does.

```ts
import { describe, expect, it } from 'vitest';

import { websiteConfigOf } from './config';

describe('websiteConfigOf', () => {
  it('drops the "/" at the end and keeps a path', () => {
    expect(websiteConfigOf('https://demo.omnivosoft.com/', 'http://api:3000')).toEqual({
      appUrl: 'https://demo.omnivosoft.com',
      apiUrl: 'http://api:3000',
    });
    expect(websiteConfigOf('http://localhost:5173', 'https://erp.example.com/api/').apiUrl).toBe(
      'https://erp.example.com/api',
    );
  });

  it('names the setting when a value is no web address', () => {
    expect(() => websiteConfigOf('demo.omnivosoft.com', 'http://api:3000')).toThrow(
      'APP_URL is not an address: demo.omnivosoft.com',
    );
    expect(() => websiteConfigOf('http://localhost:5173', 'api:3000')).toThrow(
      'API_URL must start with http:// or https://, not api:',
    );
  });
});
```

### Checks for part 2

```bash
pnpm install
pnpm turbo build --filter='./packages/*'
pnpm --filter @omnivo/website typecheck
pnpm --filter @omnivo/website test
pnpm --filter @omnivo/website build
pnpm --filter @omnivo/website exec astro sync && pnpm exec eslint apps/website
pnpm exec prettier --check apps/website
pnpm dedupe --check
```

Then run the built server against a fake API (a 20-line Node server that answers `/public/v1/plans`) and against
none:

- with a release: the section shows, `cache-control: public, max-age=0, s-maxage=300`, the buttons go to
  `APP_URL`;
- the API answers 503 after a good answer: the same prices, with `s-maxage=30`, and one `[plans] … answered 503`
  log line;
- "nothing published": no section and no "Pricing" links, `s-maxage=300`;
- a fresh server with the API down: no section, `s-maxage=30`;
- `API_URL=api:3000`: the page answers 500 and the log says "API_URL must start with http:// or https://, not
  api:";
- `/health` answers `ok` with `no-store`;
- at 1440 px and 390 px, the pricing section on Monthly and Yearly, and the page never scrolls sideways.

Broken on purpose, to see that the tests notice:

- Without the `preview` check in the reader, the fallback test fails: the preview answer becomes a fresh one.
- Without `isInteger()` in `pillOf()`, "gives way when the months are not whole" fails: the pill would say
  "1.5 months free".

**Not deployable alone.** Until part 5, `infra/docker/Dockerfile` still builds the website as static files (with
`PUBLIC_APP_URL`) and copies `dist/` into the Caddy image. With `output: 'server'`, `dist/` holds `client/` and
`server/`, so the old stage would serve nothing useful. Parts 2 to 5 go to `dev` together.

<!-- END PART 23c.2 -->

<!-- PART 23c.3 -->

## Part 3: The preview page

The console's Publish page has "Preview on the website". It makes a link that works for 15 minutes and opens
`<website>/pricing/preview#<token>` (23b, `previewUrl()` in `apps/admin/src/lib/releases.ts`). This part builds
that page. It draws the draft's pricing section with the same component and the same rules as the home page, so
the team sees exactly what Publish would put there.

The token is after the `#`. A browser never sends that part of an address to a server, so the token lands in no
access log: not the CDN's, not Caddy's, not the website's. The page itself is the same for everyone and holds no
prices. Its script reads the token and posts it to the website's own server, which asks the API and sends back the
section (decision 5).

My own decisions in this part are 103 to 107.

### Asking the API for the draft

```ts
import {
  type ErrorCode,
  type PublicPlanCatalog,
  problemSchema,
  publicPlanCatalogSchema,
  routes,
} from '@omnivo/contracts';

// Step 23c (decision 5): how the preview page's server asks the API for the draft. Unlike the
// plan reader (plan-reader.ts), it keeps nothing: a draft is one person's work in progress, and an
// answer for one token must never be shown for another, nor after its link has ended.

export type PreviewRead =
  // The draft, as the pricing section would show it once published
  | { state: 'draft'; catalog: PublicPlanCatalog }
  // The link is wrong, ended or deleted. The API does not say which, on purpose
  | { state: 'ended' }
  // The API could not answer: worth a "Try again", unlike an ended link
  | { state: 'failed' };

export interface PreviewReader {
  read(token: string): Promise<PreviewRead>;
}

export interface PreviewReaderOptions {
  apiUrl: string;
  // Longer than the home page's 3 seconds: here a person from the team waits for the answer, and
  // there is no kept answer to fall back on, so a slow answer beats an error
  timeoutMs?: number;
  // For the tests
  fetch?: typeof fetch;
  warn?: (message: string) => void;
}

// The one answer that means "this link does not work". Any other 404 (a wrong API_URL that reaches
// some other server, a route renamed in the API) is a failure: telling the team their link ended
// would send them to make new links that fail the same way
const ENDED: ErrorCode = 'plan_preview_invalid';

export function createPreviewReader({
  apiUrl,
  timeoutMs = 5_000,
  fetch: send = fetch,
  warn = (message) => {
    console.warn(message);
  },
}: PreviewReaderOptions): PreviewReader {
  const { method, path } = routes.publicPlans.preview;

  return {
    async read(token) {
      let response: Response;
      try {
        // The token goes in the body, never in the address: the API's access log keeps addresses
        response = await send(`${apiUrl}${path}`, {
          method,
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body: JSON.stringify({ token }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        // The log line names the route, never the token: a log is read by more people than the
        // console's Publish page
        warn(`[preview] ${method} ${path} got no answer: ${String(error)}`);
        return { state: 'failed' };
      }
      const body: unknown = await response.json().catch(() => null);
      if (response.status === 404 && problemSchema.safeParse(body).data?.code === ENDED) {
        return { state: 'ended' };
      }
      if (response.status !== 200) {
        warn(`[preview] ${method} ${path} answered ${String(response.status)}`);
        return { state: 'failed' };
      }
      const parsed = publicPlanCatalogSchema.safeParse(body);
      if (!parsed.success) {
        warn(`[preview] ${method} ${path} answered a body that breaks the contract`);
        return { state: 'failed' };
      }
      // The mirror of the plan reader's check: an answer that is not a preview is a release, and a
      // page that says "draft" over the published prices would make the team think the draft is
      // already out
      if (!parsed.data.preview) {
        warn(`[preview] ${method} ${path} answered a release, not a preview`);
        return { state: 'failed' };
      }
      return { state: 'draft', catalog: parsed.data };
    },
  };
}
```

The preview's own reader, beside part 2's plan reader. It looks alike, but four things differ on purpose:

- **It keeps nothing (decision 103).** The plan reader keeps the last good answer to fall back on. A draft is the
  team's work in progress, and the answer belongs to one token: a kept draft could be shown for another token, or
  after its link has ended. So there is no fallback. When the API fails, the page says so and offers "Try again".
- **The token goes in a POST body.** `routes.publicPlans.preview` is `POST /public/v1/plans/preview` with
  `{ token }`, from 23a, for the same reason as the `#`: the API's access log keeps addresses, not bodies. The
  reader takes the method and the path from the contract, so a route renamed in the API is a type error here.
- **Three answers, not two.** `draft`, `ended` and `failed`. An ended link and an API that is down need
  different words and different actions (a new link from the console, or "Try again"), so they are two states.
- **`ended` means exactly one answer: 404 with the code `plan_preview_invalid` (decision 104).** The API gives
  that one answer for a token that is wrong, ended or deleted, on purpose (23a). Any other 404 is a failure. A
  wrong `API_URL` that reaches some other server, or a route renamed in the API, also answers 404. If that read as
  "your link ended", the team would make new links that fail the same way, and never learn why. The body is read
  with `problemSchema`, the API's own error shape, so a 404 with HTML or with no body is a failure too.

The other lines:

- **5 seconds, not 3.** On the home page a visitor almost never waits (the CDN answers), and there is a kept answer
  to fall back on. Here a person from the team waits, and there is nothing to fall back on, so a slow answer is
  better than an error.
- **An answer with `preview: false` is refused.** It is the mirror of part 2's check. A routing mistake that sent
  the release's answer would show the published prices under a "Preview of the draft" banner, and the team would
  think their draft was already out.
- **The log lines name the route, never the token.** A server's log is read by more people than the console's
  Publish page, and a log is kept far longer than 15 minutes. An ended link writes no log line at all: it is the
  normal end of every preview, not a problem.

```diff
@@ -2,11 +2,15 @@ import { API_URL, APP_URL } from 'astro:env/server';
 
 import { websiteConfigOf } from './config';
 import { createPlanReader } from './plan-reader';
+import { createPreviewReader } from './preview-reader';
 
 // Step 23c: the website server's one config and one plan reader, made when the first page imports
 // this file. One reader per process, because it keeps the last good answer (plan-reader.ts). Only
-// the pages import this file: the unit tests use config.ts and plan-reader.ts, which do not need
+// the pages import this file: the unit tests use config.ts and the readers, which do not need
 // Astro's env module.
 export const config = websiteConfigOf(APP_URL, API_URL);
 
 export const plans = createPlanReader({ apiUrl: config.apiUrl });
+
+// Part 3: the preview page's reader. It keeps nothing, so one per process is only for tidiness
+export const previews = createPreviewReader({ apiUrl: config.apiUrl });
```

One preview reader per process, made with the same `config.apiUrl`. It keeps nothing, so one reader per process is
only for tidiness, not a rule like the plan reader's.

### The draft's answer

```
---
// Step 23c (decision 5): the preview page's script posts the link's token here and gets back the
// pricing section drawn from the draft, or a block that says why not. A partial page: no <html>,
// no <head>, no Astro scripts, only the section, so the script can put the answer straight into
// its page. The section is the home page's own component, drawn by the same rules
// (src/data/pricing.ts), so the preview shows exactly what Publish would put there.
import { Alert02Icon, LinkBackwardIcon, ViewOffSlashIcon } from '@hugeicons/core-free-icons';
import { PLAN_PREVIEW_MINUTES, planPreviewInputSchema } from '@omnivo/contracts';

import PreviewState from '../../../components/PreviewState.astro';
import Pricing from '../../../components/Pricing.astro';
import { isEmpty, pricingView } from '../../../data/pricing';
import type { PreviewRead } from '../../../server/preview-reader';
import { config, previews } from '../../../server/site';

export const partial = true;

// The draft belongs to nobody outside the team: no copy anywhere (the CDN, the browser) and no
// search engine, whatever the answer
const headers = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };

// Only the page's script asks, and it posts. A GET (someone opening the address) gets nothing to
// keep: the token never travels in an address
if (Astro.request.method !== 'POST') {
  return new Response(null, { status: 405, headers: { ...headers, allow: 'POST' } });
}
// JSON only. A plain HTML form cannot send JSON, so no other site can post here from its own
// page, and Astro's origin check (which looks only at the kinds of body a form can send) has
// nothing to refuse
const contentType = Astro.request.headers.get('content-type') ?? '';
if (!contentType.toLowerCase().startsWith('application/json')) {
  return new Response(null, { status: 415, headers });
}

// A body that is not JSON, too large (over the adapter's 8 KB) or without a token of the right
// length (an address opened with no "#" part) is an ended link. The API is not asked: it would
// refuse the same token with the same rule
const body: unknown = await Astro.request.json().catch(() => null);
const input = planPreviewInputSchema.safeParse(body);
const read: PreviewRead = input.success
  ? await previews.read(input.data.token)
  : { state: 'ended' };

for (const [name, value] of Object.entries(headers)) Astro.response.headers.set(name, value);
// The status is for logs and tests; the script draws whatever HTML comes back. 404 and 502 keep
// their body: Astro replaces a page with its error page only when the body is empty. The reason
// phrase is set too, or the status line would read "404 OK"
const STATUS = {
  draft: [200, 'OK'],
  ended: [404, 'Not Found'],
  failed: [502, 'Bad Gateway'],
} as const;
[Astro.response.status, Astro.response.statusText] = STATUS[read.state];

const view = read.state === 'draft' ? pricingView(read.catalog, config.appUrl) : null;
---

{view !== null && !isEmpty(view) && <Pricing view={view} />}
{view !== null && isEmpty(view) && (
  <PreviewState
    tone="brand"
    icon={ViewOffSlashIcon}
    title="The draft has nothing for the pricing page"
    text="Every product in it is archived or hidden. In the console, turn on “Show it on the pricing page” for a plan, then reload this page."
  />
)}
{read.state === 'ended' && (
  <PreviewState
    tone="crit"
    icon={LinkBackwardIcon}
    title="This preview link no longer works"
    text={`A preview link works for ${String(PLAN_PREVIEW_MINUTES)} minutes. Open a new one with “Preview on the website” on the console’s Publish page.`}
  />
)}
{read.state === 'failed' && (
  <PreviewState
    tone="crit"
    icon={Alert02Icon}
    title="The draft could not load"
    text="The website could not get it from the API. Try again in a moment."
    retry
  />
)}
```

The page's script posts the token here. The answer is HTML: the pricing section, or a block that says why there is
none.

- **A second page, not the preview page itself (decision 105).** Astro gives one file per address, and a file is
  either a page or an endpoint. The preview page must be a normal page (it has the `<head>`, the fonts and the
  script). An endpoint (`draft.ts`) could not draw an Astro component without Astro's experimental container API.
  So the answer is its own page, at `/pricing/preview/draft`, with `export const partial = true`. A partial page
  is drawn without `<html>`, `<head>` and Astro's scripts: only the markup, ready to go into another page.
- **POST only; a GET gets 405 with `Allow: POST`.** The token never travels in an address. Someone who opens
  `/pricing/preview/draft` gets an empty answer, not a page that might be kept.
- **JSON only; anything else gets 415.** A plain HTML form cannot send JSON, so no other website can make a
  visitor's browser post here. It also settles Astro's origin check (`security.checkOrigin`, on by default for a
  server). That check looks only at the kinds of body a form can send (form data and plain text). The page's
  script posts JSON, so the check never looks at it. This matters more than it seems: without
  `security.allowedDomains`, Astro takes its own address to be `http://localhost:<port>`, so even a form post from
  the website's own page would get 403 (part 4's tests found this, decision 112). The website takes no form posts,
  so it needs no `allowedDomains` (the shop needs it for its own). In the smoke test below, a form post from
  another origin gets 403 from Astro, and one with no `Origin` gets our 415.
- **The token is checked here first, with the contract's own `planPreviewInputSchema`.** A body that is not JSON,
  is over the adapter's 8 KB limit (part 2's `bodySizeLimit`, which makes `request.json()` fail), or has a token
  of the wrong length is an ended link at once. The API would refuse the same token by the same rule, so asking it
  would only cost a call. The common case is the page opened with no `#` part: the script sends an empty token.
- **`no-store` and `noindex` on every answer**, whatever the state. A draft must never be kept by the CDN or the
  browser, and no search engine needs it.
- **The status is 200, 404 or 502**, with the reason phrase set too (without it Node writes "404 OK"). The script
  draws whatever HTML comes back. The status is for the server's log and for part 4's tests. Astro replaces a page
  with its error page only when the answer has no body, so a 404 here keeps its block.
- **The section is `Pricing.astro`, from `pricingView()`**, exactly as `index.astro` draws it, with the same
  app address in the buttons. The preview shows what Publish would put on the home page, not a copy that could
  drift.
- **An empty draft** (every product archived or hidden from the pricing page) gets its own block in `brand`,
  not `crit`: nothing failed. It names the console's checkbox, "Show it on the pricing page".

```
---
// Step 23c: what the preview page shows in place of the pricing section, as the app's empty state:
// a 40px icon tile, a title, one line that says what to do, and "Try again" when trying again can
// help. The draft's answer (pages/pricing/preview/draft.astro) and the page's own script
// (pages/pricing/preview.astro) both draw it, so every state looks the same.
import type { IconData } from '../scripts/icons';
import Icon from './Icon.astro';

interface Props {
  // crit: something failed or ended, and the person must act. brand: nothing failed
  tone: 'brand' | 'crit';
  icon: IconData;
  title: string;
  text: string;
  retry?: boolean;
}

const { tone, icon, title, text, retry = false } = Astro.props;
---

{/* The page's script puts this block on the page after it loads, and a block added that way is
    read out only when it is a live region: alert for a failure, status otherwise */}
<section class="preview-state" data-tone={tone} role={tone === 'crit' ? 'alert' : 'status'}>
  <span class="tile">
    <Icon icon={icon} size={20} />
  </span>
  <h2>{title}</h2>
  <p>{text}</p>
  {retry && (
    <button class="btn btn-secondary" type="button" data-retry>
      Try again
    </button>
  )}
</section>
```

The block drawn in place of the section, built like the app's empty state: a 40px tile, a 15px/600 title, one line
that says what to do, and "Try again" when trying again can help. Both the draft's answer and the preview page
draw it, so every state looks the same.

- **`role="alert"` or `role="status"`.** The script puts the block on the page after it has loaded. A screen
  reader reads such a block out only when it is a live region. A failure is an alert; the empty draft is a status.
- **`data-retry` on the button, not an `onclick`.** The block arrives as HTML and nothing in it runs (see the
  script below). The page listens for clicks on the slot and acts on any `[data-retry]` inside it.

### The preview page

```
---
// Step 23c (decision 5): the console's "Preview on the website" opens this page, with the link's
// token after the "#" (apps/admin/src/lib/releases.ts, previewUrl). A browser never sends that
// part of an address to a server, so the token reaches no access log, here or at the CDN. The
// page itself is the same for everyone and holds no prices: its script reads the token and posts
// it to pricing/preview/draft.astro, which answers with the draft's pricing section.
//
// No 3D book and none of the home page's sections: the team checks the prices, and the book's
// three.js would only make them wait.
import '@fontsource-variable/geist';
import '@fontsource/noto-sans-bengali/400.css';
import '@fontsource/noto-sans-bengali/500.css';
import '@fontsource/noto-sans-bengali/600.css';
import '../../styles/site.css';

import { Alert02Icon, ViewIcon } from '@hugeicons/core-free-icons';
import { PLAN_PREVIEW_MINUTES } from '@omnivo/contracts';

import Icon from '../../components/Icon.astro';
import PreviewState from '../../components/PreviewState.astro';

// The page has no prices in it, but it is still nothing to keep or to find: an old copy at the
// CDN would hide a fix to this page, and a search engine has no use for it
Astro.response.headers.set('cache-control', 'no-store');
Astro.response.headers.set('x-robots-tag', 'noindex');
---

<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="robots" content="noindex" />
    <title>Pricing preview · Omnivo</title>
    <meta name="theme-color" content="#F4F5F7" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#0A0D14" media="(prefers-color-scheme: dark)" />
  </head>
  <body>
    <header class="top">
      <div class="wrap">
        <a class="logo" href="/" aria-label="Omnivo home">
          <span class="logo-mark"></span>Omnivo
        </a>
      </div>
    </header>

    <main>
      <div class="preview-banner">
        <div class="wrap">
          <Icon icon={ViewIcon} size={17} />
          <p>
            <b>Preview of the draft.</b> Visitors still see the newest release until you publish.
            Reload to see your latest changes. The link works for {PLAN_PREVIEW_MINUTES} minutes
            after the console made it.
          </p>
        </div>
      </div>

      {/* The script fills it: first the loading line, then the answer. tabindex lets "Try again"
          move the focus here, so a keyboard user is not sent back to the top of the page */}
      <div id="preview-slot" tabindex="-1"></div>

      <noscript>
        <PreviewState
          tone="crit"
          icon={Alert02Icon}
          title="The preview needs JavaScript"
          text="The link's token is read in your browser, so that it never lands in a server's log. Turn JavaScript on for this site, then reload."
        />
      </noscript>

      <template id="preview-loading">
        <p class="preview-loading" role="status">
          Drawing the draft…
        </p>
      </template>
      {/* When the website's own server does not answer, there is no HTML to draw: the script uses
          this one. The server's answer has its own "could not load" for an API that is down */}
      <template id="preview-offline">
        <PreviewState
          tone="crit"
          icon={Alert02Icon}
          title="The draft could not load"
          text="Your browser could not reach the website. Check the connection, then try again."
          retry
        />
      </template>
    </main>

    <script>
      // The answer's HTML, or null when the website's server gave none (no connection, or an
      // answer that is not the partial, such as a proxy's error page)
      async function ask(token: string): Promise<string | null> {
        try {
          const response = await fetch('/pricing/preview/draft', {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'text/html' },
            body: JSON.stringify({ token }),
            cache: 'no-store',
          });
          const type = response.headers.get('content-type') ?? '';
          return type.startsWith('text/html') ? await response.text() : null;
        } catch {
          return null;
        }
      }

      // Takes the elements already found, so nothing below has to ask again whether they exist
      function startPreview(
        slot: HTMLElement,
        loading: HTMLTemplateElement,
        offline: HTMLTemplateElement,
      ): void {
        const show = (template: HTMLTemplateElement): void => {
          slot.replaceChildren(template.content.cloneNode(true));
        };

        // Each draw has a number. When a newer one started before this one's answer came (a new
        // link pasted into this tab), the older answer is dropped instead of drawn over it
        let latest = 0;

        const draw = async (focus: boolean): Promise<void> => {
          latest += 1;
          const mine = latest;
          show(loading);
          slot.setAttribute('aria-busy', 'true');
          // Everything after "#". The token is kept in the address on purpose: a reload draws the
          // draft again with the team's newest changes, for as long as the link works
          const html = await ask(window.location.hash.slice(1));
          if (mine !== latest) return;
          slot.removeAttribute('aria-busy');
          if (html === null) {
            show(offline);
          } else {
            // Parsed as an inert document, then moved in: nothing in it runs. The HTML is this
            // website's own, drawn by Astro, which escapes every word the team typed in the console
            const page = new DOMParser().parseFromString(html, 'text/html');
            slot.replaceChildren(...page.body.childNodes);
          }
          if (focus) slot.focus();
        };

        slot.addEventListener('click', (event) => {
          if (event.target instanceof Element && event.target.closest('[data-retry]')) {
            void draw(true);
          }
        });
        // A second preview link opened in the same tab changes only the "#" part, which loads no
        // page: without this, the tab would keep showing the old link's answer
        window.addEventListener('hashchange', () => {
          void draw(false);
        });
        void draw(false);
      }

      const slot = document.getElementById('preview-slot');
      const loading = document.getElementById('preview-loading');
      const offline = document.getElementById('preview-offline');
      if (
        slot &&
        loading instanceof HTMLTemplateElement &&
        offline instanceof HTMLTemplateElement
      ) {
        startPreview(slot, loading, offline);
      }
    </script>
  </body>
</html>
```

The page the console's link opens. On the server it is the same for everyone: a header, the banner, an empty slot
and two templates.

- **`no-store` and `noindex`, as a header and as a `<meta>`.** The page has no prices in it, but an old copy at the
  CDN would hide a fix to the page, and a search engine has no use for it. Part 5's Caddy also sends `noindex` for the
  whole site until `SITE_INDEXABLE=true`; this header stays after that.
- **No 3D book and no other sections.** The team checks prices. The book's three.js is about 140 KB gzipped and
  would only make them wait. Only the fonts the section uses are loaded (Geist and Noto Sans Bengali for the `৳`),
  not the khata's Atma and Tiro Bangla.
- **The banner** says what the page is, that visitors still see the newest release, that a reload shows the
  latest changes, and how long the link works (`PLAN_PREVIEW_MINUTES` from the contract, so the words follow the
  API's rule).
- **`<noscript>`**: without JavaScript nothing reads the token. The block says so and why, instead of an empty
  page.
- **Two `<template>`s**: the loading line, and the "could not load" block for when the website's own server does
  not answer. A template's content is not shown and not read by screen readers until the script copies it.

The script:

- **`ask()`** posts the token as JSON and returns the HTML, or `null` when no HTML came back: no connection, or an
  answer from something other than our page (a proxy's error page, a 405). `null` draws the browser's own "could
  not load" block, with "Check the connection" in its words, because the API's answer never arrived.
- **`startPreview()` takes the three elements already found.** A function declared inside the `if` would not keep
  TypeScript's narrowing (a declared function can be called before the `if` ran), and every use of `slot` would be
  "possibly null". Passing them in keeps the types plain.
- **The token stays in the address (decision 106).** The verify-email page removes its token from the address,
  because that token is used once and signs someone in. A preview token only shows a draft for 15 minutes, and
  keeping it makes the page useful: the team changes a price in the console, comes back to this tab and reloads,
  and sees the change. A `#` part is never in the `Referer` header either, so the plans' buttons do not pass it on.
- **`hashchange` draws again.** A second preview link opened in a tab that already shows one changes only the `#`
  part, and a browser loads no page for that. Without the listener the tab would keep the old link's answer.
- **Each draw has a number (`latest`).** If the team opens a new link while the old one's answer is still on its
  way, the old answer arrives second and is dropped, instead of drawing the old draft over the new one.
- **`DOMParser` and `replaceChildren`, not `innerHTML` (decision 107).** `parseFromString` makes an inert document:
  nothing in it runs and nothing is fetched until its nodes move into the page. `createContextualFragment` would
  run a `<script>` in the answer; `innerHTML` would not, but the parser makes the intent plain. The HTML is our
  own server's, drawn by Astro, which escapes every word the team typed in the console.
- **`aria-busy` while a draw runs**, and after "Try again" the focus moves to the slot (`tabindex="-1"`). The
  button that had the focus is gone with the old block, and without this a keyboard user would land at the top of
  the page.

```diff
@@ -997,6 +997,76 @@ footer nav a:hover {
   }
 }
 
+/* The preview page (pages/pricing/preview.astro): a brand-soft line under the header that says
+   what the page is, then the draft's pricing section or a state in its place */
+.preview-banner {
+  background: var(--brand-soft);
+  border-bottom: 1px solid var(--brand-line);
+  color: var(--ink-2);
+  font-size: 13.5px;
+  line-height: 1.45;
+}
+.preview-banner .wrap {
+  display: flex;
+  align-items: flex-start;
+  gap: 10px;
+  padding-block: 12px;
+}
+.preview-banner .ico {
+  margin-top: 1px;
+  color: var(--brand);
+}
+.preview-banner b {
+  color: var(--ink);
+  font-weight: 600;
+}
+/* Only the script moves the focus here (after "Try again"); a ring around the whole page would
+   say nothing */
+#preview-slot:focus {
+  outline: none;
+}
+.preview-loading {
+  padding: 96px 16px;
+  text-align: center;
+  color: var(--ink-3);
+  font-size: 13.5px;
+}
+/* The app's empty state: a 40px tile (radius 8px), a 15px/600 title, a 13.5px ink-2 line */
+.preview-state {
+  display: grid;
+  justify-items: center;
+  gap: 10px;
+  max-width: 440px;
+  margin: 0 auto;
+  padding: 96px 16px;
+  text-align: center;
+}
+.preview-state .tile {
+  display: grid;
+  place-items: center;
+  width: 40px;
+  height: 40px;
+  border-radius: 8px;
+  background: var(--brand-soft);
+  color: var(--brand);
+}
+.preview-state[data-tone='crit'] .tile {
+  background: var(--crit-bg);
+  color: var(--crit);
+}
+.preview-state h2 {
+  font-size: 15px;
+  line-height: 1.4;
+}
+.preview-state p {
+  color: var(--ink-2);
+  font-size: 13.5px;
+  line-height: 1.45;
+}
+.preview-state .btn {
+  margin-top: 6px;
+}
+
 /* Without the book (no WebGL, Save-Data, or it failed): no empty half screens, no counter */
 .no-stage #stage,
 .no-stage .counter {
```

The banner is a `brand-soft` band with a `brand-line` rule under it, 13.5px `ink-2` text and a 17px `brand` icon.
The state block is the app's empty state: a 40px tile (radius 8px), `brand-soft`/`brand`, or `crit-bg`/`crit` for
`tone="crit"`. The slot has no focus ring: only the script focuses it, and a ring around the whole page would say
nothing.

### Tests

```ts
import type { PublicPlanCatalog } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { createPreviewReader } from './preview-reader';

const API = 'http://api:3000';
const TOKEN = 'k3J9xQ2mT8vR5nW1pL7cY4hD6fB0aZsEuGiOoNqXwVt';

function draft(preview: boolean): PublicPlanCatalog {
  return {
    release: null,
    publishedAt: null,
    preview,
    products: [
      {
        code: 'starter',
        type: 'plan',
        name: { en: 'Starter', bn: null },
        audience: { en: 'For a shop', bn: null },
        bullets: [],
        badge: null,
        highlight: false,
        contactSales: false,
        prices: [
          {
            id: '00000000-0000-4000-8000-000000000001',
            interval: 'month',
            currency: 'BDT',
            amount: '1800.00',
          },
        ],
      },
    ],
  };
}

// The API's problem body, as its filter sends it
function problem(status: number, code: string) {
  return { title: 'Not Found', status, detail: 'The preview link is not valid any more.', code };
}

interface Asked {
  url: string;
  method: string | undefined;
  body: unknown;
}

// One answer per reader. null = nothing answers (fetch throws)
function reader(answer: { status: number; body: unknown } | null) {
  const asked: Asked[] = [];
  const warnings: string[] = [];
  const previews = createPreviewReader({
    apiUrl: API,
    fetch: (input, init) => {
      if (typeof input !== 'string') throw new Error('the reader asked with a Request or a URL');
      const sent = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
      asked.push({ url: input, method: init?.method, body: sent });
      if (answer === null) return Promise.reject(new Error('fetch failed'));
      return Promise.resolve(
        new Response(JSON.stringify(answer.body), {
          status: answer.status,
          headers: { 'content-type': 'application/json' },
        }),
      );
    },
    warn: (message) => warnings.push(message),
  });
  return { previews, asked, warnings };
}

describe('createPreviewReader', () => {
  it('posts the token in the body, never in the address', async () => {
    const { previews, asked } = reader({ status: 200, body: draft(true) });
    expect(await previews.read(TOKEN)).toEqual({ state: 'draft', catalog: draft(true) });
    expect(asked).toEqual([
      { url: `${API}/public/v1/plans/preview`, method: 'POST', body: { token: TOKEN } },
    ]);
  });

  it('reads the API’s "not valid any more" as an ended link, quietly', async () => {
    const { previews, warnings } = reader({
      status: 404,
      body: problem(404, 'plan_preview_invalid'),
    });
    expect(await previews.read(TOKEN)).toEqual({ state: 'ended' });
    // An ended link is the normal end of a preview, not something for the server's log
    expect(warnings).toEqual([]);
  });

  it('reads any other 404 as a failure, not as an ended link', async () => {
    // A wrong API_URL that reaches some other server, or a route renamed in the API
    const { previews, warnings } = reader({ status: 404, body: problem(404, 'not_found') });
    expect(await previews.read(TOKEN)).toEqual({ state: 'failed' });
    expect(warnings).toEqual(['[preview] POST /public/v1/plans/preview answered 404']);
  });

  it('fails, and logs why without the token, on each kind of failure', async () => {
    const cases = [
      { answer: null, line: 'got no answer: Error: fetch failed' },
      { answer: { status: 503, body: {} }, line: 'answered 503' },
      {
        answer: { status: 200, body: { release: 'one' } },
        line: 'answered a body that breaks the contract',
      },
      { answer: { status: 200, body: draft(false) }, line: 'answered a release, not a preview' },
    ];
    for (const { answer, line } of cases) {
      const { previews, warnings } = reader(answer);
      expect(await previews.read(TOKEN)).toEqual({ state: 'failed' });
      expect(warnings).toEqual([`[preview] POST /public/v1/plans/preview ${line}`]);
      expect(warnings.join('\n')).not.toContain(TOKEN);
    }
  });

  it('keeps nothing: an ended link after a good answer stays ended', async () => {
    // Two readers would hide the point, so one fetch answers both calls in turn
    const answers = [
      { status: 200, body: draft(true) },
      { status: 404, body: problem(404, 'plan_preview_invalid') },
    ];
    const previews = createPreviewReader({
      apiUrl: API,
      fetch: () => {
        const answer = answers.shift();
        if (answer === undefined) throw new Error('the test asked once too often');
        return Promise.resolve(
          new Response(JSON.stringify(answer.body), { status: answer.status }),
        );
      },
      warn: () => undefined,
    });
    expect((await previews.read(TOKEN)).state).toBe('draft');
    expect(await previews.read(TOKEN)).toEqual({ state: 'ended' });
  });
});
```

The fake `fetch` records what the reader sent, so the first test checks that the token is in the POST body and not
in the address. Then: the API's "not valid any more" is an ended link with no log line; any other 404 is a
failure; each kind of failure is `failed` with its own log line, and no log line holds the token; and a good answer
is not kept for the next call. The page and its script are tested in a browser in part 4.

### Checks for part 3

```bash
pnpm --filter @omnivo/website typecheck
pnpm --filter @omnivo/website test
pnpm --filter @omnivo/website build
pnpm --filter @omnivo/website exec astro sync && pnpm exec eslint apps/website
pnpm exec prettier --check apps/website
```

Then run the built server against a fake API that answers `POST /public/v1/plans/preview` by the token's first
word (a draft, 404 `plan_preview_invalid`, 503, an empty draft, a release), and check with `curl`:

- `/pricing/preview`: 200, `no-store`, `x-robots-tag: noindex`, and no `৳` anywhere in it;
- the draft's answer for each token: 200 with the draft's prices; 404 "This preview link no longer works"; 502
  "The draft could not load" for 503 and for a release; 200 "The draft has nothing for the pricing page"; every one
  `no-store` and `noindex`;
- a short token, a body that is not JSON and a 20 KB body: 404 ended, and the fake API is never asked;
- a GET: 405 with `Allow: POST`; a form post from another origin: 403 (Astro); a form post with no `Origin`: 415;
- the home page still answers `s-maxage=300`.

And in Chromium, at 1440 px and 390 px: the draft's section draws, the `#` part stays in the address, the Yearly
switch works in the drawn section, the page never scrolls sideways, and a new link in the same tab (`hashchange`)
draws the ended block in its place. With the API down, "Try again" draws again and leaves the focus on the slot;
with the website's server unreachable (the request aborted), the browser's own "could not load" block shows. A slow
answer (2.5 s) overtaken by a newer link does not draw over it. Without JavaScript, the `<noscript>` block shows.

Broken on purpose, to see that the tests notice:

- Without the `preview` check, "fails, and logs why without the token" fails: a release becomes a draft.
- With any 404 read as ended, "reads any other 404 as a failure" fails.

<!-- END PART 23c.3 -->

<!-- PART 23c.4 -->

## Part 4: The website in a browser

Parts 2 and 3 have unit tests for their rules (the plan reader, the preview reader, the pricing view). What only a
browser can show is still untested: that the home page draws the section from the API's answer, hides it when there
is nothing to show, sends the right `Cache-Control`, and that the preview page's script reads the token, posts it,
draws the answer, retries and drops an overtaken answer. This part adds the website's first Playwright suite, built
like the shop's (`apps/shop/e2e/`): the built server, Chromium at 1440 px and at 390 px, no screenshot diffs, and a
check that the page never scrolls sideways. It also adds its CI step.

The website needs an API to talk to. The real one would need Postgres, Redis and a published release. A small fake
API answers the two routes the website calls, from memory, with the contract's types.

My own decisions in this part are 108 to 112.

### The packages

```diff
@@ -8,8 +8,9 @@
     "build": "astro check && astro build",
     "preview": "astro preview --port 4341",
     "start": "node dist/server/entry.mjs",
-    "typecheck": "astro check",
-    "test": "vitest run"
+    "typecheck": "astro check && tsc --noEmit -p e2e",
+    "test": "vitest run",
+    "test:e2e": "playwright test --config e2e/playwright.config.ts"
   },
   "dependencies": {
     "@astrojs/node": "~11.1.11",
@@ -28,6 +29,7 @@
   "devDependencies": {
     "@astrojs/check": "^0.9.12",
     "@omnivo/config": "workspace:*",
+    "@playwright/test": "^1.63.0",
     "@types/node": "^26.6.2",
     "@types/three": "^0.187.0",
     "typescript": "^6.0.3",
```

- **`test:e2e`** runs Playwright with the config in `e2e/`, like the shop and the Admin console. The root's
  `pnpm test:e2e` (turbo) now runs it too; CI runs it in its own step (below).
- **`typecheck` also checks `e2e/`** with its own `tsconfig.json`. `astro check` reads only the website's
  `tsconfig.json`, whose `include` is `src/**`, so without the second command a type error in a test would only
  show when Playwright runs it.
- **`@playwright/test` `^1.63.0`**, the version the shop and the app already use. The lockfile keeps one copy for
  all of them, so CI's one `playwright install chromium` serves this suite too. `pnpm install` updates the lockfile.

### Where the servers are

```ts
// Step 23c.4: the addresses of the website's browser tests. The config starts the servers on them,
// the global setup starts the fake API, and the tests open the pages.

// The website reads the API on every page and keeps nothing fresh (src/server/plan-reader.ts), so
// what a page shows depends only on what the API answers. Each case gets its own website server,
// pointed at its own folder of one fake API (API_URL keeps a path, src/server/config.ts). A test
// never switches a shared fake from one answer to another, so the tests can run in parallel
// without one test's switch landing in another test's page.
export const SCENARIOS = {
  // The newest release has plans and an add-on
  release: 4351,
  // Nothing published yet: the API answers `release: null` and no products
  unpublished: 4352,
  // The API answers 503 to every page, and the server has never had a good answer to keep
  down: 4353,
} as const;
export type Scenario = keyof typeof SCENARIOS;

// Its own ports: the website's `pnpm dev` (4341), the shop's tests (4331) and the ERP app's and
// the console's tests (4173, 4174) can all run at the same time as these
export const API_PORT = 4350;

export function siteUrl(scenario: Scenario): string {
  return `http://127.0.0.1:${String(SCENARIOS[scenario])}`;
}

// The app's address the website writes into its links. The tests read the links and never follow
// them, so a name that resolves nowhere (.test is reserved for that) is enough
export const APP_URL = 'https://app.omnivo.test';
```

**One website server per scenario (decision 108).** The website keeps nothing fresh: it asks the API every time it
draws a page (part 2). So what a page shows depends only on what the API answers at that moment. A single server with
a fake that tests switch ("now answer nothing published") would not work: the tests run in parallel, on two screen
sizes, and one test's switch would land in another test's page. Instead there are three servers of the same build,
and each one's `API_URL` points at its own folder of one fake API:

- `release` (port 4351): the newest release has four plans and an add-on;
- `unpublished` (4352): the API answers `release: null` and no products, as before the first Publish;
- `down` (4353): the API answers 503 to every page, and the server never had a good answer to keep.

This uses part 2's own rule that `API_URL` may have a path (`websiteConfigOf` keeps it, for an API behind a proxy at
`/api`). So the test servers run the real config code, with no switch or test hook in the website itself.

The ports are new and close to the website's own `pnpm dev` (4341). The shop's tests (4331) and the app's and the
console's (4173, 4174) use others, so every suite can run at once.

`APP_URL` is `https://app.omnivo.test`. The tests read the links the website writes and never follow them, and
`.test` is a name that is reserved to resolve nowhere.

### The fake API

```ts
import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import {
  type ErrorCode,
  type PlanInterval,
  type PublicPlan,
  type PublicPlanCatalog,
  routes,
} from '@omnivo/contracts';

import { SCENARIOS, type Scenario } from './sites.js';

// Step 23c.4: the two API routes the website's server calls, answered from memory. The global
// setup starts it once for every test (global-setup.ts). It answers only what the website asks,
// with the contract's own types, so a change to the contract that the website must follow breaks
// the type check here too.

const price = (interval: PlanInterval, amount: string): PublicPlan['prices'][number] => ({
  id: randomUUID(),
  interval,
  currency: 'BDT',
  amount,
});
const en = (text: string): PublicPlan['name'] => ({ en: text, bn: null });

function plan(code: string, fields: Partial<PublicPlan>): PublicPlan {
  return {
    code,
    type: 'plan',
    name: en(code),
    audience: en(''),
    bullets: [],
    badge: null,
    highlight: false,
    contactSales: false,
    prices: [],
    ...fields,
  };
}

// The newest release. Each product is there for a rule of src/data/pricing.ts that a visitor can
// see: a ৳0 plan ("Start free"), two plans whose year saves exactly 2 months (the switch's pill),
// a highlighted plan with a badge, a "Talk to us" plan, and an add-on in the list under the cards
const products: PublicPlan[] = [
  plan('free', {
    name: en('Free'),
    audience: en('To try Omnivo with one person'),
    bullets: [en('1 user')],
    prices: [price('month', '0.00')],
  }),
  plan('starter', {
    name: en('Starter'),
    audience: en('For a shop or a small trader'),
    bullets: [en('Up to 5 users'), en('POS counter')],
    prices: [price('month', '1500.00'), price('year', '15000.00')],
  }),
  plan('growth', {
    name: en('Growth'),
    audience: en('For a distributor with depots'),
    bullets: [en('Up to 25 users')],
    badge: en('Most popular'),
    highlight: true,
    prices: [price('month', '4500.00'), price('year', '45000.00')],
  }),
  plan('enterprise', {
    name: en('Enterprise'),
    audience: en('For a factory with many branches'),
    contactSales: true,
  }),
  plan('shop_addon', {
    type: 'addon',
    name: en('Online shop'),
    audience: en('Your own shop at your own address'),
    bullets: [en('Steadfast booking')],
    prices: [price('month', '800.00'), price('year', '8000.00')],
  }),
];

const release: PublicPlanCatalog = {
  release: 2,
  publishedAt: '2026-11-30T06:00:00.000Z',
  preview: false,
  products,
};
const unpublished: PublicPlanCatalog = {
  release: null,
  publishedAt: null,
  preview: false,
  products: [],
};

// A draft: the release with Starter renamed and priced again, so a test can tell the two apart
function draftWith(starterName: string): PublicPlanCatalog {
  return {
    release: null,
    publishedAt: null,
    preview: true,
    products: products.map((product) =>
      product.code === 'starter'
        ? {
            ...product,
            name: en(starterName),
            prices: [price('month', '1800.00'), price('year', '18000.00')],
          }
        : product,
    ),
  };
}

// The names the tests look for
export const DRAFT_STARTER = 'Starter (draft)';
export const OTHER_STARTER = 'Starter (other draft)';
export const SLOW_STARTER = 'Starter (slow draft)';
// How long a "slow" preview waits: long enough for a test to open another link first, short of
// the preview reader's 5 seconds (src/server/preview-reader.ts), so it still answers
export const SLOW_MS = 2_000;

// The preview's answer is picked by the token's first word (helpers.ts, previewHash). A token is
// otherwise random, so tests never share one: the "flaky" word's memory is per token
export const PREVIEW_WORDS = ['draft', 'other', 'slow', 'empty', 'ended', 'down', 'flaky'] as const;
export type PreviewWord = (typeof PREVIEW_WORDS)[number];

const ENDED: ErrorCode = 'plan_preview_invalid';

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let text = '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => {
      text += chunk;
    });
    request.on('end', () => {
      resolve(text);
    });
    request.on('error', reject);
  });
}

function wordOf(body: string): string {
  const parsed: unknown = JSON.parse(body);
  if (typeof parsed !== 'object' || parsed === null || !('token' in parsed)) return '';
  return typeof parsed.token === 'string' ? (parsed.token.split('-')[0] ?? '') : '';
}

function isScenario(name: string): name is Scenario {
  return Object.hasOwn(SCENARIOS, name);
}

export function startFakeApi(port: number): Promise<Server> {
  // The "flaky" tokens already asked once: the first ask fails, every later one gets the draft
  const asked = new Set<string>();

  async function preview(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readBody(request);
    const word = wordOf(body);
    switch (word) {
      case 'draft':
        send(response, 200, draftWith(DRAFT_STARTER));
        return;
      case 'other':
        send(response, 200, draftWith(OTHER_STARTER));
        return;
      case 'slow':
        setTimeout(() => {
          send(response, 200, draftWith(SLOW_STARTER));
        }, SLOW_MS);
        return;
      case 'empty':
        send(response, 200, { ...draftWith(DRAFT_STARTER), products: [] });
        return;
      case 'ended':
        // The API's own answer for a wrong, ended or deleted link (a problem with this one code)
        send(response, 404, { title: 'Not Found', status: 404, detail: 'ended', code: ENDED });
        return;
      case 'flaky':
        if (!asked.has(body)) {
          asked.add(body);
          send(response, 503, {});
          return;
        }
        send(response, 200, draftWith(DRAFT_STARTER));
        return;
      default:
        send(response, 503, {});
    }
  }

  const server = createServer((request, response) => {
    // "/release/public/v1/plans": the first folder is the scenario, the rest the API's own route
    const [, scenario = '', ...rest] = (request.url ?? '').split('/');
    const path = `/${rest.join('/')}`;
    if (!isScenario(scenario)) {
      send(response, 404, {});
      return;
    }
    if (
      request.method === routes.publicPlans.preview.method &&
      path === routes.publicPlans.preview.path
    ) {
      preview(request, response).catch(() => {
        send(response, 400, {});
      });
      return;
    }
    if (request.method === 'GET' && path === routes.publicPlans.plans.path) {
      if (scenario === 'down') send(response, 503, {});
      else send(response, 200, scenario === 'release' ? release : unpublished);
      return;
    }
    send(response, 404, {});
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      resolve(server);
    });
  });
}
```

- **The contract's types and routes.** The products are `PublicPlan`s and the answers `PublicPlanCatalog`s, and
  the paths and the method come from `routes.publicPlans`. If 23a's contract changes in a way the website must
  follow (a field renamed, a route moved), this file stops type-checking, instead of the fake quietly answering
  the old shape while the real API answers the new one. Only types and `routes` are imported, nothing that runs a
  database.
- **`plan()`** fills the fields a product needs with plain defaults, so each product below lists only what it is
  there to show.
- **Each product is there for a rule of `src/data/pricing.ts` a visitor can see:** a ৳0 plan ("Start free", and
  "Start free." in the intro), two plans whose year saves exactly 2 months (so the Yearly switch shows "2 months
  free" and no card repeats it, decision 7), a highlighted plan with a badge, a "Talk to us" plan ("Custom" and the
  mail link), and an add-on, which goes into the list under the cards. The add-on's year (৳8,000) is not a whole
  number of taka per month (৳666.67), so a test sees the rounding to ৳667.
- **`draftWith()`** is the release with Starter renamed and priced again. The draft's name in the page tells a test
  that the preview drew the draft, not the release.
- **The preview's answer is picked by the token's first word (decision 110):** `draft` and `other` (two different
  drafts), `slow` (a draft after 2 seconds), `empty` (a draft with no products), `ended` (the API's real answer for
  an ended link: 404 with `plan_preview_invalid`), `down` (503), and `flaky`. The rest of a token is random
  (`previewHash()` in `helpers.ts`), so two tests, two screen sizes or a retry never share a token.
- **`flaky` fails the first time a token is asked, and answers the draft every time after.** That is how a test
  sees "Try again" work: the first draw fails, the second one succeeds. The memory is a `Set` of the bodies already
  seen, so it is per token, and parallel tests do not touch each other's.
- **`SLOW_MS` is 2 seconds:** long enough for a test to open a second link before the first one's answer comes,
  and shorter than the preview reader's 5-second timeout, so the slow answer does arrive (late), which is what the
  test needs.
- **The first folder of the address is the scenario.** `/release/public/v1/plans` answers the release,
  `/unpublished/…` nothing published, `/down/…` a 503. Anything else is a 404, so a wrong `API_URL` in the config
  shows up as a failed test, not as a page that happens to look right. The preview route answers under every folder;
  the tests use the `release` server for it.
- **The default of the preview's `switch` is a 503**, so a word the switch does not know fails loudly as "could
  not load" instead of drawing something.

### Running the fake API

```ts
import { startFakeApi } from './fake-api.js';
import { API_PORT } from './sites.js';

// Step 23c.4: the fake API runs inside Playwright's own process for the whole run. Playwright
// starts the website servers first (webServer), then this; that order is fine, because a website
// server asks the API only when it draws a page, and the first page is opened after this returns.
// The function it returns is the teardown.
export default async function globalSetup(): Promise<() => Promise<void>> {
  const server = await startFakeApi(API_PORT);
  return () =>
    new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
      // The website servers' fetch keeps its connections open for the next page. close() waits
      // for them to end by themselves, which would hold the run open for seconds after the last
      // test. They carry no work at this point
      server.closeAllConnections();
    });
}
```

**The fake API runs inside Playwright's own process (decision 109)**, started by the global setup, not as one more
`webServer`. A `webServer` is a separate command, and running a TypeScript file that imports `./sites.js` would need
a TypeScript runner the website does not have (Node's own type stripping does not map `.js` imports to `.ts`
files). Playwright already loads TypeScript for its config and setup files, so the global setup can import the
fake as it is.

- **The order is fine.** Playwright starts the `webServer`s first and the global setup after them. A website
  server needs the API only when it draws a page, and Playwright waits for each server on `/health`, which never
  asks the API (part 2). The first page is opened after the global setup has returned.
- **The function it returns is the teardown.** It closes the server. `closeAllConnections()` is needed because
  the website servers' `fetch` keeps its connections open for the next page, and `close()` alone waits for those
  to end by themselves, which holds the run open for seconds after the last test.

```ts
import { randomUUID } from 'node:crypto';

import { expect, type Page } from '@playwright/test';

import type { PreviewWord } from './fake-api.js';

// Like the shop's: the page never scrolls sideways at any width. A block that is too wide shows up
// as the page being wider than the screen
export async function expectNoSideScroll(page: Page): Promise<void> {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra, 'the page is wider than the screen').toBe(0);
}

// A preview link's "#" part, as the console makes it: a token of its own for every test. The
// fake API answers by the first word (fake-api.ts); the random rest keeps two tests, and a retry,
// from ever sharing a token. Longer than planPreviewTokenSchema's 20 characters, so the website's
// server asks the API instead of calling the link ended by itself
export function previewHash(word: PreviewWord): string {
  return `#${word}-${randomUUID()}`;
}
```

- **`expectNoSideScroll()`** is the shop's check: the page is never wider than the screen.
- **`previewHash()`** makes a link's `#` part as the console does, with the fake's word first. A UUID makes it
  longer than `planPreviewTokenSchema`'s 20 characters. A shorter token would be called ended by the website's own
  server without asking the API (part 3), and the test would not reach the fake at all.

### The config

```ts
import { defineConfig, devices } from '@playwright/test';

import { API_PORT, APP_URL, SCENARIOS, type Scenario, siteUrl } from './sites.js';

// Step 23c.4: the website's own Playwright tests, on its built server, like the shop's. One build,
// three servers of it (sites.ts), and a fake API in this process (global-setup.ts).

// One website server for one scenario. Its API_URL is the scenario's folder of the fake API
function site(scenario: Scenario, command: string) {
  return {
    command,
    cwd: '..',
    env: {
      HOST: '127.0.0.1',
      PORT: String(SCENARIOS[scenario]),
      APP_URL,
      API_URL: `http://127.0.0.1:${String(API_PORT)}/${scenario}`,
    },
    // /health never asks the API (src/pages/health.ts), so a server counts as up before the fake
    // API is: Playwright starts the web servers first and the global setup after them
    url: `${siteUrl(scenario)}/health`,
    // Room for the build on a slow CI runner: it takes a few seconds on a laptop
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  };
}

export default defineConfig({
  testDir: '.',
  // *.e2e.ts, like the shop and the ERP app: Vitest takes *.spec.ts (src only, vitest.config.ts)
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  // A test.only left in by mistake would quietly make the CI run small
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  globalSetup: './global-setup.ts',
  use: {
    // The release's server: the scenario most tests need. The others are opened by full address
    baseURL: siteUrl('release'),
    // On a failure, the whole record (DOM, network, screenshots): `pnpm exec playwright show-trace`
    trace: 'retain-on-failure',
  },
  // A desktop, and a 390px phone, where the plan cards stack and the header's nav goes
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  // The built server, as the stack runs it (`node dist/server/entry.mjs`), not `astro dev`, which
  // adds its own toolbar and scripts to every page. `astro build` without `astro check`: the type
  // check is its own CI step. Playwright starts the servers one after the other, in this order, and
  // waits for each to answer, so the two later ones start from the build the first one made
  webServer: [
    site('release', 'pnpm exec astro build && node dist/server/entry.mjs'),
    site('unpublished', 'node dist/server/entry.mjs'),
    site('down', 'node dist/server/entry.mjs'),
  ],
});
```

- **`site()`** describes one server: the scenario's port, `APP_URL`, and `API_URL` at the scenario's folder.
- **The first server's command builds, the other two only start.** Playwright starts the `webServer`s one after
  the other, in the order of the list, and waits for each one's `url` before the next. So the two later servers
  start from the build the first one just made, never from an older `dist/` left on the disk. This is Playwright's
  own task order (its runner sets up the web servers as tasks in a row); a test that ran against an old build would
  show up as tests that do not match the code.
- **The built server, not `astro dev`,** as in the shop: `astro dev` adds its own toolbar and scripts to every
  page. `astro build` without `astro check`, because the type check is its own CI step.
- **`url` is `/health`** of each server, so a server counts as up without the API (see the global setup).
- **`baseURL` is the release's server**, the one most tests need. Tests of the other scenarios open full addresses
  with `siteUrl()`.
- **The two projects** are the shop's: a 1440 px desktop and a 390 px Pixel 7. At 390 px the plan cards stack and
  the header's nav is hidden, which is where a too-wide block would show.
- `testMatch: '*.e2e.ts'`, `forbidOnly` and one retry on CI, and `trace: 'retain-on-failure'`, as in the other
  suites. The website's `vitest.config.ts` includes `src/**/*.spec.ts` only, so `pnpm test` never picks these up.

```json
{
  "extends": "../../../packages/config/tsconfig/base.json",
  "compilerOptions": {
    "module": "nodenext",
    "lib": ["ES2023", "DOM"],
    "types": ["node"],
    "noEmit": true
  },
  "include": ["*.ts"]
}
```

The shop's `e2e/tsconfig.json`: Node's module rules (`nodenext`, which is why the imports end in `.js`), the DOM
library for the code inside `page.evaluate()`, and Node's types for `node:http` and `node:crypto`.

### The home page

```ts
import { expect, type Page, test } from '@playwright/test';

import { expectNoSideScroll } from './helpers.js';
import { APP_URL, siteUrl } from './sites.js';

// Step 23c.4: the home page's pricing section, drawn by the website's server from what the API
// answers. Each test opens the server of its scenario (sites.ts).

const FRESH = 'public, max-age=0, s-maxage=300';

// One plan's card: the list item with the plan's name as its heading. The card's own bullets are
// list items too, but they hold no heading
function card(page: Page, name: string) {
  return page
    .locator('#pricing')
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });
}

test('the newest release draws its plans, the add-ons and a Monthly / Yearly switch', async ({
  page,
}) => {
  const response = await page.goto('/');
  // The CDN keeps the page 5 minutes; Publish clears it before then (decision 2)
  expect(response?.headers()['cache-control']).toBe(FRESH);

  const pricing = page.locator('#pricing');
  await expect(pricing.getByRole('heading', { name: 'Plans for every counter' })).toBeVisible();
  // A ৳0 plan lets the intro say so
  await expect(pricing.getByText('Start free. Move up when you add people')).toBeVisible();

  const starter = card(page, 'Starter');
  await expect(starter.getByText('৳1,500', { exact: true })).toBeVisible();
  await expect(starter.getByText('Billed monthly')).toBeVisible();
  await expect(starter.getByRole('link', { name: 'Choose Starter' })).toHaveAttribute(
    'href',
    `${APP_URL}/sign-up?plan=starter`,
  );
  await expect(card(page, 'Free').getByRole('link', { name: 'Start free' })).toHaveAttribute(
    'href',
    `${APP_URL}/sign-up?plan=free`,
  );
  const growth = card(page, 'Growth');
  await expect(growth.getByText('Most popular')).toBeVisible();
  await expect(growth.getByRole('link', { name: 'Choose Growth' })).toHaveAttribute(
    'href',
    `${APP_URL}/sign-up?plan=growth`,
  );
  // A plan with one price (or none, "Talk to us") holds the same line on both sides of the switch;
  // CSS shows one side at a time, so only the visible one is looked at
  const enterprise = card(page, 'Enterprise');
  await expect(
    enterprise.getByText('Custom', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(enterprise.getByRole('link', { name: 'Talk to us' })).toHaveAttribute(
    'href',
    /^mailto:/,
  );

  // The add-on is a row of the list under the cards, not a card
  await expect(pricing.getByRole('heading', { name: 'Modules and add-ons' })).toBeVisible();
  await expect(pricing.getByText('Online shop')).toBeVisible();
  await expect(pricing.getByText('৳800', { exact: true })).toBeVisible();

  // Yearly: a year's price per month, the year's sum under it. Both plans save exactly 2 months,
  // so the switch says it once and no card repeats it (decision 7)
  await expect(page.getByText('2 months free')).toBeVisible();
  // The radio itself is sr-only inside its label, so a visitor clicks the label's words
  await pricing.locator('label', { hasText: 'Yearly' }).click();
  await expect(page.getByRole('radio', { name: /Yearly/ })).toBeChecked();
  await expect(starter.getByText('৳1,250', { exact: true })).toBeVisible();
  await expect(starter.getByText('Billed ৳15,000 a year')).toBeVisible();
  await expect(starter.getByText('৳1,500', { exact: true })).toBeHidden();
  await expect(starter.getByText(/^Save /)).toHaveCount(0);
  // ৳8,000 a year is ৳666.67 a month, shown to the whole taka
  await expect(pricing.getByText('৳667', { exact: true })).toBeVisible();
  // A plan with a month's price only shows the same on both sides
  await expect(
    card(page, 'Free').getByText('৳0', { exact: true }).filter({ visible: true }),
  ).toBeVisible();

  await expectNoSideScroll(page);
});

test('the header and the footer link to the pricing section, and the app buttons go to the app', async ({
  page,
}) => {
  await page.goto('/');
  // Two links: the header's nav and the footer's. The header's nav is hidden on a phone, so the
  // count is of the links in the page, not of the ones on screen
  await expect(page.locator('a[href="#pricing"]')).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    `${APP_URL}/login`,
  );
  await expect(page.getByRole('link', { name: 'Start free trial' })).toHaveAttribute(
    'href',
    `${APP_URL}/sign-up`,
  );
});

test('before the first publish the page has no pricing section and no links to it', async ({
  page,
}) => {
  const response = await page.goto(`${siteUrl('unpublished')}/`);
  // The API answered, so the page is kept as long as a page with prices: a Publish clears it
  expect(response?.headers()['cache-control']).toBe(FRESH);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('#pricing')).toHaveCount(0);
  await expect(page.locator('a[href="#pricing"]')).toHaveCount(0);
  await expectNoSideScroll(page);
});

test('with the API down and nothing kept, the page still draws, without pricing, and the CDN asks again soon', async ({
  page,
}) => {
  const response = await page.goto(`${siteUrl('down')}/`);
  expect(response?.status()).toBe(200);
  // 30 seconds, not 5 minutes: the prices come back soon after the API does
  expect(response?.headers()['cache-control']).toBe('public, max-age=0, s-maxage=30');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('#pricing')).toHaveCount(0);
  await expect(page.locator('a[href="#pricing"]')).toHaveCount(0);
});

test('/health answers ok without asking the API', async ({ request }) => {
  // The API-down server: a health check that asked the API would fail here and restart a website
  // that has nothing wrong with it
  const response = await request.get(`${siteUrl('down')}/health`);
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe('ok');
  expect(response.headers()['cache-control']).toBe('no-store');
});
```

- **`card()`** finds one plan's card: the list item whose level-3 heading is the plan's name. The card's own
  bullets are list items too, but they hold no heading, so they never match.
- **The first test walks the whole section once**, as a visitor reads it: `Cache-Control` is `s-maxage=300`; the
  intro says "Start free."; Starter's monthly price, its "Billed monthly" line and its button's address
  (`${APP_URL}/sign-up?plan=starter`); "Start free" on the ৳0 plan; Growth's badge; "Custom" and a `mailto:` link
  on the "Talk to us" plan; the add-on in its own list. Then Yearly: Starter shows ৳1,250 a month and "Billed
  ৳15,000 a year", the monthly ৳1,500 is hidden, no card says "Save …" (the pill says it), the add-on shows ৳667,
  and the ৳0 plan still shows ৳0.
- **`.filter({ visible: true })` on "Custom" and "৳0".** A plan with one price (or none) holds the same line on
  both sides of the switch, and CSS shows one side at a time. Without the filter the locator matches two elements
  and Playwright refuses it as ambiguous.
- **The label is clicked, not the radio.** The radios are `sr-only` inside their labels (part 2), so Playwright's
  `check()` on the radio itself fails: its 1-pixel box sits under other elements, which take the click. A visitor
  clicks the words. The test then
  checks that the radio is checked.
- **The links to `#pricing` are counted in the page (`a[href="#pricing"]`), not by role.** The header's nav is
  hidden on a phone, and `getByRole` leaves hidden elements out, so a count by role would differ between the two
  projects for no real reason.
- **Before the first publish:** `s-maxage=300` (the API did answer, and Publish clears the page), no `#pricing` and
  no link to it. The page's `h1` is checked first, so the test knows the page drew before it says what is missing.
- **With the API down:** the page is still 200 and draws, with no pricing, and `s-maxage=30`, so the CDN asks again
  soon after the API is back.
- **`/health` is asked on the API-down server.** A health check that asked the API would fail there, and Docker
  would restart a website that has nothing wrong with it.

**What is not tested in a browser (decision 111):** the kept answer, when the API fails after it has answered once.
It needs one server whose API changes in the middle of a test, which is the shared switch decision 108 avoids. The
plan reader's unit tests (part 2) cover it: kept after a failure, `s-maxage=30`, and an older release never
replacing a newer kept one.

### The preview page

```ts
import { expect, test } from '@playwright/test';

import { DRAFT_STARTER, OTHER_STARTER, SLOW_STARTER } from './fake-api.js';
import { expectNoSideScroll, previewHash } from './helpers.js';
import { APP_URL } from './sites.js';

// Step 23c.4: the preview page (decision 5). The console opens /pricing/preview#<token>; the page's
// script posts the token to the website's own server, which asks the API and answers with the
// draft's pricing section or a block that says why not.

const PREVIEW = '/pricing/preview';
const DRAFT = '/pricing/preview/draft';

test('a working link draws the draft’s pricing section under the preview banner', async ({
  page,
}) => {
  const response = await page.goto(`${PREVIEW}${previewHash('draft')}`);
  // Never kept anywhere and never indexed, whatever the token
  expect(response?.headers()['cache-control']).toBe('no-store');
  expect(response?.headers()['x-robots-tag']).toBe('noindex');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');

  await expect(page.getByText('Preview of the draft.')).toBeVisible();
  const pricing = page.locator('#pricing');
  await expect(pricing.getByRole('heading', { name: DRAFT_STARTER })).toBeVisible();
  await expect(pricing.getByText('৳1,800', { exact: true })).toBeVisible();
  // The same component and rules as the home page: the buttons go to the app's sign-up
  await expect(pricing.getByRole('link', { name: `Choose ${DRAFT_STARTER}` })).toHaveAttribute(
    'href',
    `${APP_URL}/sign-up?plan=starter`,
  );
  // The token stays in the address, so a reload draws the newest draft (decision 106)
  expect(new URL(page.url()).hash).toMatch(/^#draft-/);
  await expectNoSideScroll(page);
});

test('an ended link says so and offers no Try again', async ({ page }) => {
  await page.goto(`${PREVIEW}${previewHash('ended')}`);
  const alert = page.getByRole('alert');
  await expect(
    alert.getByRole('heading', { name: 'This preview link no longer works' }),
  ).toBeVisible();
  // Trying the same link again cannot help: the console makes a new one
  await expect(alert.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expect(page.locator('#pricing')).toHaveCount(0);
  await expectNoSideScroll(page);
});

test('an address with no token is an ended link', async ({ page }) => {
  await page.goto(PREVIEW);
  await expect(
    page.getByRole('heading', { name: 'This preview link no longer works' }),
  ).toBeVisible();
});

test('when the API fails, Try again asks again and moves the focus to the answer', async ({
  page,
}) => {
  // "flaky": the API fails this token's first ask and answers the next
  await page.goto(`${PREVIEW}${previewHash('flaky')}`);
  const alert = page.getByRole('alert');
  await expect(alert.getByRole('heading', { name: 'The draft could not load' })).toBeVisible();
  await expect(alert.getByText('could not get it from the API')).toBeVisible();
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: DRAFT_STARTER })).toBeVisible();
  // Not back at the top of the page: the keyboard goes on from the new answer
  await expect(page.locator('#preview-slot')).toBeFocused();
});

test('when the browser cannot reach the website, the page says so and Try again works', async ({
  page,
}) => {
  // The request never leaves the browser, as with no connection
  await page.route(`**${DRAFT}`, (route) => route.abort('internetdisconnected'));
  await page.goto(`${PREVIEW}${previewHash('draft')}`);
  const alert = page.getByRole('alert');
  await expect(alert.getByText('Your browser could not reach the website')).toBeVisible();
  await page.unroute(`**${DRAFT}`);
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: DRAFT_STARTER })).toBeVisible();
});

test('a draft with nothing to show says how to put a plan on the pricing page', async ({
  page,
}) => {
  await page.goto(`${PREVIEW}${previewHash('empty')}`);
  // Nothing failed: a status, not an alert
  await expect(
    page.getByRole('status').getByRole('heading', {
      name: 'The draft has nothing for the pricing page',
    }),
  ).toBeVisible();
});

test('a second link opened in the same tab draws its own draft', async ({ page }) => {
  await page.goto(`${PREVIEW}${previewHash('ended')}`);
  await expect(
    page.getByRole('heading', { name: 'This preview link no longer works' }),
  ).toBeVisible();
  // Only the "#" part changes, so no page loads: the script draws again on hashchange
  await page.goto(`${PREVIEW}${previewHash('other')}`);
  await expect(page.getByRole('heading', { name: OTHER_STARTER })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'This preview link no longer works' }),
  ).toHaveCount(0);
});

test('an answer that comes after a newer link’s answer is dropped', async ({ page }) => {
  const slowAnswer = page.waitForResponse(
    (response) =>
      response.url().endsWith(DRAFT) && (response.request().postData() ?? '').includes('"slow-'),
  );
  await page.goto(`${PREVIEW}${previewHash('slow')}`);
  // Opened while the slow one still waits for the API
  await page.goto(`${PREVIEW}${previewHash('other')}`);
  await expect(page.getByRole('heading', { name: OTHER_STARTER })).toBeVisible();
  // The slow answer arrives after the other one was drawn, and must not be drawn over it
  await slowAnswer;
  await expect(page.getByRole('heading', { name: OTHER_STARTER })).toBeVisible();
  await expect(page.getByRole('heading', { name: SLOW_STARTER })).toHaveCount(0);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the page says the preview needs it', async ({ page }) => {
    await page.goto(`${PREVIEW}${previewHash('draft')}`);
    // toBeVisible waits for the block; a check of isVisible() right after goto can run first
    await expect(page.getByRole('heading', { name: 'The preview needs JavaScript' })).toBeVisible();
    await expect(page.locator('#pricing')).toHaveCount(0);
  });
});

// The draft route itself, without a browser: what the page's script and the logs rely on
test.describe('the draft route', () => {
  // One run is enough: a request has no screen size (the phone project is the mobile one)
  test.skip(({ isMobile }) => isMobile, 'desktop only');

  test('answers a working token with the section, an ended one with 404 and a failure with 502', async ({
    request,
  }) => {
    const ask = (word: 'draft' | 'ended' | 'down') =>
      request.post(DRAFT, { data: { token: previewHash(word).slice(1) } });

    const draft = await ask('draft');
    expect(draft.status()).toBe(200);
    expect(draft.headers()['content-type']).toMatch(/^text\/html/);
    expect(await draft.text()).toContain(DRAFT_STARTER);

    const ended = await ask('ended');
    expect(ended.status()).toBe(404);
    expect(await ended.text()).toContain('This preview link no longer works');

    const failed = await ask('down');
    expect(failed.status()).toBe(502);
    expect(await failed.text()).toContain('The draft could not load');

    for (const response of [draft, ended, failed]) {
      expect(response.headers()['cache-control']).toBe('no-store');
      expect(response.headers()['x-robots-tag']).toBe('noindex');
    }
  });

  test('takes a JSON POST only', async ({ request }) => {
    // Someone opening the address: the token never travels in one
    const get = await request.get(DRAFT);
    expect(get.status()).toBe(405);
    expect(get.headers().allow).toBe('POST');

    // A body a plain HTML form can send. Without an Origin (a tool, not a browser) Astro's origin
    // check lets it through, and the page's own rule refuses it
    const token = previewHash('draft').slice(1);
    const plain = await request.post(DRAFT, {
      headers: { 'content-type': 'text/plain' },
      data: `token=${token}`,
    });
    expect(plain.status()).toBe(415);
    // The same post from another site's page: Astro refuses it before the page runs
    const crossSite = await request.post(DRAFT, {
      headers: { 'content-type': 'text/plain', origin: 'https://elsewhere.example' },
      data: `token=${token}`,
    });
    expect(crossSite.status()).toBe(403);
  });
});
```

- **A working link:** the page is `no-store` and `noindex` (header and `<meta>`), the banner shows, the draft's
  Starter and its ৳1,800 are drawn, and its button goes to the app's sign-up, as on the home page. The `#` part is
  still in the address afterwards (decision 106).
- **An ended link** shows its block and has no "Try again": trying the same link again cannot help.
- **No token at all** (the address without `#`) is an ended link too. The script sends an empty token, and the
  website's own server calls it ended without asking the API.
- **"Try again" after the API failed** uses the `flaky` word: the first draw shows "The draft could not load",
  the click draws the draft, and the focus is on the slot (`#preview-slot`), not back at the top of the page.
- **The website's own server unreachable:** `page.route()` aborts the post with `internetdisconnected`, as when the
  connection is gone. The page shows the browser's own block ("Your browser could not reach the website"). Then the
  route is removed, and "Try again" draws the draft.
- **An empty draft** is a `status`, not an `alert`: nothing failed.
- **A second link in the same tab:** `page.goto()` to the same page with another `#` part changes only the `#`, so
  no page loads and only the `hashchange` listener can draw the new draft.
- **An overtaken answer:** the test opens a `slow` link, then at once an `other` link. The other draft is drawn
  first. The test then waits for the slow post's own answer (`waitForResponse`, picked by the word in its body) and
  checks that the slow draft was not drawn over it. Waiting for that answer, instead of for a fixed time, makes the
  test as short as the fake's delay and never flaky.
- **Without JavaScript:** the `<noscript>` block shows. `expect().toBeVisible()` waits for it; the smoke test in
  part 3 found that an immediate `isVisible()` right after `goto` can run before the block is there.
- **The draft route itself, with `request`** (no browser, so the desktop project only: `isMobile` is set by the
  Pixel 7 device). A working token gets 200 and HTML with the draft, an ended one 404 with its block, a failing API
  502 with its block, all three `no-store` and `noindex`. A GET gets 405 with `Allow: POST`.
- **A form-type post (decision 112).** With no `Origin`, as from a tool, Astro's origin check lets it through and
  the page's own rule answers 415. With another site's `Origin`, Astro answers 403 before the page runs. This test
  first tried the website's own `Origin` and expected 415, and got 403: without `security.allowedDomains`, the Node
  adapter takes the request's address to be `http://localhost:<port>`, not the `Host` the request came to, so even
  the website's own address counts as another origin for a form post. It does not touch the preview: its script
  posts JSON, which the check never looks at, and nothing in the website reads `Astro.url`. The test keeps the two
  answers that hold, and part 3's words were corrected.

### CI

```diff
@@ -61,6 +61,12 @@ jobs:
       - name: E2E (Admin console on MSW mocks)
         run: pnpm test:e2e --filter=@omnivo/admin
 
+      # Step 23c.4: the marketing website on its built server, against a fake API that runs inside
+      # Playwright's own process (apps/website/e2e), so no API, database or Docker is needed. Its own
+      # step, like the others; the same browser serves it
+      - name: E2E (website on its built server)
+        run: pnpm --filter @omnivo/website test:e2e
+
       - name: Build
         run: pnpm build
 
```

Its own step after the Admin console's, so a red run says which app broke. It needs no API, database or Docker,
and the browser the app's step installed serves it. The packages it imports (`@omnivo/contracts`,
`@omnivo/i18n`) are already built by the Lint step's `turbo run build --filter=./packages/*`, as for the shop's
step.

### Checks for part 4

```bash
pnpm install
pnpm --filter @omnivo/website typecheck
pnpm --filter @omnivo/website test
pnpm --filter @omnivo/website test:e2e
pnpm --filter @omnivo/website exec astro sync && pnpm exec eslint apps/website
pnpm exec prettier --check apps/website .github
pnpm dedupe --check
pnpm boundaries
```

`test:e2e` runs 16 tests on two projects: 30 pass and 2 are skipped (the draft route's two tests on the phone).

Broken on purpose, to see that the tests notice:

- Without the draw counter's check (`if (mine !== latest) return;` in `preview.astro`), "an answer that comes after
  a newer link's answer is dropped" fails: the slow draft is drawn over the other one.
- Without `if (focus) slot.focus();`, "when the API fails, Try again … moves the focus" fails.
- With `pageCacheControl()` giving 5 minutes to `none` too, "with the API down and nothing kept …" fails: the CDN
  would keep a page without prices for 5 minutes.

<!-- END PART 23c.4 -->

<!-- PART 23c.5 -->

## Part 5: The servers

Parts 1 to 4 run on a developer's computer. This part puts them on both stacks: the website becomes a container of
its own, the console's files go into the `web` image, Caddy learns two new kinds of host, and the deploy builds one
more image and checks three more things. Every file here is one the deploy copies or builds; nothing in this part
runs until the next push to `dev` (the demo) or `main` (production).

Read part 6's runbook before the first deploy of this part: each stack's `.env` needs `ADMIN_HOST` first, and the
console's Cloudflare Access application must exist before its tunnel host name. A deploy without them stops before
it changes anything.

### The images

```diff
@@ -1,11 +1,13 @@
 # syntax=docker/dockerfile:1.7
 
-# One Dockerfile, four images (build each with --target):
+# One Dockerfile, five images (build each with --target):
 #   api      the API and the worker (same code, a different command)
 #   migrate  runs the database migrations once per deploy, then exits
-#   web      Caddy: HTTPS in front of everything, and the app's static files
+#   web      Caddy: in front of everything, with the app's and the Admin console's static files
 #   shop     the online shop (apps/shop), an Astro Node server. It reads the mock or the API's
 #            /public/v1 (SHOP_SOURCE); staging still shows the mock (infra/staging/compose.yml)
+#   website  the marketing website (apps/website), an Astro Node server since step 23c. It draws
+#            the pricing section from the API's newest release
 # Build from the repo root: docker build -f infra/docker/Dockerfile --target api .
 
 ARG NODE_IMAGE=node:24.22.2-alpine3.24
@@ -62,15 +64,30 @@ RUN pnpm turbo run build --filter=@omnivo/shop
 RUN pnpm --filter @omnivo/shop deploy --prod /out/shop
 
 # ---------------------------------------------------------------------------------------------
-# website-build: the marketing site, plain static files. Astro writes PUBLIC_APP_URL (where "Sign
-# in" and "Start free trial" go) into the pages at build time. Its default in astro.config.ts is
-# localhost, so a build without the argument would pass and send every visitor to localhost:
-# refuse it here instead.
+# admin-build: the Admin console (apps/admin), static files like the app's. Vite writes two
+# addresses into its JavaScript, so they are build arguments of the target's web image:
+#   ADMIN_URL  the console's own address (https://admin.omnivosoft.com). The console calls the API
+#              there: Caddy passes /staff-auth/* and /admin/* on to the API (decision 9), so the
+#              calls stay behind Cloudflare Access with the page
+#   SITE_URL   the website's address, for the preview link of a draft (decision 5)
+# Both are required. The console's own defaults are a developer's localhost, so a build without
+# them would pass and give the team a console that can't sign in.
+FROM source AS admin-build
+ARG ADMIN_URL
+ARG SITE_URL
+RUN test -n "$ADMIN_URL" || (echo "ADMIN_URL build argument is required" >&2 && exit 1)
+RUN test -n "$SITE_URL" || (echo "SITE_URL build argument is required" >&2 && exit 1)
+ENV VITE_API_URL=${ADMIN_URL} \
+    VITE_WEBSITE_URL=${SITE_URL}
+RUN pnpm turbo run build --filter=@omnivo/admin
+
+# ---------------------------------------------------------------------------------------------
+# website-build: the marketing website's server, built like the shop's. Nothing that differs
+# between the stacks goes into it (decision 1): the app's and the API's addresses are read when it
+# starts (APP_URL, API_URL), so one image of a commit serves both.
 FROM source AS website-build
-ARG PUBLIC_APP_URL
-RUN test -n "$PUBLIC_APP_URL" || (echo "PUBLIC_APP_URL build argument is required" >&2 && exit 1)
-ENV PUBLIC_APP_URL=${PUBLIC_APP_URL}
 RUN pnpm turbo run build --filter=@omnivo/website
+RUN pnpm --filter @omnivo/website deploy --prod /out/website
 
 # ---------------------------------------------------------------------------------------------
 # api: the runtime image for the API and the worker
@@ -107,9 +124,23 @@ EXPOSE 4321
 CMD ["node", "dist/server/entry.mjs"]
 
 # ---------------------------------------------------------------------------------------------
-# web: Caddy with the app's and the marketing site's files baked in. Both are static, so one Caddy
-# serves both and the site needs no container of its own. The Caddyfile comes from the server (a
-# volume), so a change of host names does not need a new image.
+# website: the marketing website's Node server. The same as the shop's image, on its own port
+# (4341, its dev port too). HOST must be 0.0.0.0 for Caddy to reach it.
+FROM ${NODE_IMAGE} AS website
+ENV NODE_ENV=production \
+    HOST=0.0.0.0 \
+    PORT=4341
+WORKDIR /app
+COPY --from=website-build --chown=node:node /out/website ./
+USER node
+EXPOSE 4341
+CMD ["node", "dist/server/entry.mjs"]
+
+# ---------------------------------------------------------------------------------------------
+# web: Caddy with the app's and the Admin console's files baked in (decision 8). Both are static
+# files, so they need no container of their own. The website is not here any more: since step 23c
+# it is a server (the website image above), and Caddy passes its requests on. The Caddyfile comes
+# from the server (a volume), so a change of host names does not need a new image.
 FROM caddy:2.10.2-alpine AS web
 COPY --from=app-build /repo/apps/app/dist /srv/app
-COPY --from=website-build /repo/apps/website/dist /srv/website
+COPY --from=admin-build /repo/apps/admin/dist /srv/admin
```

- **`admin-build`** builds the console like `app-build` builds the app. Vite writes `VITE_*` values into the
  JavaScript at build time, so the console's two addresses are build arguments. They have their own names
  (`ADMIN_URL`, `SITE_URL`), not `VITE_API_URL`, because the `web` image is built with the app's `VITE_API_URL`
  too, and the two must never be the same value: the app calls `api.omnivosoft.com`, the console calls its own
  host (decision 9). `ENV` turns them into the names Vite reads, only inside this stage. Turbo passes `VITE_*`
  values to a Vite build by itself, as it does for the app (decision 114).
- **Both arguments are required.** Without them the console falls back to `http://localhost:3000` and
  `VITE_WEBSITE_URL` unset: the build would pass, and the team would get a console whose sign-in calls a
  developer's computer. The `test -n` lines stop the build instead, as the app's stage already did.
- **`website-build`** is now the shop's stage with another name. There is no build argument any more: since part
  2 the app's address is read when the server starts (decision 1), so one image of a commit serves both stacks.
  `astro build` bundles the workspace packages (`@omnivo/contracts`, `@omnivo/i18n`) into `dist/server` but leaves
  npm packages as imports, so `deploy --prod` copies the website with its production `node_modules`, as for the
  shop.
- **`website`** is the shop's runtime image on port 4341 (the website's dev port, so the port in the Caddyfile,
  compose and the developer's head is the same number). `HOST=0.0.0.0` lets Caddy, another container, reach it.
- **`web`** loses `/srv/website` (the website has its own container now) and gets `/srv/admin` (decision 8: the
  console is static files, so it needs no container).

### The stack

```diff
@@ -29,6 +29,9 @@ x-logging: &logging
 # the API, the S3 client and the Caddyfile always agree.
 x-origins: &origins
   APP_ORIGIN: https://${APP_HOST:?set APP_HOST in .env}
+  # Step 23c: the Admin console's address. The staff sign-in answers a browser only from here
+  # (StaffOriginGuard), and the console reaches the API on this same host (Caddyfile)
+  ADMIN_ORIGIN: https://${ADMIN_HOST:?set ADMIN_HOST in .env}
 
 # What the API and the worker both need from file storage
 x-storage-env: &storage-env
@@ -217,12 +220,21 @@ services:
       # stacks: never to the real email service (config.ts refuses production without this line)
       SMS_SMTP_URL: smtp://mail:1025
       MAIL_FROM: ${MAIL_FROM_NAME:-Omnivo} <no-reply@${MAIL_FROM_DOMAIN:?set MAIL_FROM_DOMAIN in .env}>
+      # Step 23c: after a release the worker clears the website's pricing page from Cloudflare's
+      # cache. The page's address is built here, like the others. The zone and the token come from
+      # .env only when it has them: a name with no value is passed on only when .env sets it, and
+      # left out of the container otherwise (an empty value would be refused as a wrong zone id).
+      # Without them the worker clears nothing, and the CDN's own 5 minutes do it
+      SITE_ORIGIN: https://${SITE_HOST:?set SITE_HOST in .env}
+      CLOUDFLARE_ZONE_ID:
+      CLOUDFLARE_PURGE_TOKEN:
     # A deploy waits for the running jobs (a PDF, an export) to finish
     stop_grace_period: 60s
 
   web:
-    # The app has the API's address built into its JavaScript, so each target has its own web
-    # image of the same commit: <commit>-demo or <commit>-production
+    # The app has the API's address built into its JavaScript (and the console its own address and
+    # the website's), so each target has its own web image of the same commit: <commit>-demo or
+    # <commit>-production
     image: ${REGISTRY}/omnivo-web:${IMAGE_TAG}-${DEPLOY_TARGET:?set DEPLOY_TARGET in .env}
     restart: unless-stopped
     logging: *logging
@@ -239,6 +251,10 @@ services:
       # The Caddyfile's *.<SHOP_BASE_DOMAIN> block: every tenant's shop
       SHOP_BASE_DOMAIN: ${SHOP_BASE_DOMAIN:?set SHOP_BASE_DOMAIN in .env}
       SITE_HOST: ${SITE_HOST:?set SITE_HOST in .env}
+      # Step 23c (decision 11): search engines may list the website only when this is true.
+      # Production sets it once the prices are real; the demo never does
+      SITE_INDEXABLE: ${SITE_INDEXABLE:-false}
+      ADMIN_HOST: ${ADMIN_HOST:?set ADMIN_HOST in .env}
     volumes:
       - ./Caddyfile:/etc/caddy/Caddyfile:ro
       - caddy-data:/data
@@ -277,6 +293,35 @@ services:
       retries: 3
       start_period: 15s
 
+  # Step 23c: the marketing website (apps/website), a server like the shop. Its home page asks the
+  # API for the newest release of the plans on every request, over the stack's own network, and
+  # Cloudflare keeps the drawn page for 5 minutes. Nothing in the image differs between the stacks:
+  # the two addresses below are read when it starts.
+  # It does not wait for the API: with the API away it draws the page without the pricing section
+  # (or with the last one it got), and asks again on the next request. `web` does not wait for the
+  # website either: if it fails, only the website answers 502.
+  website:
+    image: ${REGISTRY}/omnivo-website:${IMAGE_TAG}
+    restart: unless-stopped
+    logging: *logging
+    environment:
+      # Where "Sign in", "Start free trial", the workspace form and the plans' buttons go
+      APP_URL: https://${APP_HOST}
+      # The API as this container reaches it: no Cloudflare, no Caddy
+      API_URL: http://api:3000
+    healthcheck:
+      # /health answers without asking the API (src/pages/health.ts), so an API that is down does
+      # not make the website look unhealthy too
+      test:
+        - CMD
+        - node
+        - -e
+        - "fetch('http://127.0.0.1:4341/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
+      interval: 30s
+      timeout: 5s
+      retries: 3
+      start_period: 15s
+
   # The way in from the internet. It opens an outgoing connection to Cloudflare, so the server needs
   # no open port and no fixed IP: when the home connection gets a new IP, it just connects again.
   # Every host name of the tunnel goes to Caddy, which picks the site by the Host header.
```

- **`ADMIN_ORIGIN` in `x-origins`.** The API refuses the staff sign-in from any other `Origin` (23b's
  `StaffOriginGuard`), and without the name at all it answers `503 admin_console_off`. It is built from
  `ADMIN_HOST`, like `APP_ORIGIN` from `APP_HOST`, so the API and the Caddyfile can never disagree on the address.
  `:?` makes Compose refuse to start a stack whose `.env` has no `ADMIN_HOST`, naming it. The worker gets the name
  too (it shares `x-origins`); it ignores it.
- **The worker's purge names.** `SITE_ORIGIN` is built from `SITE_HOST`, so every stack's worker has it. The other
  two are written with no value. For a name with no value, Compose looks in `.env`: if the name is there, the
  container gets it; if not, the container does not have the name at all. That second part matters. With
  `CLOUDFLARE_ZONE_ID: ${CLOUDFLARE_ZONE_ID:-}` instead, a stack without a token would give the worker an empty
  string, and the worker would refuse to start, because an empty string is not 32 hex digits. The smoke test below
  checks both cases with `docker compose config`.
- **`SITE_INDEXABLE`** goes to Caddy (`web`), which writes the `X-Robots-Tag` header (decision 11). `:-false` makes
  it `false` when `.env` leaves it out, so the demo never needs the line.
- **`ADMIN_HOST`** goes to Caddy too, for the console's block.
- **The `website` service** is the shop's service with the website's two settings (part 2's `APP_URL` and
  `API_URL`). `API_URL` is `http://api:3000`: the website's server asks the API inside the stack's own network,
  never through Cloudflare, so a page costs one short request and no TLS.
- **No `depends_on`.** The website starts even while the API is down: its page then has no pricing section (or the
  last one it got), and asks again on the next request (part 2). And `web` does not wait for the website, as it
  does not wait for the shop: a broken website must never keep the ERP app from starting.
- **The health check asks `/health`**, which answers without the API (part 2). With the home page instead, an API
  that is down would mark the website unhealthy too, and `up --wait` in `deploy.sh` would fail a deploy for the
  wrong container.

```diff
@@ -36,6 +36,13 @@ SHOP_SOURCE=mock
 # The marketing website. Production: the bare domain (Caddy also sends www.<SITE_HOST> to it).
 # Demo: demo-site.<domain>, so the bare domain stays production's.
 SITE_HOST=demo-site.example.com
+# Step 23c: the Admin console (the Omnivo team's plans and people). Production: admin.<domain>.
+# Demo: demo-admin.<domain>. Make its Cloudflare Access application BEFORE its tunnel host name:
+# deploy.sh stops while the console answers anyone (docs/vps-deploy.en.md).
+ADMIN_HOST=demo-admin.example.com
+# Step 23c: search engines may list the website only with true. Production sets it once the
+# prices are real; the demo leaves it out (false), so it never competes with the real site.
+# SITE_INDEXABLE=true
 
 # Emails come "from" <MAIL_FROM_NAME> <no-reply@MAIL_FROM_DOMAIN>. Production: Omnivo. Demo: Omnivo
 # Demo, so a tester sees which one wrote.
@@ -61,6 +68,13 @@ VALKEY_MAXMEMORY=128mb
 #   cloudflared tunnel token <tunnel name> ---
 CLOUDFLARE_TUNNEL_TOKEN=
 
+# --- Step 23c: clearing the website's pricing page from Cloudflare's cache after a release. Both
+# or neither. Left out, a new price shows within 5 minutes instead of seconds. The zone id is on
+# the zone's overview page; the token is an API token with only "Zone → Cache Purge" on that zone.
+# Each stack may have its own token. ---
+# CLOUDFLARE_ZONE_ID=<32 hex digits>
+# CLOUDFLARE_PURGE_TOKEN=<the token>
+
 # --- Images ---
 REGISTRY=ghcr.io/your-github-user-or-org
 # The git commit that is running. deploy.sh writes this line; leave it empty.
```

`ADMIN_HOST` is a plain line: every stack needs it, and `deploy.sh` refuses to run without it. The other three are
commented out, like `SMTP_URL`, because a stack may leave them out, and the setup's check for empty lines
(`grep -E '^[A-Z_]+=$'`) must stay clean. The Cache Purge token is per stack: the demo's worker clears the demo's
site, production's clears production's, and a stolen demo token can only clear a cache.

### The worker's settings, again

```diff
@@ -118,8 +118,9 @@ const workerEnvSchema = sharedEnvSchema
     SMS_SMTP_URL: z.url().optional(),
     // Step 23c: clearing the CDN's copy of the website's pricing page after a release (decision
     // 3). SITE_ORIGIN is the website's public address (https://omnivosoft.com); the zone and a
-    // token that may only purge that zone's cache come from Cloudflare. All three, or none: with
-    // none (development, CI) the job does nothing and the CDN's 5 minutes do the work
+    // token that may only purge that zone's cache come from Cloudflare. The zone and the token
+    // turn it on, and then SITE_ORIGIN is needed too. Without them (development, CI, a stack
+    // whose .env has no token yet) the job does nothing and the CDN's 5 minutes do the work
     SITE_ORIGIN: z.url().optional(),
     CLOUDFLARE_ZONE_ID: z
       .string()
@@ -205,12 +206,14 @@ function smsConfig(e: z.output<typeof workerEnvSchema>) {
   return { mailUrl: e.SMS_SMTP_URL ?? e.SMTP_URL };
 }
 
-// Step 23c: what the worker's website job clears, or null when it clears nothing. A half-set trio
-// is a typo in .env, and a typo here would only show as prices that take 5 minutes to change: the
-// worker refuses to start instead, and says which name is missing
+// Step 23c: what the worker's website job clears, or null when it clears nothing. The zone and the
+// token switch it on. compose.yml always gives the worker SITE_ORIGIN (it is built from SITE_HOST),
+// so SITE_ORIGIN alone means "no Cloudflare here", not a typo. Half of the pair, or the pair
+// without SITE_ORIGIN, is a typo in .env, and a typo here would only show as prices that take 5
+// minutes to change: the worker refuses to start instead, and says which name is missing
 function websitePurgeConfig(e: z.output<typeof workerEnvSchema>) {
   const { SITE_ORIGIN: site, CLOUDFLARE_ZONE_ID: zoneId, CLOUDFLARE_PURGE_TOKEN: token } = e;
-  if (site === undefined && zoneId === undefined && token === undefined) return null;
+  if (zoneId === undefined && token === undefined) return null;
   if (site === undefined || zoneId === undefined || token === undefined) {
     const missing = [
       site === undefined && 'SITE_ORIGIN',
```

Part 1's rule was "all three or none". In the stack, `SITE_ORIGIN` is always there (the bullet above), so with that
rule a stack with no Cloudflare token yet would have a worker that never starts. The rule is now: **the zone and
the token switch the purge on** (decision 113). With neither, `websitePurge` is `null`, whatever `SITE_ORIGIN`
says: the site's address alone tells nothing about Cloudflare. With one of the two, or both without
`SITE_ORIGIN`, the worker still refuses to start and names what is missing, so a typo in `.env` is still caught.

The only change in code is the first `if`: it no longer looks at `site`. The second `if` and the message are as
before, so `missing` still lists every name that is not there.

```diff
@@ -209,7 +209,7 @@ describe('mail config', () => {
   });
 });
 
-// Step 23c: the website's CDN purge after a release. All three names or none
+// Step 23c: the website's CDN purge after a release. The zone and the token turn it on
 describe('website purge config', () => {
   const ZONE = '023e105f4ecef8ad9ca31a8372d0c353';
   const TOKEN = 'Y8wq2m4b1c3d5e6f7g8h9i0jKlMnOpQrStUvWxYz';
@@ -218,6 +218,13 @@ describe('website purge config', () => {
     expect(loadWorkerConfig(workerEnv({})).websitePurge).toBeNull();
   });
 
+  // compose.yml gives every stack's worker SITE_ORIGIN; a stack with no token yet still starts
+  it('clears nothing with only the site address', () => {
+    expect(
+      loadWorkerConfig(workerEnv({ SITE_ORIGIN: 'https://omnivosoft.com' })).websitePurge,
+    ).toBeNull();
+  });
+
   it('clears the pricing page by its whole address, without a doubled slash', () => {
     const config = loadWorkerConfig(
       workerEnv({
@@ -233,13 +240,21 @@ describe('website purge config', () => {
     });
   });
 
-  // A half-set trio would only show as prices that take 5 minutes to change: refused at the start
+  // A half-set pair would only show as prices that take 5 minutes to change: refused at the start
   it('refuses a token without its zone and site, and names what is missing', () => {
     expect(() => loadWorkerConfig(workerEnv({ CLOUDFLARE_PURGE_TOKEN: TOKEN }))).toThrow(
       /Missing: SITE_ORIGIN, CLOUDFLARE_ZONE_ID\./,
     );
   });
 
+  it('refuses a token without its zone when the site address is there', () => {
+    expect(() =>
+      loadWorkerConfig(
+        workerEnv({ SITE_ORIGIN: 'https://omnivosoft.com', CLOUDFLARE_PURGE_TOKEN: TOKEN }),
+      ),
+    ).toThrow(/Missing: CLOUDFLARE_ZONE_ID\./);
+  });
+
   it('refuses a zone id that is not one', () => {
     expect(() =>
       loadWorkerConfig(
```

Two new tests: the site's address alone is no purge (the case every stack without a token has), and a token
without its zone fails even when the site's address is there (the old test had neither, so it could not tell the
two rules apart).

```diff
@@ -70,7 +70,8 @@ MAIL_FROM=Omnivo <no-reply@omnivo.app>
 # production must set it, so the SMS never go to the real email service
 # SMS_SMTP_URL=smtp://localhost:1025
 # Step 23c: the worker clears the website's pricing page from Cloudflare's cache after each release.
-# All three or none; left out (development, CI), it clears nothing and the CDN's 5 minutes do it.
+# The zone and the token turn it on, and then SITE_ORIGIN is needed too. Left out (development, CI),
+# it clears nothing and the CDN's 5 minutes do it.
 # The token is a Cloudflare API token with only "Zone → Cache Purge" on that zone
 # SITE_ORIGIN=https://omnivosoft.com
 # CLOUDFLARE_ZONE_ID=<32 hex digits, from the zone's overview>
```

### Caddy

```diff
@@ -20,11 +20,11 @@
 	}
 }
 
-(common) {
+# What every host gets. Step 23c split it from `common` for the website, the one host a search
+# engine may list (decision 11).
+(basics) {
 	encode zstd gzip
 	header {
-		# The app, the API, the files and the mail are not pages for a search engine (both stacks)
-		X-Robots-Tag "noindex, nofollow"
 		X-Content-Type-Options nosniff
 		Referrer-Policy strict-origin-when-cross-origin
 		-Server
@@ -35,6 +35,13 @@
 	}
 }
 
+(common) {
+	import basics
+	# The app, the API, the files, the mail, the shops and the console are not pages for a search
+	# engine (both stacks)
+	header X-Robots-Tag "noindex, nofollow"
+}
+
 # The app: static files from the image
 http://{$APP_HOST} {
 	import common
@@ -58,27 +65,30 @@ http://{$APP_HOST} {
 	}
 }
 
-# The marketing website (apps/website): static files from the image. The common block's noindex
-# keeps it out of search engines while its prices are placeholders. Once they are real, replace
-# `import common` with the same block minus the X-Robots-Tag line.
+# The marketing website (apps/website): since step 23c an Astro server (the website container),
+# like the shop. Each page says itself how long Cloudflare may keep it: the home page 5 minutes
+# (s-maxage=300, or 30 seconds without the pricing section), the preview never (no-store). Caddy
+# passes that header on unchanged.
 http://{$SITE_HOST} {
-	import common
-	root * /srv/website
+	import basics
+
+	# Decision 11: no search engine lists the site until SITE_INDEXABLE is true in .env (compose
+	# makes it false when .env leaves it out). Caddy reads {$…} once, when it reads this file, so
+	# the expression is "false" != "true" or "true" != "true", and a change needs a restart of web
+	# (deploy.sh's `up` does it when .env changed). The preview page says noindex itself too.
+	@hidden expression `"{$SITE_INDEXABLE}" != "true"`
+	header @hidden X-Robots-Tag "noindex, nofollow"
 
-	# Astro puts every built CSS, JS and font file in /_astro/ with a hash in its name, so they can
-	# be kept for a year, like the app's /assets/
+	# Built CSS, JS and fonts have a hash in their name. The Node server sends them with a short
+	# max-age, like the shop's, so header_down gives them a year.
 	handle /_astro/* {
-		header Cache-Control "public, max-age=31536000, immutable"
-		file_server
+		reverse_proxy website:4341 {
+			header_down Cache-Control "public, max-age=31536000, immutable"
+		}
 	}
 
-	# The pages are checked again on each load, so a deploy shows at once. build.format 'file'
-	# writes /pricing as pricing.html (not pricing/index.html), so the .html name is tried second.
-	# No fallback to index.html: a wrong address is a plain 404, not the home page.
 	handle {
-		header Cache-Control "no-cache"
-		try_files {path} {path}.html
-		file_server
+		reverse_proxy website:4341
 	}
 }
 
@@ -91,11 +101,57 @@ http://www.{$SITE_HOST} {
 # The API
 http://{$API_HOST} {
 	import common
-	reverse_proxy api:3000 {
-		# The API (TRUST_PROXY) reads the first address in X-Forwarded-For. Cloudflare adds the
-		# visitor's address after any value the visitor sent, so the first one could be made up.
-		# Replace the header with the one address Cloudflare vouches for.
-		header_up X-Forwarded-For {client_ip}
+
+	# Step 23c (decision 9): the staff's routes are reached only on the console's host, behind
+	# Cloudflare Access. Here they answer 404, as if they did not exist. Both forms of each path:
+	# /admin/* does not match /admin itself.
+	@staff path /staff-auth /staff-auth/* /admin /admin/*
+	handle @staff {
+		respond 404
+	}
+
+	handle {
+		reverse_proxy api:3000 {
+			# The API (TRUST_PROXY) reads the first address in X-Forwarded-For. Cloudflare adds the
+			# visitor's address after any value the visitor sent, so the first one could be made up.
+			# Replace the header with the one address Cloudflare vouches for.
+			header_up X-Forwarded-For {client_ip}
+		}
+	}
+}
+
+# Step 23c: the Admin console (apps/admin). Cloudflare Access stands in front of this host
+# (decision 10): a request reaches the tunnel only after a team member signed in to Access, so
+# nothing here checks who is asking. The console's own sign-in (password and code) still follows.
+http://{$ADMIN_HOST} {
+	import common
+
+	# The console calls the API on its own address (decision 9), so every call carries Access's
+	# cookie like the page, and the console's refresh cookie belongs to this host alone. Only the
+	# staff's paths go on: the ERP's routes are not reachable here.
+	@api path /staff-auth /staff-auth/* /admin /admin/*
+	handle @api {
+		reverse_proxy api:3000 {
+			# As on the API's host: the sign-in counts wrong passwords and codes per address
+			header_up X-Forwarded-For {client_ip}
+		}
+	}
+
+	# The console's files, like the app's. Vite's built files have a hash in their name
+	handle /assets/* {
+		root * /srv/admin
+		header Cache-Control "public, max-age=31536000, immutable"
+		file_server
+	}
+
+	# Everything else is the console's index.html (a page of its single-page app: /plans,
+	# /releases/<id>), checked again on each load so a deploy shows at once. The console has no
+	# service worker, so there is no sw.js to keep fresh.
+	handle {
+		root * /srv/admin
+		header Cache-Control "no-cache"
+		try_files {path} /index.html
+		file_server
 	}
 }
 
```

- **`(basics)` and `(common)`.** Every host had `X-Robots-Tag: noindex` from `(common)`. The website must be able to
  lose it, and only the website. So the headers every host needs moved into `(basics)`, and `(common)` is
  `(basics)` plus the noindex. Every other block still says `import common` and gets exactly what it got before
  (decision 115).
- **The website's noindex.** Caddy puts `{$SITE_INDEXABLE}` in when it reads the file, before it parses it, so the
  matcher's expression is the constant `"false" != "true"` (or `"true" != "true"`). The quotes make both sides
  strings in CEL, the expression language the matcher uses. Changing the value in `.env` needs Caddy to read its
  file again; `deploy.sh`'s `docker compose up` does that, because `web`'s environment changed and Compose makes a
  new container. The preview page says noindex itself as well (part 3), so a draft is never listed even after
  `SITE_INDEXABLE=true`.
- **The website's block passes every request on**, like the shop's. The page's own `Cache-Control` goes back
  unchanged, and that header is the whole caching plan: `s-maxage=300` (or 30) on the home page, `no-store` on the
  preview. Caddy must not write its own header over it, as the old static block did with `no-cache`.
- **`/_astro/*` gets a year.** The file names have a hash in them, so a new build never reuses one. The Node server
  sends them with a short max-age, so `header_down` replaces it, as in the shop's block.
- **The API's host answers 404 to the staff's paths** (decision 9). The 23b console could call the API on its own
  host, which would put the staff sign-in on a host anyone can reach. Now `/staff-auth` and `/admin` answer only
  through the console's host, and that host is behind Access. Both forms of each path are listed: Caddy's
  `/admin/*` does not match `/admin` itself, and a route at exactly `/admin` would otherwise slip through one day.
  `handle` blocks are mutually exclusive in the order written, so the 404 wins before the `reverse_proxy` can run.
- **The console's host** serves the console's files like the app's block serves the app (hashed `/assets/*` kept
  a year, everything else `index.html` with `no-cache`). It passes only the staff's paths to the API, with the same
  `X-Forwarded-For` fix as the API's host, because the sign-in counts wrong passwords and codes per address
  (23b): with the visitor's own header, a person could get new tries by sending a made-up address.
- **Why the console calls the API on its own host** (decision 9). Cloudflare Access puts its sign-in cookie on the
  console's host. A call from the page to `api.omnivosoft.com` would not carry it, so that host could not be behind
  Access, and the staff routes would be open to the internet with only the password in front. On the same host,
  every call carries the cookie, the console's refresh cookie (`omnivo_admin_rt`, path `/staff-auth`) belongs to
  that host alone, and the browser makes no CORS request at all.
- **Nothing in Caddy checks Access's own token** (the `Cf-Access-Jwt-Assertion` header). Only Cloudflare can reach
  this Caddy (the tunnel has no open port), so a request that got here went through Access. Checking the token too
  would guard against a mistake in Cloudflare's settings; it is left for later (decision 116).

### The deploy

```diff
@@ -54,26 +54,32 @@ jobs:
           fetch-depth: 0
 
       # The input is free text on workflow_call, so a typo must stop here, not deploy somewhere
-      # unexpected. The API's address is built into the app, and the app's address into the
-      # marketing site, so both must be set for this target.
+      # unexpected. The web image has three addresses built in: the API's (the app calls it), the
+      # console's own and the website's (the console). The app's is the GitHub environment's link.
+      # All four must be set for this target.
       - name: Check the target
         env:
           TARGET: ${{ inputs.target }}
           API_URL: ${{ inputs.target == 'production' && vars.PRODUCTION_API_URL || vars.DEMO_API_URL }}
           APP_URL: ${{ inputs.target == 'production' && vars.PRODUCTION_APP_URL || vars.DEMO_APP_URL }}
+          ADMIN_URL: ${{ inputs.target == 'production' && vars.PRODUCTION_ADMIN_URL || vars.DEMO_ADMIN_URL }}
+          SITE_URL: ${{ inputs.target == 'production' && vars.PRODUCTION_SITE_URL || vars.DEMO_SITE_URL }}
         run: |
           case "$TARGET" in
             demo|production) ;;
             *) echo "::error::target must be demo or production, not '$TARGET'"; exit 1 ;;
           esac
-          if [ -z "$API_URL" ]; then
-            echo "::error::Set the repository variable ${TARGET^^}_API_URL first"
-            exit 1
-          fi
-          if [ -z "$APP_URL" ]; then
-            echo "::error::Set the repository variable ${TARGET^^}_APP_URL first"
-            exit 1
-          fi
+          # need <name> <value>: the name is the part after DEMO_ or PRODUCTION_
+          need() {
+            if [ -z "$2" ]; then
+              echo "::error::Set the repository variable ${TARGET^^}_$1 first"
+              exit 1
+            fi
+          }
+          need API_URL "$API_URL"
+          need APP_URL "$APP_URL"
+          need ADMIN_URL "$ADMIN_URL"
+          need SITE_URL "$SITE_URL"
 
       # Production runs only what was merged into main. The "Run workflow" button could otherwise
       # send dev (or any branch) to the users.
@@ -101,10 +107,10 @@ jobs:
           username: ${{ github.actor }}
           password: ${{ secrets.GITHUB_TOKEN }}
 
-      # The four images share their first stages. One builder builds them one after the other, so
+      # The five images share their first stages. One builder builds them one after the other, so
       # the shared stages are built once. The gha cache keeps every stage for the next run. api,
-      # migrate and shop are the same for both targets; when main gets a commit demo already ran,
-      # they come from the cache.
+      # migrate, shop and website are the same for both targets; when main gets a commit demo
+      # already ran, they come from the cache.
       - name: Build and push api
         uses: docker/build-push-action@v6
         with:
@@ -136,11 +142,13 @@ jobs:
           # Vite writes the API's address into the app's JavaScript. It must be https:// plus
           # API_HOST in that stack's .env. So the web image is per target: <commit>-<target>. One
           # tag for both would let the demo's build (pointing at the demo API) replace production's.
-          # The marketing site (in the same image) gets that target's app address the same way, for
-          # its "Sign in" and "Start free trial" links.
+          # The Admin console (in the same image, step 23c) gets that target's addresses the same
+          # way: its own (https:// plus ADMIN_HOST), where it calls the API, and the website's
+          # (https:// plus SITE_HOST), for the preview link.
           build-args: |
             VITE_API_URL=${{ inputs.target == 'production' && vars.PRODUCTION_API_URL || vars.DEMO_API_URL }}
-            PUBLIC_APP_URL=${{ inputs.target == 'production' && vars.PRODUCTION_APP_URL || vars.DEMO_APP_URL }}
+            ADMIN_URL=${{ inputs.target == 'production' && vars.PRODUCTION_ADMIN_URL || vars.DEMO_ADMIN_URL }}
+            SITE_URL=${{ inputs.target == 'production' && vars.PRODUCTION_SITE_URL || vars.DEMO_SITE_URL }}
           tags: ${{ steps.meta.outputs.registry }}/omnivo-web:${{ steps.meta.outputs.tag }}-${{ inputs.target }}
           cache-from: type=gha,scope=deploy
 
@@ -155,6 +163,18 @@ jobs:
           tags: ${{ steps.meta.outputs.registry }}/omnivo-shop:${{ steps.meta.outputs.tag }}
           cache-from: type=gha,scope=deploy
 
+      # Step 23c: the website is a server now, so like the shop it needs no build argument: the
+      # app's and the API's addresses are read when it starts (compose.yml)
+      - name: Build and push website
+        uses: docker/build-push-action@v6
+        with:
+          context: .
+          file: infra/docker/Dockerfile
+          target: website
+          push: true
+          tags: ${{ steps.meta.outputs.registry }}/omnivo-website:${{ steps.meta.outputs.tag }}
+          cache-from: type=gha,scope=deploy
+
   deploy:
     needs: build
     runs-on: ubuntu-latest
```

- **Two new repository variables per target:** `DEMO_ADMIN_URL` / `PRODUCTION_ADMIN_URL` (`https://` plus that
  stack's `ADMIN_HOST`) and `DEMO_SITE_URL` / `PRODUCTION_SITE_URL` (`https://` plus `SITE_HOST`). The first job
  stops when one is missing, naming it, before anything is built. `need()` keeps the four checks to one line each.
  `exit 1` inside a shell function ends the whole step, which is what the check wants.
- **`*_APP_URL` stays required**, though no build uses it any more: it is the GitHub environment's link (the
  `deploy` job's `environment.url`).
- **The web image's build arguments:** `PUBLIC_APP_URL` is gone (the website is not in that image any more), and
  the console's two addresses come in. The image is still per target, and now for three reasons.
- **The website's image** is built like the shop's: one per commit, no build argument, the same for both targets.

```diff
@@ -35,10 +35,35 @@ if [ -n "$WANT_TARGET" ] && [ "$WANT_TARGET" != "$DEPLOY_TARGET" ]; then
   exit 1
 fi
 
+: "${ADMIN_HOST:?ADMIN_HOST is missing in .env}"
+
+# Step 23c (decision 10): the Admin console must sit behind Cloudflare Access. Without Access, its
+# host answers its page with 200 to anyone. With Access, Cloudflare answers first: a redirect to the
+# team's sign-in. So a 2xx from the console's address means Access is missing. A host that does not
+# answer at all (its tunnel name is not added yet) is no danger: nobody reaches the console.
+console_is_guarded() {
+  local code
+  code=$(curl -sS -o /dev/null --max-time 15 -w '%{http_code}' "https://$ADMIN_HOST/") || code=none
+  case "$code" in
+  2??)
+    echo "https://$ADMIN_HOST/ answered $code: the Admin console is open to anyone." >&2
+    echo "Make the Cloudflare Access application for $ADMIN_HOST first (docs/vps-deploy.en.md)." >&2
+    return 1
+    ;;
+  none) echo "    $ADMIN_HOST does not answer yet (no tunnel name?), so nobody reaches it" ;;
+  *) echo "    $ADMIN_HOST answered $code (Access)" ;;
+  esac
+}
+
 echo "==> Deploying $TAG to $DEPLOY_TARGET ($COMPOSE_PROJECT_NAME)"
 
+# Before anything changes, so a missing Access application stops the deploy while the old build
+# still runs (and the old build has no console to open)
+echo "==> Checking that Cloudflare Access guards the console"
+console_is_guarded
+
 echo "==> Pulling images"
-docker compose --profile tools pull --quiet migrate api worker web shop
+docker compose --profile tools pull --quiet migrate api worker web shop website
 
 echo "==> Applying migrations"
 # The old API keeps running meanwhile, so every migration must work with the old code too
@@ -59,8 +84,25 @@ curl -fsS --retry 10 --retry-delay 3 --retry-all-errors "https://$API_HOST/healt
 curl -fsS --retry 5 --retry-delay 2 --retry-all-errors "https://$APP_HOST/" | grep -q '<div id="root">'
 # /health, not /: with the API source SHOP_HOST is no tenant's shop ("shop" is reserved), so / is 404
 curl -fsS --retry 5 --retry-delay 2 --retry-all-errors "https://$SHOP_HOST/health" >/dev/null
-# The site's form must point at the app. If PUBLIC_APP_URL was not passed, it points at localhost
-curl -fsS --retry 5 --retry-delay 2 --retry-all-errors "https://$SITE_HOST/" | grep -qF "$APP_HOST/sign-up"
+# The site's form must point at the app. The website reads APP_URL when it starts (compose.yml);
+# without it, it would point at localhost. The page is read whole first: `curl | grep -q` would
+# fail now and then, because grep -q stops at the match and curl then writes into a closed pipe
+# (pipefail). The website's page is a server's now and larger than the old one.
+site_page=$(curl -fsS --retry 5 --retry-delay 2 --retry-all-errors "https://$SITE_HOST/")
+grep -qF "$APP_HOST/sign-up" <<<"$site_page"
+# The preview page shows a draft: Cloudflare must never keep it, whatever its Cache Rule says
+preview_headers=$(curl -fsS --retry 5 --retry-delay 2 --retry-all-errors -D - -o /dev/null \
+  "https://$SITE_HOST/pricing/preview")
+grep -qi '^cache-control: no-store' <<<"$preview_headers"
+# The staff's routes answer only on the console's host (decision 9): 404 on the API's
+staff_code=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "https://$API_HOST/staff-auth/refresh")
+if [ "$staff_code" != 404 ]; then
+  echo "https://$API_HOST/staff-auth/refresh answered $staff_code, not 404." >&2
+  echo "The staff's routes must answer only on $ADMIN_HOST: is the new Caddyfile running?" >&2
+  exit 1
+fi
+# And the new build did not open the console either
+console_is_guarded
 
 echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $TAG" >>deploys.log
 
```

- **`ADMIN_HOST` is checked first**, with the other names from `.env`, so a stack whose `.env` was not updated
  stops with that name, not with Compose's longer message later.
- **`console_is_guarded` (decision 117).** With Access in front, Cloudflare answers the console's address itself,
  with a redirect to the team's sign-in. A `2xx` means a page got through with no Access. It runs twice:
  - **Before anything changes.** On a stack's first deploy of this part, the old Caddy has no block for the
    console's host, and Caddy answers a host it has no block for with an empty `200` (the smoke test below saw
    it). So if someone added the tunnel's host name before the Access application, this check stops the deploy
    while the old build still runs, before the console's files exist.
  - **After the new build is up**, in case something in Cloudflare changed meanwhile. By then the console is
    running, so this one can only tell; the message says what to make.

  No answer at all (`curl` fails: no tunnel name yet) only prints a line: then nobody reaches the console, which is
  safe, and the runbook's order (Access, then the host name) can be followed one deploy later.
- **The website's two checks.** The home page must still link to the app's sign-up: the website reads `APP_URL`
  when it starts, and a stack that forgot it would send every visitor to `localhost`. The preview page must come
  back `no-store` through Cloudflare: the site's Cache Rule (part 6) makes Cloudflare keep pages, and only that
  header keeps a draft from being kept.
- **Pages are read into a variable before `grep -q` (decision 118).** `curl … | grep -q` stops reading at the
  match; if `curl` still has bytes to write, it gets a broken pipe and exits with 23, and `pipefail` turns that into
  a failed deploy. The old static page was small enough to fit in the pipe's buffer; the server's page with its
  pricing section may not be. The app's `index.html` check keeps the old form: that file is a few hundred bytes.
- **The API's host must answer 404 on a staff path.** A `POST` to `/staff-auth/refresh` is the cheapest staff
  request: Caddy answers before the API sees it. A `200`, `401` or `403` here would mean the old Caddyfile is still
  running, and the staff routes are on a host Access does not guard.
- **`website` joins the pull.** Without it, `up` would pull it itself, without `--quiet`, and in the middle of the
  start instead of before the migrations.

### Shop names

```diff
@@ -38,6 +38,7 @@ export const STOREFRONT_RESERVED_SUBDOMAINS: ReadonlySet<string> = new Set([
   'blog',
   'cdn',
   'demo',
+  'demo-admin',
   'demo-api',
   'demo-files',
   'demo-mail',
```

```diff
@@ -53,14 +53,23 @@ describe('the shop subdomain', () => {
 
   // app and api are the ERP's and the API's own hosts on staging (app.omnivosoft.com)
   // demo and demo-shop are the demo stack's hosts, whose own DNS records beat the wildcard
-  it.each(['app', 'api', 'www', 'files', 'media', 'shop', 'demo', 'demo-shop'])(
-    'keeps %s for Omnivo',
-    (label) => {
-      expect(errorsOf(storefrontSubdomainSchema.safeParse(label))['']).toEqual([
-        'storefront_subdomain_reserved',
-      ]);
-    },
-  );
+  // admin and demo-admin are the Admin console's hosts (step 23c)
+  it.each([
+    'app',
+    'api',
+    'www',
+    'files',
+    'media',
+    'shop',
+    'demo',
+    'demo-shop',
+    'admin',
+    'demo-admin',
+  ])('keeps %s for Omnivo', (label) => {
+    expect(errorsOf(storefrontSubdomainSchema.safeParse(label))['']).toEqual([
+      'storefront_subdomain_reserved',
+    ]);
+  });
 });
 
 describe('slugs from names', () => {
```

Production's tunnel sends every `*.omnivosoft.com` to the shops. A host name with its own DNS record wins over the
wildcard, so a tenant who took the shop name `demo-admin` would have a shop that never opens, and could hold the
name the demo's console needs. `admin` was already reserved; `demo-admin` is added like the other `demo-*` names
(decision 119). The test now checks both.

### A comment

```diff
@@ -3,8 +3,8 @@ import { defineConfig, envField } from 'astro/config';
 
 // Step 23c (decision 1): every page is drawn per request on a Node server, like the shop. The
 // pricing section comes from the API's newest release, and the CDN keeps the drawn page for 5
-// minutes (src/server/plans.ts), so a busy day still costs the server almost nothing. One image
-// serves both stacks: nothing that differs between them is read at build time.
+// minutes (src/server/plan-reader.ts), so a busy day still costs the server almost nothing. One
+// image serves both stacks: nothing that differs between them is read at build time.
 export default defineConfig({
   output: 'server',
   adapter: node({
```

Part 2's comment named a file that does not exist (`src/server/plans.ts`); the reader is `plan-reader.ts`.

### Checks for part 5

```bash
pnpm turbo build --filter='./packages/*'
pnpm --filter @omnivo/contracts typecheck && pnpm --filter @omnivo/contracts test
pnpm --filter @omnivo/api typecheck && pnpm --filter @omnivo/api test
pnpm --filter @omnivo/website typecheck
pnpm exec prettier --check apps/api/src/config*.ts packages/contracts/src apps/website/astro.config.ts \
  .github/workflows/deploy.yml infra/staging/compose.yml
pnpm boundaries
# The infra files: Caddy reads the file, shellcheck and actionlint read the scripts
docker run --rm -v "$PWD/infra/staging/Caddyfile:/etc/caddy/Caddyfile:ro" \
  -e APP_HOST=app.test -e API_HOST=api.test -e FILES_HOST=files.test -e MAIL_HOST=mail.test \
  -e SHOP_HOST=shop.test -e SHOP_BASE_DOMAIN=shops.test -e SITE_HOST=site.test -e ADMIN_HOST=admin.test \
  -e SITE_INDEXABLE=false caddy:2.10.2-alpine caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker run --rm -v "$PWD/infra/staging:/mnt:ro" koalaman/shellcheck:stable /mnt/deploy.sh
docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest .github/workflows/deploy.yml
# The two new images
docker build -f infra/docker/Dockerfile --target website -t omnivo-website:local .
docker build -f infra/docker/Dockerfile --target web --build-arg VITE_API_URL=http://api.test \
  --build-arg ADMIN_URL=http://admin.test --build-arg SITE_URL=http://site.test -t omnivo-web:local .
```

`caddy validate` prints "Valid configuration". actionlint prints two `SC2029` notes on the deploy job's `ssh` lines;
they were there before this part, and they are meant (the values are the runner's, on purpose).

What was run against the built images, with no Cloudflare (a smoke test, not part of the repo): Caddy from the
`web` image, the `website` image and a small fake API answering as `api`, on one Docker network, asked with `curl`
and a `Host` header for each host:

- The website's home page: `s-maxage=300`, the pricing section, links to `https://app.test/sign-up`, `X-Robots-Tag`
  with `SITE_INDEXABLE=false` and none with `true`, no `Server` header. An `/_astro/` file kept a year, the preview
  `no-store` and `noindex` in both cases, the draft's post answered 200, `/health` 200, an unknown page 404, `www.`
  redirected with its path and query.
- The API's host: `/staff-auth`, `/staff-auth/refresh`, `/admin` and `/admin/me` answer 404 without reaching the
  API; `/public/v1/plans` and `/administrator` are passed on.
- The console's host: `index.html` with `no-cache` for `/` and for `/releases/123`, a hashed file kept a year, a
  missing one 404, the staff's paths passed to the API with the same `Host` and with `X-Forwarded-For` replaced (a
  made-up `6.6.6.6` did not arrive), `/public/v1/plans` not passed on (the console's page answers). The built files
  hold `http://admin.test` and `http://site.test`, and no `localhost:3000`. `/srv/website` is gone.
- With the fake API stopped: the home page kept the last pricing with `s-maxage=30`; after a restart of the website
  it drew the page without pricing, still 200. The health check's command from `compose.yml` passed inside the
  image.
- `deploy.sh`'s `console_is_guarded`, with `curl` pointed at this Caddy: refused the console's 200, let a redirect
  through, and only warned when nothing answered.
- `docker compose config` with a filled-in `.env.example`: the worker gets `SITE_ORIGIN` and no Cloudflare names;
  with them in `.env`, it gets both; without `ADMIN_HOST`, Compose stops and names it.

Not run: a real deploy, Cloudflare Access, the Cache Rule, a real purge. Part 6's runbook says how to check those on
the server.

Broken on purpose, to see that the checks notice:

- With part 1's first `if` back (`site === undefined && …`), "clears nothing with only the site address" fails.
- Without the API host's `@staff` block, the smoke test fails five checks (404s, and the fake API reached).
- `docker build --target web` without `ADMIN_URL` stops at "ADMIN_URL build argument is required".

<!-- END PART 23c.5 -->

<!-- PART 23c.6 -->

## Part 6: The runbook

Parts 1 to 5 are code. What is left happens in Cloudflare's dashboard, in GitHub's settings and in the two `.env`
files on the server, and none of it can be checked by a test. So it goes into the runbook,
[vps-deploy.en.md](vps-deploy.en.md), in the order it must be done, with the checks after it. Two things were found
while writing it, and both change what was planned.

**The query string (decision 121).** Decision 4 planned a Cache Rule whose cache key leaves out the query string, so
that `/?utm_source=facebook` is the same copy as `/` and is cleared with it. Cloudflare offers that setting ("Ignore
query string" in a Cache Rule's cache key) only on paid plans, and `omnivosoft.com` is on the Free plan. A URL Rewrite
Rule (Transform Rules) does the same on the Free plan: for the website's host and the path `/`, it replaces the query
string with nothing before the request reaches the cache. The visitor's address bar keeps the query, so a script on
the page (an analytics tag, one day) still sees it. The website itself reads no query string anywhere (part 2), so
removing it on the way to the server loses nothing. The Cache Rule stays, for the other half of its job: Cloudflare
keeps no HTML page by itself, so the rule makes the website's pages eligible for the cache, and "use the
cache-control header if present, bypass cache if not" makes each page decide for itself (300 seconds, 30 seconds, or
`no-store` for the preview). `/health`, which sends no `Cache-Control`, is never kept.

**The console on production answers before its DNS record (decision 122).** Production has a `*` DNS record for the
shops (step 27). It already sends `admin.omnivosoft.com` to the production tunnel, where the old build's shop answers
404 (`admin` is a reserved shop name). So on production the console appears the moment the new `web` container
starts, whether or not someone made an `admin` record. That changes two things:

- The runbook says to make the Access application **before the merge into `main`**, not only "before the tunnel's
  host name" as decision 10 put it.
- `deploy.sh`'s check before the pull got a 404 from the shop there and printed "answered 404 (Access)", which would
  tell the person deploying that Access is in place when it may not be. The message now says only what it knows:

```diff
@@ -40,7 +40,10 @@ fi
 # Step 23c (decision 10): the Admin console must sit behind Cloudflare Access. Without Access, its
 # host answers its page with 200 to anyone. With Access, Cloudflare answers first: a redirect to the
 # team's sign-in. So a 2xx from the console's address means Access is missing. A host that does not
-# answer at all (its tunnel name is not added yet) is no danger: nobody reaches the console.
+# answer at all (its tunnel name is not added yet) is no danger: nobody reaches the console. Another
+# answer is not the console either: on production the `*` DNS record already sends admin.<domain> to
+# this stack, where the old build's shop answers 404 until the new Caddyfile runs. So the check
+# before the pull cannot prove that Access is there; the check after `up` can.
 console_is_guarded() {
   local code
   code=$(curl -sS -o /dev/null --max-time 15 -w '%{http_code}' "https://$ADMIN_HOST/") || code=none
@@ -51,7 +54,7 @@ console_is_guarded() {
     return 1
     ;;
   none) echo "    $ADMIN_HOST does not answer yet (no tunnel name?), so nobody reaches it" ;;
-  *) echo "    $ADMIN_HOST answered $code (Access)" ;;
+  *) echo "    $ADMIN_HOST answered $code, not the console's page (Access, or no console yet)" ;;
   esac
 }
 
```

The check itself does not change. Before the pull, no answer can prove that Access is there (the old build has no
console to protect yet). After `up`, a `2xx` from the console's address can only be the console itself, served to
someone who never signed in to Access, and the deploy stops. Making the check stricter, for example "only a redirect
to `cloudflareaccess.com` passes", was left out: what Access answers a client with no cookie is Cloudflare's to decide, and
it may differ by the kind of request, and a check that refuses a guarded console would block every deploy.

**The `staff` command on the server (decision 123).** 23b's guide runs it with `pnpm` on a developer's computer. On
the server there is no `pnpm` and no source, only the API's image, so it runs in a one-off container of that image:

```bash
docker compose run --rm -T --no-deps -e MIGRATOR_DATABASE_URL api node dist/staff-cli.js add …
```

`--no-deps` keeps Compose from starting (or re-running) the API's dependencies: the database is already up. `-T`
gives the container no terminal, so the password can come through a pipe (`--password-stdin`). `-e
MIGRATOR_DATABASE_URL` with no value hands over the shell's own variable, so the migrator's password is never in the
command line, where `ps` would show it to anyone on the server. This was tried with Docker Compose on a Mac (the pipe
arrives whole, the variable arrives, no other container starts), but not against the real API image.

### The runbook

````diff
@@ -29,11 +29,13 @@ here. They are in the VPS access sheet and in the `myvps` entry of `~/.ssh/confi
 | `https://mail.omnivosoft.com` | `https://demo-mail.omnivosoft.com` | Mailpit: every email that stack sends lands here. User `tester`, each stack has its own password |
 | `https://<subdomain>.omnivosoft.com` | (none) | Production: each workspace's real shop (the `shop` service with `SHOP_SOURCE=api`), such as `nirvorshop.omnivosoft.com`, through the wildcard DNS record `*`. See [Workspace shops](#workspace-shops) |
 | `https://shop.omnivosoft.com` | `https://demo-shop.omnivosoft.com` | Production: no shop of its own (`shop` is reserved); the deploy checks `/health` here. Demo: the mock shop (`SHOP_SOURCE=mock`), so nothing in it is real, and a deploy forgets its orders |
-| `https://omnivosoft.com` | `https://demo-site.omnivosoft.com` | The marketing website (`apps/website`). Static files inside the `web` image, served by the same Caddy as the app. On production `www.omnivosoft.com` redirects to it. Search engines are told not to list it while its prices are placeholders |
+| `https://omnivosoft.com` | `https://demo-site.omnivosoft.com` | The marketing website (`apps/website`). Since step 23c a small server of its own (the `website` container), which draws the pricing section from the newest release of the plans. Cloudflare keeps the home page for 5 minutes. On production `www.omnivosoft.com` redirects to it. Search engines are told not to list it until `.env` says `SITE_INDEXABLE=true` (production only, once the prices are real) |
+| `https://admin.omnivosoft.com` | `https://demo-admin.omnivosoft.com` | The Admin console (`apps/admin`): the Omnivo team's plans, releases and people. Files inside the `web` image. Cloudflare Access lets only the team reach it, then the console's own sign-in (password and a code from an authenticator app) follows. See [The website and the Admin console](#the-website-and-the-admin-console) |
 
 The website's host is `SITE_HOST` in each stack's `.env` (`omnivosoft.com` in `/srv/omnivo/.env`,
-`demo-site.omnivosoft.com` in `/srv/omnivo-demo/.env`). It must be there before the first deploy
-that has the website, or `compose.yml` refuses to start. Production's two DNS records (`@` and
+`demo-site.omnivosoft.com` in `/srv/omnivo-demo/.env`), and the console's is `ADMIN_HOST`
+(`admin.omnivosoft.com`, `demo-admin.omnivosoft.com`). Both must be there before the first deploy
+that has them, or `compose.yml` and `deploy.sh` refuse to start. Production's two DNS records (`@` and
 `www`) are made by hand, as in "A new address on a tunnel" below. The demo's one is made by
 `cf tunnel route dns`, with its other names.
 
@@ -127,14 +129,15 @@ docker compose ps
 
 ## Deploys
 
-When CI's checks pass, GitHub Actions ([`deploy.yml`](../.github/workflows/deploy.yml)) builds four
-images (`api`, `migrate`, `web`, `shop`), pushes them to GHCR, logs in to the server as `deploy`
+When CI's checks pass, GitHub Actions ([`deploy.yml`](../.github/workflows/deploy.yml)) builds five
+images (`api`, `migrate`, `web`, `shop`, `website`), pushes them to GHCR, logs in to the server as `deploy`
 over SSH, copies the stack files into that target's folder and runs
 `./deploy.sh <commit> <target>`. Nothing has to be done by hand.
 
-- `api`, `migrate` and `shop` are tagged with the commit and are the same for both targets.
-- `web` has the API's address built into its JavaScript, so it is tagged `<commit>-demo` or
-  `<commit>-production`.
+- `api`, `migrate`, `shop` and `website` are tagged with the commit and are the same for both
+  targets. The website reads the app's address when it starts (`APP_URL` in `compose.yml`).
+- `web` has the API's address built into the app's JavaScript, and the console's own address and
+  the website's built into the console's, so it is tagged `<commit>-demo` or `<commit>-production`.
 - `deploy.sh` refuses a build whose target is not the folder's `DEPLOY_TARGET`.
 - A production deploy refuses a commit that is not on `main`, also from the **Run workflow**
   button.
@@ -149,14 +152,19 @@ GitHub settings it uses:
 | Repository secret | `VPS_SSH_KEY` | The private half of the deploy key. Only GitHub has it |
 | Repository secret | `VPS_KNOWN_HOSTS` | The server's SSH fingerprints |
 | Repository variable | `DEMO_API_URL` | `https://demo-api.omnivosoft.com` (built into the demo app) |
-| Repository variable | `DEMO_APP_URL` | `https://demo.omnivosoft.com` |
+| Repository variable | `DEMO_APP_URL` | `https://demo.omnivosoft.com` (the `demo` environment's link) |
+| Repository variable | `DEMO_ADMIN_URL` | `https://demo-admin.omnivosoft.com` (built into the demo console: it calls the API there) |
+| Repository variable | `DEMO_SITE_URL` | `https://demo-site.omnivosoft.com` (built into the demo console, for the preview link) |
 | Repository variable | `PRODUCTION_API_URL` | `https://api.omnivosoft.com` (built into the production app) |
 | Repository variable | `PRODUCTION_APP_URL` | `https://app.omnivosoft.com` |
+| Repository variable | `PRODUCTION_ADMIN_URL` | `https://admin.omnivosoft.com` |
+| Repository variable | `PRODUCTION_SITE_URL` | `https://omnivosoft.com` |
 | Environments | `demo`, `production` | The deploy history of each. `production` allows only the `main` branch |
 
 The secrets are **repository** secrets, because both stacks are on the same server. The variables
 must be **repository** variables too: the build job has no environment, so it cannot see
-environment variables, and the app would be built without the API's address.
+environment variables, and the app would be built without the API's address. A deploy stops at
+"Check the target" while one of its target's four variables is missing.
 
 To deploy an older build again, run on the server, in that stack's folder:
 `./deploy.sh <full commit hash>`. Every deploy is listed in `deploys.log` in the folder. Or use
@@ -168,6 +176,233 @@ Production sends real email through Resend when its `.env` has `SMTP_URL`; the d
 everything to Mailpit. The SMS stay in Mailpit on both stacks (`SMS_SMTP_URL` in `compose.yml`). Setup,
 checks and fixes: [email-resend.en.md](email-resend.en.md).
 
+## The website and the Admin console
+
+Since step 23c the website and the Admin console work like this, on both stacks:
+
+- **The website is a server.** The `website` container draws each page when it is asked. The home
+  page asks the API (inside Docker's network, `http://api:3000`) for the newest release of the plans
+  and draws the pricing section from it. With no release yet, the section and its menu links are
+  left out. When the API does not answer, the website uses the last answer it got.
+- **Cloudflare keeps the home page for 5 minutes.** The page says so itself
+  (`Cache-Control: public, max-age=0, s-maxage=300`; 30 seconds when the pricing section is missing).
+  So a busy day costs the server almost nothing. The preview page (`/pricing/preview`) is never
+  kept (`no-store`): it shows a draft.
+- **Publish clears that copy.** After a release is published (or an old one is put back), the
+  worker asks Cloudflare to clear `https://<SITE_HOST>/`, and the new price shows within seconds.
+  This needs the purge token below. Without it, nothing is cleared, and the new price shows within
+  5 minutes.
+- **The console is a set of files in the `web` image**, at `ADMIN_HOST`. That host also passes
+  `/staff-auth/*` and `/admin/*` to the API, so the console talks to the API on its own address.
+  The API's own host answers 404 to those paths. So every staff request goes through Cloudflare
+  Access first.
+- **Cloudflare Access stands in front of the console.** Only the team's email addresses get in,
+  with a code Cloudflare sends by email. Then the console asks for its own sign-in (password, then
+  a code from an authenticator app).
+
+### Setting them up (once, step 23c)
+
+Do these steps for the demo, push to `dev`, check the demo, and only then do them for production
+and merge into `main`. The order matters: a deploy stops, and changes nothing, while one of the
+first four steps is missing.
+
+**1. `.env`: the console's host name.** In both files, before the first deploy that has the
+console:
+
+```bash
+deploy$ cd /srv/omnivo-demo && echo 'ADMIN_HOST=demo-admin.omnivosoft.com' >>.env   # demo
+deploy$ cd /srv/omnivo && echo 'ADMIN_HOST=admin.omnivosoft.com' >>.env             # production
+```
+
+Without it, `compose.yml` and `deploy.sh` refuse to start. Leave `SITE_INDEXABLE` out for now
+(see step 8).
+
+**2. GitHub: four repository variables.** The `web` image builds the console with its own address
+(it calls the API there) and the website's (for the preview link):
+
+```bash
+$ gh variable set DEMO_ADMIN_URL --body https://demo-admin.omnivosoft.com
+$ gh variable set DEMO_SITE_URL --body https://demo-site.omnivosoft.com
+$ gh variable set PRODUCTION_ADMIN_URL --body https://admin.omnivosoft.com
+$ gh variable set PRODUCTION_SITE_URL --body https://omnivosoft.com
+```
+
+The old variables `DEMO_APP_URL` and `PRODUCTION_APP_URL` stay: they are the environments' links.
+
+**3. Cloudflare Access: one application per console.** This must exist before the console answers
+on the internet, so do it before the tunnel name (step 4) and, for production, before the merge
+into `main`.
+
+In the Cloudflare dashboard → **Zero Trust → Access → Applications** → **Add an application** →
+**Self-hosted**:
+
+- **Application name:** `Omnivo admin (demo)` or `Omnivo admin (production)`.
+- **Session duration:** 12 hours (the console's own sign-in also lasts at most 12 hours).
+- **Public hostname:** subdomain `demo-admin` (or `admin`), domain `omnivosoft.com`, path empty
+  (the whole host).
+- **Policy:** name `Omnivo team`, action **Allow**, **Include → Emails**: the email address of
+  each team member, the same one they sign in to the console with.
+- **Login methods:** **One-time PIN** (Cloudflare emails a code; nothing else to set up).
+
+Why before anything else: on production, the `*` DNS record already sends `admin.omnivosoft.com`
+to the production tunnel. So the console answers the moment the new build runs, even before
+step 4. Without Access, anyone could open its sign-in page. (They would still need a team
+member's password and code, and the wrong tries are counted and limited, but the page should not
+be public at all.) `deploy.sh` checks it twice: before it pulls the images and again after the
+new build is up, it asks `https://<ADMIN_HOST>/`. Any `2xx` answer means the console is open to
+anyone, and the deploy stops with "the Admin console is open to anyone". The check after `up`
+is the one that counts: if it fails, the new build is already running, so make the Access
+application at once and run the deploy again.
+
+The team is two lists: this Access policy (who may reach the page) and the console's Team page
+(who may sign in, filled by the `staff` command below). Add a new person to both. When someone
+leaves, remove them from both: the Team page ends their console sign-ins at once, and their
+Access session ends after at most 12 hours (or revoke it in **Zero Trust → Users**).
+
+**4. The console's DNS record.** Only the demo needs a new one (`demo-admin` would otherwise go to
+production through `*`, where the name is reserved and answers 404). Production can keep using the
+`*` record, or get its own `admin` record for clarity; both reach the same tunnel.
+
+```bash
+deploy$ cf tunnel login
+deploy$ cf tunnel route dns omnivo-demo demo-admin.omnivosoft.com
+deploy$ cf tunnel route dns omnivo admin.omnivosoft.com            # optional, production
+deploy$ rm /home/deploy/.cloudflared/cert.pem
+```
+
+(`cf` is the function from [A new address on a tunnel](#a-new-address-on-a-tunnel), where the
+by-hand way is too.)
+
+**5. Cloudflare: two rules for the website's cache.** Both rules are for the zone, so each is made
+once and covers both websites. In the dashboard → `omnivosoft.com`:
+
+- **Caching → Cache Rules → Create rule.** Name `Website pages`. **Custom filter expression:**
+  Hostname **is in** `omnivosoft.com` and `demo-site.omnivosoft.com`. **Cache eligibility:**
+  Eligible for cache. **Edge TTL:** "Use cache-control header if present, bypass cache if not".
+  **Browser TTL:** Respect origin. Leave the cache key as it is.
+
+  Cloudflare keeps no HTML page by itself. This rule lets it keep the website's pages, for as
+  long as each page says (`s-maxage`), and nothing that says nothing (`/health`).
+- **Rules → Transform Rules → URL Rewrite → Create rule.** Name `Website home without query`.
+  **Custom filter expression:** Hostname **is in** `omnivosoft.com` and `demo-site.omnivosoft.com`,
+  **and** URI Path **equals** `/`. **Then:** Path **Preserve**; Query **Rewrite to… Static**, with
+  the value **empty**.
+
+  The purge clears the address `https://<SITE_HOST>/`. A link from an advert
+  (`/?utm_source=facebook`) would be a copy of its own at Cloudflare, and the purge would not clear
+  it: its visitors could see the old price for up to 5 minutes. The rewrite takes the query away
+  before the cache, so every `/?…` is the same copy. The browser's address keeps the query, so a
+  script on the page still sees it. (Decision 4 of step 23c planned the cache rule's "Ignore query
+  string" for this. Cloudflare offers that one only on paid plans; this rewrite works on the Free
+  plan. On a paid plan either is fine.)
+
+**6. The purge token (optional, recommended).** Without it, a new price shows within 5 minutes
+instead of seconds.
+
+- The zone id: `omnivosoft.com` → **Overview** → **API** (bottom right) → **Zone ID** (32 hex
+  digits). The same for both stacks.
+- The token: **My Profile → API Tokens → Create Token → Create Custom Token**. Name
+  `omnivo-demo website purge` (one token per stack, so one can be revoked alone). **Permissions:**
+  Zone · Cache Purge · Purge. **Zone Resources:** Include · Specific zone · `omnivosoft.com`. No IP
+  filter (the home IP changes). Cloudflare shows the token once.
+- Put both in that stack's `.env` with `nano .env`, not with `echo`, so the token stays out of
+  the shell's history:
+
+  ```text
+  CLOUDFLARE_ZONE_ID=<the zone id>
+  CLOUDFLARE_PURGE_TOKEN=<the token>
+  ```
+
+  Both or neither: with only one, the worker refuses to start and its log names the missing one.
+  The next deploy uses them, or at once: `docker compose up -d worker`.
+
+**7. Deploy.** Push to `dev` (the demo), check it (step 9), then do steps 1–6 for production and
+merge into `main`. The new `website` container starts with the deploy. On a new stack the website
+shows no pricing section until the first release is published in the console.
+
+**8. Search engines (production only, later).** The website tells search engines not to list it
+while the prices are placeholders. Once the plans and prices in the console are real and
+published, add `SITE_INDEXABLE=true` to `/srv/omnivo/.env` and run `docker compose up -d web`
+(Caddy reads the name when it starts). The demo never sets it.
+
+**9. Checks.** From any computer:
+
+```bash
+$ curl -sI https://demo-site.omnivosoft.com/ | grep -iE '^(cache-control|cf-cache-status|x-robots-tag)'
+```
+
+The first time: `cache-control: public, max-age=0, s-maxage=300`, `cf-cache-status: MISS` (or
+`EXPIRED`), and `x-robots-tag: noindex, nofollow`. Run it again: `HIT`. Then:
+
+- `curl -sI 'https://demo-site.omnivosoft.com/?utm_source=test'` also says `HIT` (the rewrite).
+- `curl -sI https://demo-site.omnivosoft.com/pricing/preview` says `cache-control: no-store`, and
+  `cf-cache-status` is `DYNAMIC` or `BYPASS`, never `HIT`.
+- `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://demo-admin.omnivosoft.com/`
+  prints `302` and an address on `cloudflareaccess.com`.
+- In a browser, `https://demo-admin.omnivosoft.com` asks for your email, then for Cloudflare's code,
+  then shows the console's own sign-in.
+- Publish a release in the console. Within a few seconds the worker's log says so, and the next
+  `curl -sI` of the home page says `MISS` and shows the new price:
+
+  ```bash
+  deploy$ docker compose logs --since 5m worker | grep -i 'pricing page'
+  ```
+
+  "the website's pricing page cleared from the CDN" means it worked. "no CDN purge set up" means
+  step 6 is not done. "website purge … failed" names Cloudflare's answer: a `403` is a token
+  without the Cache Purge right or for another zone.
+
+### When something goes wrong
+
+- **The deploy stops with "the Admin console is open to anyone":** the Access application is
+  missing, or its host name is not exactly `ADMIN_HOST`. Fix it in Zero Trust, then run the deploy
+  again (**Actions → Deploy → Run workflow**, or `./deploy.sh <commit>` on the server).
+- **The deploy stops at "Check the target":** one of the four repository variables of step 2 is
+  missing for that target.
+- **The website has no pricing section:** no release is published yet, or the API is down and the
+  website has never got an answer since it started (`docker compose logs website`).
+- **The console's calls fail after some hours, and a reload fixes it:** the Access session ended
+  (12 hours). The reload signs in to Access again.
+- **The console's sign-in cannot reach the API:** the repository variable `<TARGET>_ADMIN_URL`
+  must be the console's own address (`https://demo-admin.omnivosoft.com`), not the API's. The
+  console calls the API on that address, and the API's own host answers 404 to the staff's paths
+  on purpose. Fix the variable, then deploy again (it is built into the `web` image).
+
+## The Omnivo team (the `staff` command)
+
+People join the console's team only by a command on the server (step 23b). It runs in a one-off
+container of the API's image, with the running API's settings, as the `deploy` user in the
+stack's folder:
+
+```bash
+deploy$ cd /srv/omnivo                    # or /srv/omnivo-demo
+deploy$ export MIGRATOR_DATABASE_URL="postgres://omnivo_migrator:$(grep '^MIGRATOR_DB_PASSWORD=' .env | cut -d= -f2-)@db:5432/omnivo"
+deploy$ read -rs PW                       # type the new person's password, then Enter (nothing shows)
+deploy$ printf '%s' "$PW" | docker compose run --rm -T --no-deps -e MIGRATOR_DATABASE_URL api \
+          node dist/staff-cli.js add --email nusrat@example.com --role super_admin --name "Nusrat Jahan" --password-stdin
+deploy$ unset PW MIGRATOR_DATABASE_URL
+```
+
+- `run --rm` starts a new container from the `api` service (the same image and settings as the
+  running API) and removes it after. `--no-deps` leaves the other containers alone: the database
+  is already running.
+- `-T` gives the command no terminal, so the password can come through the pipe.
+  `--password-stdin` reads it from there, so it never appears in the command line, where `ps`
+  and the shell's history would show it.
+- `-e MIGRATOR_DATABASE_URL` with no value passes the shell's own value. Only the migrator role may
+  add someone to the team. The password in `.env` is hex (`openssl rand -hex`), so it needs no
+  escaping in the address.
+- Someone who already has an Omnivo account (the same email in the ERP) keeps their password: leave
+  out `--name`, `--password-stdin` and the pipe.
+- Roles: `super_admin`, `catalog_manager`, `support`, `finance`. The first person must be a
+  `super_admin`; after that, a super admin changes roles on the Team page.
+- The other commands, with the same `export` first: `node dist/staff-cli.js list`, and
+  `node dist/staff-cli.js reset-two-step --email …` for a super admin who lost both the
+  authenticator app and the recovery codes, when no other super admin can reset them.
+
+Then add the same email to the Access policy (step 3 above). The person's first sign-in to the
+console sets up the authenticator app and shows the 10 recovery codes once.
+
 ## Setting up the two stacks (once, 25 Nov 2026)
 
 The full checklist, with checks after each step and the setup of a new computer, is
@@ -431,7 +666,8 @@ signed out.
 
 3 GB is small for two stacks. One stack used about 1.3 GB after its first deploy, so the two use
 most of the RAM, with the 2 GB swap as a safety net. The demo's job queue is capped at 128 MB
-(`VALKEY_MAXMEMORY`), production's at 256 MB. Check it now and then:
+(`VALKEY_MAXMEMORY`), production's at 256 MB. Step 23c added one more Node server per stack (the
+`website` container), next to the shop's. Check it now and then:
 
 ```bash
 ssh myvps 'free -h; sudo docker stats --no-stream'
@@ -457,3 +693,7 @@ server before many real customers depend on it.
   limiting rules**). The shop's server calls the API inside Docker's network, so the rule never slows the shop.
 - Off-site backups and uptime monitoring.
 - A production server of its own, apart from the demo.
+- A check of Cloudflare Access's token at Caddy. Access lets only the team reach the console's host,
+  but Caddy does not check the `Cf-Access-Jwt-Assertion` header itself. Today that is safe,
+  because the tunnel is the only way in to the server. It would matter if the server ever got an
+  open web port.
````

The new section, "The website and the Admin console", has nine steps. The first four are the ones a deploy needs:
the `.env` line (`compose.yml` and `deploy.sh` stop without `ADMIN_HOST`), the four repository variables (the
deploy's "Check the target" stops without them), the Access application (the check after `up` stops without it), and
the demo's DNS record (without it, `demo-admin` reaches production's shop through `*` and answers 404, so nobody
reaches the demo's console). The other five can come later: the two website rules, the purge token, the search
engines' switch, and the checks.

Why each of the less obvious lines is there:

- **The Access policy lists emails, and the login method is a one-time PIN.** The team is a few people with company
  email addresses; a PIN by email needs no identity provider to set up. The session lasts 12 hours, like the
  console's own sign-in, so neither one ends in the middle of the other's day.
- **Two lists of people.** Access decides who may reach the page; the console's Team page decides who may sign in.
  Someone removed from the team on the Team page is signed out of the console at once, but their Access session runs
  to its end, so the runbook says to remove them from both.
- **One purge token per stack, with only "Cache Purge" on one zone.** The token is the only Cloudflare secret on the
  server. With only that right, a stolen token can do no more than clear the cache. One per stack means the demo's
  can be revoked without breaking production's purge.
- **`nano .env`, not `echo … >> .env`, for the token.** A command line goes into the shell's history file; a line
  typed in an editor does not.
- **`SITE_INDEXABLE` needs `docker compose up -d web`.** Caddy reads `{$SITE_INDEXABLE}` once, when it reads the
  Caddyfile (part 5). Compose recreates `web` when its environment changes, so `up -d` is enough; a `restart` would
  keep the old environment.
- **The checks use `cf-cache-status`.** It is Cloudflare's own header: `MISS` the first time, `HIT` once the copy is
  kept, `DYNAMIC` or `BYPASS` for a page it may not keep. The second `curl` with `?utm_source=test` answering `HIT`
  is the proof that the rewrite works.
- **The troubleshooting list** covers the failures a person will see first: the deploy's two stops, an empty pricing
  section on a new stack (no release yet), the console's calls failing after 12 hours (Access), and a console built
  with the wrong address (it would call the API's host, which answers 404 to the staff's paths on purpose).

"Not on this server yet" gets the open point from part 5: Caddy does not check Access's token itself. It is safe
while the tunnel is the server's only way in.

```diff
@@ -32,8 +32,9 @@ DNS page.
 | `https://mail.omnivosoft.com` | Mailpit: every email production sends lands here; nothing is really sent yet | You (user `tester`) |
 | `https://<subdomain>.omnivosoft.com` | Each workspace's own online shop (`apps/shop` with `SHOP_SOURCE=api`), for example `https://nirvorshop.omnivosoft.com`. One wildcard DNS record (`*`) sends every name that has no record of its own to the production tunnel. A name with no launched shop shows "No shop has this address" | The workspaces' shoppers |
 | `https://shop.omnivosoft.com` | The same shop server with no shop of its own (`shop` is reserved). Only `/health` is used, by the deploy's check | The deploy |
-| `https://omnivosoft.com` | The marketing website (`apps/website`). Static files in the `web` image. Not listed by search engines yet (placeholder prices) | Visitors |
+| `https://omnivosoft.com` | The marketing website (`apps/website`), its own server (the `website` container) since step 23c. Its pricing section comes from the newest release of the plans; Cloudflare keeps the home page for 5 minutes, and Publish clears it. Not listed by search engines until production's `.env` says `SITE_INDEXABLE=true` | Visitors |
 | `https://www.omnivosoft.com` | Redirects to `https://omnivosoft.com` | Visitors who type `www` |
+| `https://admin.omnivosoft.com` | The Admin console (`apps/admin`): the plans, releases and team. Behind Cloudflare Access (the team's emails only), then the console's own sign-in. Its `/staff-auth/*` and `/admin/*` go to the API; the API's own host answers 404 to them. It reaches the production tunnel through the `*` record (or its own `admin` record) | The Omnivo team |
 
 ### Demo (deployed from `dev`)
 
@@ -44,7 +45,8 @@ DNS page.
 | `https://demo-files.omnivosoft.com` | The demo's file storage | The browser, by itself |
 | `https://demo-mail.omnivosoft.com` | The demo's Mailpit | You and testers (user `tester`) |
 | `https://demo-shop.omnivosoft.com` | The mock shop of the `dev` code (`SHOP_SOURCE=mock`): made-up products, orders kept in memory only. The demo's workspaces get no real shop: their "View shop" link goes to `<subdomain>.demo-shop.omnivosoft.com`, which does not answer | You, testers and the designer |
-| `https://demo-site.omnivosoft.com` | The marketing website of the `dev` code. Its "Sign in" and "Start free trial" go to the demo app | You and the designer |
+| `https://demo-site.omnivosoft.com` | The marketing website of the `dev` code, with the demo's plans. Its "Sign in" and "Start free trial" go to the demo app | You and the designer |
+| `https://demo-admin.omnivosoft.com` | The demo's Admin console, behind its own Cloudflare Access application. Publishing here changes only the demo website's prices | The Omnivo team |
 
 The names are one level below the domain. Cloudflare's free HTTPS certificate covers
 `*.omnivosoft.com` only, so `api.demo.omnivosoft.com` (two levels) would show a certificate
@@ -61,13 +63,21 @@ The API addresses are also built into the apps and the server settings:
   `https://demo-api.omnivosoft.com` is `DEMO_API_URL`. Each is built into its app's JavaScript, so
   changing one needs a new build.
 - `https://app.omnivosoft.com` is `PRODUCTION_APP_URL`, and `https://demo.omnivosoft.com` is
-  `DEMO_APP_URL`. Each is built into its website's pages (`PUBLIC_APP_URL`), for "Sign in" and
-  "Start free trial".
+  `DEMO_APP_URL`: the GitHub environments' links. The website reads its stack's app address when
+  it starts (`APP_URL`, made from `APP_HOST` in `compose.yml`), for "Sign in", "Start free trial"
+  and the plans' buttons. Since step 23c nothing is built into the website.
+- `https://admin.omnivosoft.com` is `PRODUCTION_ADMIN_URL`, and `https://omnivosoft.com` is
+  `PRODUCTION_SITE_URL` (the demo's: `DEMO_ADMIN_URL`, `DEMO_SITE_URL`). Both are built into the
+  console in the `web` image: it calls the API on its own address, and the website's is the start
+  of its preview link.
 - Each stack's `.env` (`/srv/omnivo/.env`, `/srv/omnivo-demo/.env`) has `APP_HOST`, `API_HOST`,
-  `FILES_HOST`, `MAIL_HOST`, `SHOP_HOST` and `SITE_HOST`, and `SHOP_BASE_DOMAIN`, the end of every
-  workspace's shop address (`omnivosoft.com` in production, `demo-shop.omnivosoft.com` in the demo).
+  `FILES_HOST`, `MAIL_HOST`, `SHOP_HOST`, `SITE_HOST` and `ADMIN_HOST`, and `SHOP_BASE_DOMAIN`, the
+  end of every workspace's shop address (`omnivosoft.com` in production, `demo-shop.omnivosoft.com`
+  in the demo).
 - Renaming an address means: a new tunnel route in Cloudflare, the `.env` line, the GitHub
-  variable, and a new deploy. Do all of them together.
+  variable, and a new deploy. Do all of them together. Renaming the console's host also means its
+  Access application; renaming the website's host, the two website rules (the Cache Rule and the
+  URL rewrite).
 
 ## Free for later
 
@@ -80,9 +90,9 @@ The API addresses are also built into the apps and the server settings:
 
 | Service | Where | What it holds |
 | --- | --- | --- |
-| Cloudflare | `dash.cloudflare.com` | The domain, its DNS records, HTTPS, and the tunnels (**Zero Trust → Networks → Tunnels → omnivo** and **omnivo-demo**) |
+| Cloudflare | `dash.cloudflare.com` | The domain, its DNS records, HTTPS, and the tunnels (**Zero Trust → Networks → Tunnels → omnivo** and **omnivo-demo**). Since step 23c also: the two Access applications for the consoles (**Zero Trust → Access → Applications**), the website's Cache Rule and URL rewrite rule, and one API token per stack that may only clear the cache (**My Profile → API Tokens**) |
 | GitHub | `github.com/AlEkramHossainAbir/Omnivo` | The code, CI and the deploys (**Actions**), the deploy secrets (repository secrets `VPS_*`), the `demo` and `production` environments |
-| GitHub Container Registry | `ghcr.io/alekramhossainabir/omnivo-api`, `omnivo-migrate`, `omnivo-web`, `omnivo-shop` | The built images the server runs |
+| GitHub Container Registry | `ghcr.io/alekramhossainabir/omnivo-api`, `omnivo-migrate`, `omnivo-web`, `omnivo-shop`, `omnivo-website` | The built images the server runs |
 | The VPS | The VPS access sheet (not in the repo) | The server itself. Only SSH is open |
 
 ## When something changes
```

The addresses page gets the two consoles, the website's new way of running, the four new repository variables,
`ADMIN_HOST` among each stack's host names, the new image, and the Cloudflare pieces 23c adds (two Access
applications, two website rules, the purge tokens). [demo-production-rollout.en.md](demo-production-rollout.en.md) is
not changed: it is the record of the one-time setup of 25–27 Nov 2026, and its "Where things stand" table is dated.
The 23c setup is its own section in the runbook.

### Checks for part 6

```bash
pnpm exec prettier --check docs/vps-deploy.en.md docs/domains.en.md
docker run --rm -v "$PWD/infra/staging:/mnt:ro" koalaman/shellcheck:stable /mnt/deploy.sh
```

Not run, because they need the real Cloudflare account and server: every step of the runbook's new section. The
first deploy of 23c is its test; each step ends with a check that says whether it worked.

<!-- END PART 23c.6 -->

<!-- PART 23c.7 -->

## Part 7: Run it and check it

Every check ran once on the whole repo, in the order CI runs them, after part 6. The run found no bug in 23c's code,
and nothing had to be generated again. The only failures were five tests of the ERP app's Playwright suite, all at
phone size, in files 23c does not touch (`quotations`, `storefront-payouts` and `storefront`; 23c changes nothing in
`apps/app`): four ran past their time limit on a busy machine, and one clicked an "Add" button while its list was
drawn twice. All five passed when run again on their own, at both sizes.

### The API description

`pnpm test:openapi` passed without generating the file again. 23c adds no route: the website calls the routes 23a
made (`GET /public/v1/plans`, `POST /public/v1/plans/preview`), the purge is a job, not a route, and the only contract
change (`demo-admin` among the reserved shop names, part 5) is a value in a list, which the API description does not
show.

### The bundle

No budget changes. 23c adds nothing to the ERP app or the console's first load: its new code is the API's purge job
(part 1), the website (its own app, with no budget: it is drawn on its server, and its only script on the home page is
the book's, which loads after the text), and files on the servers.

### Try it

No new migration. The worker's three Cloudflare settings stay out of `.env` on a developer's computer: without them it
clears nothing and logs that it has nothing to clear. The console shows its preview button only when it knows the
website's address. Vite reads it from the console's own `.env.local` (git ignores every `.env.*` but the examples):

```bash
pnpm install
echo 'VITE_WEBSITE_URL=http://localhost:4341' > apps/admin/.env.local
pnpm dev   # API 3000, app 5173, console 5174, website 4341
```

- [ ] Open `http://localhost:4341` before any release is published: no pricing section and no "Pricing" link in
      the menu. `curl -sI http://localhost:4341/` says `cache-control: public, max-age=0, s-maxage=300`.
- [ ] In the console (`http://localhost:5174`), add two plans with a monthly and a yearly price each, and publish
      them. Reload the website: the pricing section shows both cards, and Yearly shows the yearly prices per month.
      The worker's terminal says "release 1: no CDN purge set up, nothing to clear".
- [ ] A plan's button goes to `http://localhost:5173/sign-up?plan=<code>`; "Sign in" goes to the app.
- [ ] Change a price in the console without publishing. On the Publish page, "Preview on the website", then "Open
      the preview": a new tab shows the draft's prices under the preview banner. The website's home page still shows
      the published ones.
- [ ] Change the price again and reload the preview tab: it shows the newest draft (the token stays in the address).
- [ ] Stop the API. Reload the home page: the same pricing section, and `curl -sI` now says `s-maxage=30`. Restart
      the website with the API still stopped: the page has no pricing section. Start the API again.
- [ ] Open a preview link with its last character changed: "This preview link no longer works".
- [ ] At 390px wide, the pricing section and the preview page fit without sideways scrolling.
- [ ] On the server, after the deploy: the runbook's "Checks" (step 9 of "The website and the Admin console").

## What comes next

- **23c.7 (on request):** the docs: `docs/build-plan.bn.md` step ২৩ (23c done; section ৯'s line for steps ২২–২৪
  stays open until step 24), `docs/system-design.bn.md` §13.3 (the website's server, the purge, the preview page,
  the console behind Access), and `CLAUDE.md`: the "Platform routes and plans" section (23c is built; the console
  is deployed at `admin.` and `demo-admin.omnivosoft.com`) and the "Chosen … Halkhata" paragraph, which still says
  the website is static and reads `PUBLIC_APP_URL` and `src/data/plans.ts`.
- **On the server, once:** the runbook's new section, demo first. The Access application must exist before the
  merge into `main` (part 6).
- **Points left for a decision:**
  - Caddy does not check Access's token (`Cf-Access-Jwt-Assertion`) on the console's host (part 5). It is safe while
    the tunnel is the only way in.
  - The "Talk to us" address (`mailto:sales@omnivo.app`, `SALES_HREF` in `src/data/pricing.ts`, part 2) is a
    placeholder until the team has an email address on the domain.
  - The prices in the console are placeholders until the team sets the real ones; the website stays `noindex` until
    then (`SITE_INDEXABLE`).
- **Step 24:** entitlements (`can()`, `limit()`), the workspaces list and the coupons in the console, and the plan
  flow that reads `?plan=<code>` at sign-up.
