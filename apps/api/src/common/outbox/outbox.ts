import { SUBSCRIPTION_REMINDER_KINDS } from '@omnivo/contracts';
import { type OutboxEventType, outboxEvents } from '@omnivo/db';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

import { currentRequest } from '../request/request-context.js';
import type { Transaction } from '../tenant/with-tenant.js';

// What each event carries: ids, never copies of data. The worker reads the current rows when the
// job runs, so a payload cannot go stale, and nothing private (an email, a token) sits in the
// outbox table, in Redis or in a backup. satisfies: a new event type without a schema does not
// compile.
export const outboxPayloadSchemas = {
  'workspace.created': z.object({ userId: z.uuid() }),
  // Only who: the email_verifications row says the rest, and the link's token is made by the worker
  'account.verification_requested': z.object({ userId: z.uuid() }),
  'workspace.setup_requested': z.object({ userId: z.uuid() }),
  // actorUserId: who sent or resent it — their name goes in the email, and they hear if it fails
  'invitation.issued': z.object({ invitationId: z.uuid(), actorUserId: z.uuid() }),
  // inviterId is null when the invitation's creator is unknown (an old row)
  'member.joined': z.object({ membershipId: z.uuid(), inviterId: z.uuid().nullable() }),
  // Nothing to carry: the workspace is the event's tenant, and its business type is on its row
  'workspace.chart_requested': z.object({}),
  // The report_exports row says which report, which dates and for whom. scheduleId (step 21c): the
  // file is for a scheduled report email, so it goes by email instead of the bell.
  'report.export_requested': z.object({ exportId: z.uuid(), scheduleId: z.uuid().optional() }),
  // Like the chart's: the workspace and its business type say everything
  'workspace.catalog_requested': z.object({}),
  // The product_imports row says which file, and who uploaded it
  'product.import_requested': z.object({ importId: z.uuid() }),
  // A posting took these variants down to their reorder level in this warehouse (step 13). The
  // worker counts them again when it runs: one that was refilled meanwhile is not reported.
  'stock.below_reorder': z.object({
    warehouseId: z.uuid(),
    variantIds: z.array(z.uuid()).min(1).max(500),
  }),
  // Like the chart's: the workspace and its business type say everything (step 14)
  'workspace.stock_accounts_requested': z.object({}),
  // Like the chart's: the rates are the same for every workspace (step 15a)
  'workspace.tax_rates_requested': z.object({}),
  // Step 16: the document_files row holds the look to draw (its model)
  'document.file_requested': z.object({ fileId: z.uuid() }),
  // The document_emails row says what to send; the file is the PDF to attach, drawn by the email
  // job itself when it is not ready yet (the customer should not wait on a second queue)
  'document.email_requested': z.object({ emailId: z.uuid(), fileId: z.uuid() }),
  // Step 20a: a POS sale took stock below zero when it was posted. The sale's lines say what and
  // where (short_quantity, short_serials); the worker tells the people who put stock right.
  'pos.sold_short': z.object({ saleId: z.uuid() }),
  // Step 20b: a shift's closing count was further from the expected cash than its register's
  // limit. The shift's row has the numbers; the worker tells the managers.
  'pos.shift_variance': z.object({ shiftId: z.uuid() }),
  // Cost floor: a POS sale had `count` lines below their buying price. The count is in the event
  // because it depends on the cost and the margin of that moment, which the sale does not keep.
  'pos.sold_below_cost': z.object({ saleId: z.uuid(), count: z.number().int().positive() }),
  // Step 21c: a scheduled report is due. runAt is the run it stands for: the period is worked out
  // from its day, not from the moment the job happens to run.
  'report.schedule_due': z.object({ scheduleId: z.uuid(), runAt: z.iso.datetime() }),
  // Step 21c: a scheduled report's file is ready; email it to the person it was made for
  'report.schedule_email': z.object({ exportId: z.uuid(), scheduleId: z.uuid() }),
  // Step 26g: a shop photo's upload was confirmed. Its storefront_images row (processing) and its
  // attachment say everything; the worker makes the shop's WebP files from the original
  'storefront.image_uploaded': z.object({ imageId: z.uuid() }),
  // Step 27a: a shop order got its right phone code. The order's row has the rest; the worker rings
  // the bell (and, from 27b, makes the sales order). Never the tracking token: that is a secret,
  // and it went to the buyer by SMS, straight from the API
  'storefront.order_confirmed': z.object({ orderId: z.uuid() }),
  // Step 27d: one payment try was paid. Its row has the rest (amount, the gateway's numbers); the
  // worker makes the posted money receipt. Never the val_id or the store's account
  'storefront.payment_paid': z.object({ paymentId: z.uuid() }),
  // Step 28a: one parcel in `booking`. Its row has the rest (the account, the invoice, the amount);
  // the worker reads the order's name, phone and address when it calls. Never the account's keys
  'storefront.shipment_requested': z.object({ shipmentId: z.uuid() }),
  // Step 29f: the storefront_domains row. The worker reads its name and status when it runs: a
  // domain removed meanwhile is nothing to do
  'storefront.domain_requested': z.object({ domainId: z.uuid() }),
  // Step 29f: Cloudflare's id of the removed domain's custom hostname, the only thing left of the
  // row (an id, not data). Sent only when the worker had made one
  'storefront.domain_removed': z.object({ cfHostnameId: z.string().min(1).max(64) }),
  // Step 24b: one subscription payment, paid. Its row has the rest (the lines, the money, the
  // receipt number); the worker draws its PDF. Never the gateway's val_id
  'billing.payment_paid': z.object({ paymentId: z.uuid() }),
  // Step 24b: the same payment once its PDF is stored (receipt_file_key). The worker emails it
  'billing.receipt_email': z.object({ paymentId: z.uuid() }),
  // Step 24d: which reminder. The end it counts to, so the worker can tell it is still true (a
  // payment or more days move the end); the people and their languages are read when it sends
  'billing.reminder_email': z.object({
    kind: z.enum(SUBSCRIPTION_REMINDER_KINDS),
    day: z.number().int(),
    endsAt: z.iso.datetime(),
    toFree: z.boolean(),
  }),
  // Step 37: the order only. Never the shopper's name or phone (M4); the worker reads the order and
  // the people when it sends, so an order cancelled in between sends nothing
  'storefront.order_email': z.object({ orderId: z.uuid() }),
  // Step 41: the warning's row only. The dates, the workspace and its owners are read when it
  // sends, so a warning closed by a sign-in in between sends nothing
  'workspace.deletion_warning': z.object({ noticeId: z.uuid() }),
  // Step 44a: this chat has messages to send. The worker reads them in order; never the text here
  'chat.message_queued': z.object({ conversationId: z.uuid(), messageId: z.uuid() }),
  // A customer started to wait (never one event per message of theirs)
  'chat.waiting': z.object({ conversationId: z.uuid() }),
  'chat.photo_received': z.object({ messageId: z.uuid() }),
  // Step 44b: the AI should answer this chat. Never the text: the worker reads the messages
  'chat.assistant_due': z.object({ conversationId: z.uuid() }),
} satisfies Record<OutboxEventType, z.ZodObject>;

