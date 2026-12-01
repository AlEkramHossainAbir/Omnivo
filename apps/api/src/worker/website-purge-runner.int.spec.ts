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
