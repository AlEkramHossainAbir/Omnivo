import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { OutboxEventType } from '@omnivo/db';
import { type Job, UnrecoverableError, Worker } from 'bullmq';

import { BillingSweep } from '../billing/billing-sweep.js';
import { FreePlanSweep } from '../billing/free-plan-sweep.js';
import { SubscriptionReminders } from '../billing/subscription-reminders.js';
import {
  type OutboxEvent,
  outboxPayloadSchemas,
  PermanentJobError,
} from '../common/outbox/outbox.js';
import { runWithRequest } from '../common/request/request-context.js';
import { runWithTenant } from '../common/tenant/tenant-context.js';
import type { WorkerConfig } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import { WorkspaceCleanup } from '../platform/workspace-cleanup.js';
import { ReportScheduleSweep } from '../reports/report-schedule-sweep.js';
import { PendingOrderSweep } from '../storefront/orders/pending-order-sweep.js';
import { ShipmentPoll } from '../storefront/shipping/shipment-poll.js';
import { DomainCheck } from '../storefront/domains/domain-check.js';
import { LogoIcons } from '../storefront/logo-icons.js';
import { SyncLogCleanup } from '../sync/sync-log-cleanup.js';
import { EventHandlers } from './handlers.js';
import { OutboxRelay } from './outbox-relay.js';
import {
  eventJobDataSchema,
  type EventJobData,
  BILLING_SWEEP,
  DOMAIN_CHECK,
  FREE_PLAN_SWEEP,
  isOutboxEventType,
  OUTBOX_CLEANUP,
  PENDING_ORDER_SWEEP,
  QUEUE_NAMES,
  Queues,
  REPORT_SCHEDULE_SWEEP,
  SHIPMENT_POLL,
  SUBSCRIPTION_REMINDERS,
  WORKSPACE_CLEANUP,
} from './queues.js';

// How many jobs of one queue run at the same time in one worker process. Jobs spend most of their
// time waiting (for SMTP, for Postgres), so a few in parallel use one CPU well.
const CONCURRENCY = 5;