export type OutboxPayload<T extends OutboxEventType> = z.output<(typeof outboxPayloadSchemas)[T]>;

// An event as the worker's handlers see it: the outbox row with a checked payload
export interface OutboxEvent<T extends OutboxEventType> {
  id: string;
  tenantId: string;
  type: T;
  payload: OutboxPayload<T>;
  requestId: string | null;
}

// Hand work to the worker. Call it with the SAME transaction that makes the change: if the change
// rolls back, the event is gone too, and if it commits, the event is safely stored — even if the
// process dies a millisecond later. Never publish to the queue straight from a request.
export async function emit<T extends OutboxEventType>(
  tx: Transaction,
  type: T,
  payload: OutboxPayload<T>,
): Promise<void> {
  await tx.insert(outboxEvents).values({
    // Like audit(): the tenant comes from the transaction's own context, so the event always
    // belongs to the tenant whose data changed. Without a context: NULL → NOT NULL error.
    tenantId: sql`NULLIF(current_setting('app.tenant_id', true), '')::uuid`,
    type,
    // parse drops any field the schema does not know. A caller cannot slip extra data (a name, an
    // email) into the outbox by passing a wider object.
    payload: outboxPayloadSchemas[type].parse(payload),
    requestId: currentRequest()?.id ?? null,
  });
}

// What the worker does with one event type. Handlers live in their feature folder (invitations/,
// setup/) and know nothing about BullMQ; worker/handlers.ts wires each one to its event type.
export interface EventHandler<T extends OutboxEventType> {
  // Runs inside the event's tenant context (getTenantId() works). Must be idempotent: a job can
  // run twice (a retry after a crash), and the second run must not send, create or count anything
  // twice.
  handle(event: OutboxEvent<T>): Promise<void>;
  // Runs once, after the last attempt failed — to record the failure where a person will see it
  onGiveUp?(event: OutboxEvent<T>): Promise<void>;
}

// Throw this when running the job again cannot help (the data it needs is gone or broken). The
// worker then skips the remaining retries and goes straight to onGiveUp.
export class PermanentJobError extends Error {
  override readonly name = 'PermanentJobError';
}
