import { Inject, Injectable } from '@nestjs/common';
import { memberships, storefrontOrderLines, storefrontOrders, tenants, users } from '@omnivo/db';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { EventHandler, OutboxEvent } from '../../common/outbox/outbox.js';
import { getTenantId } from '../../common/tenant/tenant-context.js';
import type { WithTenant } from '../../common/tenant/with-tenant.js';
import type { WorkerConfig } from '../../config.js';
import { CONFIG, WITH_TENANT } from '../../infra/tokens.js';
import { MailService } from '../../mail/mail.service.js';
import { shopOrderEmail } from '../../mail/shop-order-email.js';
import { permissionHolders } from '../../rbac/holds-permission.js';
import { waitsForCall } from './order-view.js';

type Event = OutboxEvent<'storefront.order_email'>;

// Step 37: one email per new shop order to the people whose bell rang (M1): the owners and the
// members with storefront.order.read, minus anyone who turned the emails off (M2), anyone whose
// account is turned off, and anyone removed from the workspace. Everything is read in the
// workspace's own transaction when the job runs, never copied into the event, so an order
// cancelled or packed in the meantime sends nothing, and a choice changed a second ago counts.
// Like every email job, sending is the last step: a crash after the mail server took some of them
// sends those again on the retry, which is better than never.
@Injectable()
export class ShopOrderEmailHandler implements EventHandler<'storefront.order_email'> {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: MailService,
  ) {}

  async handle(event: Event): Promise<void> {
    const tenantId = getTenantId();

    const job = await this.withTenant(async (tx) => {
      const [order] = await tx
        .select()
        .from(storefrontOrders)
        .where(
          and(
            eq(storefrontOrders.tenantId, tenantId),
            eq(storefrontOrders.id, event.payload.orderId),
          ),
        );
      // Gone, or someone already acted on it (packed, cancelled): the email would only send
      // someone to do what is done
      if (order?.orderNo == null || order.status !== 'confirmed') return null;

      // The pieces, as the Shop orders list counts them ("3 items")
      const [count] = await tx
        .select({ items: sql<number>`coalesce(sum(${storefrontOrderLines.quantity}), 0)::int` })
        .from(storefrontOrderLines)
        .where(
          and(
            eq(storefrontOrderLines.tenantId, tenantId),
            eq(storefrontOrderLines.orderId, order.id),
          ),
        );

      const [workspace] = await tx
        .select({ name: tenants.name })
        .from(tenants)
        .where(eq(tenants.id, tenantId));

      // The owners and every member whose role has the permission, by the API's own rules
      const holders = [...(await permissionHolders(tx, 'storefront.order.read'))];
      const people =
        holders.length === 0
          ? []
          : await tx
              .select({ email: users.email, fullName: users.fullName, language: users.language })
              .from(users)
              .innerJoin(
                memberships,
                and(
                  eq(memberships.userId, users.id),
                  eq(memberships.tenantId, tenantId),
                  isNull(memberships.deletedAt),
                ),
              )
              .where(
                and(
                  inArray(users.id, holders),
                  eq(memberships.shopOrderEmails, true),
                  isNull(users.deletedAt),
                  isNull(users.disabledAt),
                ),
              );

      return {
        order,
        items: count?.items ?? 0,
        workspace: workspace?.name ?? '',
        people,
      };
    });
    if (job === null || job.people.length === 0) return;

    const { order } = job;
    const orderNo = order.orderNo ?? '';
    for (const person of job.people) {
      await this.mail.send(
        shopOrderEmail({
          to: person.email,
          language: person.language ?? 'en',
          name: person.fullName,
          workspace: job.workspace,
          orderNo,
          total: order.total,
          items: job.items,
          zone: order.zoneName,
          payment: order.paymentMethod,
          waitsForCall: waitsForCall(order),
          orderUrl: `${this.config.appOrigin}/storefront/orders/${order.id}`,
        }),
      );
    }
  }
}