// Takes jobs from the queues and runs the matching handler, inside the event's tenant.
@Injectable()
export class JobRunner implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(JobRunner.name);
  private workers: Worker[] = [];

  constructor(
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly handlers: EventHandlers,
    private readonly queues: Queues,
    private readonly relay: OutboxRelay,
    private readonly syncLog: SyncLogCleanup,
    private readonly reportSweep: ReportScheduleSweep,
    private readonly orderSweep: PendingOrderSweep,
    private readonly shipmentPoll: ShipmentPoll,
    private readonly domainCheck: DomainCheck,
    private readonly freePlanSweep: FreePlanSweep,
    private readonly billingSweep: BillingSweep,
    private readonly reminders: SubscriptionReminders,
    private readonly logoIcons: LogoIcons,
    private readonly cleanup: WorkspaceCleanup,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    this.workers = QUEUE_NAMES.map((name) => {
      const worker = new Worker(name, (job) => this.process(job), {
        connection: { url: this.config.redisUrl },
        concurrency: CONCURRENCY,
      });
      // Without an 'error' listener, a lost Redis connection would be an unhandled 'error' event
      // and crash the process. BullMQ reconnects by itself; we only log.
      worker.on('error', (error) => {
        this.logger.warn(`queue ${name}: ${error.message}`);
      });
      return worker;
    });
    await this.queues.scheduleCleanup();
    await this.queues.scheduleReportSweep();
    await this.queues.schedulePendingOrderSweep();
    await this.queues.scheduleShipmentPoll();
    await this.queues.scheduleDomainCheck();
    await this.queues.scheduleFreePlanSweep();
    await this.queues.scheduleBillingSweep();
    await this.queues.scheduleSubscriptionReminders();
    await this.queues.scheduleWorkspaceCleanup();
    // Shop favicons: the icons of logos uploaded before the image job made them. Not awaited: a
    // slow storage must not hold up the worker's start, and run() never throws for one shop
    void this.logoIcons.run().then(
      (made) => {
        if (made > 0) this.logger.log(`logo icons: ${String(made)} made`);
      },
      (error: unknown) => {
        this.logger.warn(`logo icons: ${String(error)}`);
      },
    );
  }

  // close() stops taking new jobs and waits for the running ones, before the database closes
  async beforeApplicationShutdown(): Promise<void> {
    await Promise.all(this.workers.map((worker) => worker.close()));
  }

  private async process(job: Job): Promise<void> {
    if (job.name === OUTBOX_CLEANUP) {
      const deleted = await this.relay.deletePublished();
      this.logger.log(`outbox cleanup: ${String(deleted)} old rows deleted`);
      // Step 18a: the same hour, the sync change log's lines older than 30 days
      const pruned = await this.syncLog.deleteOld();
      this.logger.log(`sync log cleanup: ${String(pruned)} old lines deleted`);
      // Step 18b: and the answers to pushed commands older than 30 days
      const answers = await this.syncLog.deleteOldAnswers();
      this.logger.log(`sync answers cleanup: ${String(answers)} old answers deleted`);
      return;
    }
    // Step 21c: no retries of its own; a sweep that failed is the next one, 5 minutes later
    if (job.name === REPORT_SCHEDULE_SWEEP) {
      const handed = await this.reportSweep.run();
      if (handed > 0) this.logger.log(`report schedules: ${String(handed)} runs handed over`);
      return;
    }
    // Step 27a: like the report sweep, no retries of its own; the next one is 5 minutes later
    if (job.name === PENDING_ORDER_SWEEP) {
      const deleted = await this.orderSweep.run();
      if (deleted > 0) this.logger.log(`shop orders: ${String(deleted)} without a code deleted`);
      return;
    }
    // Step 28a: like the sweeps, no retries of its own; the next poll is 15 minutes later
    if (job.name === SHIPMENT_POLL) {
      const asked = await this.shipmentPoll.run();
      if (asked > 0) this.logger.log(`parcels: asked the couriers about ${String(asked)}`);
      return;
    }
    // Step 29f: like the couriers' poll, no retries of its own; the next check is 5 minutes later
    if (job.name === DOMAIN_CHECK) {
      const asked = await this.domainCheck.run();
      if (asked > 0) this.logger.log(`domains: asked Cloudflare about ${String(asked)}`);
      return;
    }
    // Step 24a: like the sweeps, no retries of its own; the next one is an hour later
    if (job.name === FREE_PLAN_SWEEP) {
      const moved = await this.freePlanSweep.run();
      if (moved > 0) this.logger.log(`subscriptions: ${String(moved)} ended trials on Free`);
      return;
    }
    // Step 24b: like the sweeps, no retries of its own; the next one is 5 minutes later
    if (job.name === BILLING_SWEEP) {
      const { started, asked } = await this.billingSweep.run();
      if (started > 0) this.logger.log(`subscriptions: ${String(started)} paid periods started`);
      if (asked > 0) this.logger.log(`subscriptions: asked about ${String(asked)} payment tries`);
      return;
    }
    // Step 24d: like the sweeps, no retries of its own; the next one is an hour later, and still
    // finds the day's reminders due (their rows say which went already)
    if (job.name === SUBSCRIPTION_REMINDERS) {
      const queued = await this.reminders.run();
      if (queued > 0) this.logger.log(`subscriptions: ${String(queued)} reminders queued`);
      return;
    }
    // Step 41: no retries of its own, like the sweeps; the next run is an hour later. Off and
    // dry_run return at once (WORKSPACE_CLEANUP_MODE is read on every run)
    if (job.name === WORKSPACE_CLEANUP) {
      const done = await this.cleanup.run();
      if (done.warned + done.kept + done.deleted + done.signups > 0) {
        this.logger.log(`cleanup: ${JSON.stringify(done)}`);
      }
      return;
    }
    // A job we cannot read will never become readable: no retries
    if (!isOutboxEventType(job.name)) throw new UnrecoverableError(`Unknown job ${job.name}`);
    const data = eventJobDataSchema.safeParse(job.data);
    if (!data.success) throw new UnrecoverableError(`Job ${String(job.id)} has broken data`);
    await this.dispatch(job, job.name, data.data);
  }

  // The schema and the handler are both picked by the same `type`, so the payload that reaches a
  // handler is the one its event type promises. worker/handlers.ts checks the wiring at compile
  // time: each event type maps to a handler of exactly that type.
  private async dispatch(job: Job, type: OutboxEventType, data: EventJobData): Promise<void> {
    const payload = outboxPayloadSchemas[type].safeParse(data.payload);
    if (!payload.success) throw new UnrecoverableError(`${type} ${data.eventId}: broken payload`);
    const event: OutboxEvent<OutboxEventType> = {
      id: data.eventId,
      tenantId: data.tenantId,
      type,
      payload: payload.data,
      requestId: data.requestId,
    };
    const handler = this.handlers.for(type);
    // Every log line names the event and the tenant (system-design §4.5), never the payload
    const label = `${type} ${event.id} (tenant ${event.tenantId})`;
    const started = performance.now();

    try {
      await this.inContext(event, () => handler.handle(event));
      this.logger.log(`${label} done in ${String(Math.round(performance.now() - started))} ms`);
    } catch (error) {
      // attemptsMade counts the attempts that already failed, not this one — hence + 1
      const permanent = error instanceof PermanentJobError;
      const lastAttempt = permanent || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      this.logger.warn(
        `${label} failed (attempt ${String(job.attemptsMade + 1)}): ${String(error)}`,
      );
      if (lastAttempt && handler.onGiveUp) {
        const onGiveUp = handler.onGiveUp.bind(handler);
        // A failure here must not hide the real error, which BullMQ stores on the job
        await this.inContext(event, () => onGiveUp(event)).catch((giveUpError: unknown) => {
          this.logger.error(`${label} onGiveUp failed: ${String(giveUpError)}`);
        });
      }
      throw permanent ? new UnrecoverableError(error.message) : error;
    }
  }

  // The same context an HTTP request has: the tenant (for withTenant, audit, emit) and, when the
  // event came from a request, that request's id (for audit rows)
  private inContext<R>(event: OutboxEvent<OutboxEventType>, fn: () => Promise<R>): Promise<R> {
    return runWithTenant(event.tenantId, () =>
      event.requestId === null
        ? fn()
        : runWithRequest({ id: event.requestId, ipAddress: null, userAgent: null }, fn),
    );
  }
}
