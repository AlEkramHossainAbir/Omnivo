import { Inject, Injectable } from '@nestjs/common';
import {
  compareMoney,
  countryName,
  type ShopCartQuote,
  type ShopCheckoutSettings,
  shopCouponCodeSchema,
  type ShopOrderPlaced,
  shopOrderRequestSchema,
} from '@omnivo/contracts';
import { chatConversations, chatMessages, chatOrderDrafts, storefrontOrders } from '@omnivo/db';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';

import { getTenantId } from '../../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../../common/tenant/with-tenant.js';
import type { Config } from '../../../config.js';
import { CONFIG, WITH_TENANT } from '../../../infra/tokens.js';
import { waitsForCall } from '../../orders/order-view.js';
import { ShopOrdersService } from '../../orders/shop-orders.service.js';
import { PublicStorefrontService } from '../../public-storefront.service.js';
import { shopUrl } from '../../shop-url.js';
import type { AssistantShop } from './assistant-shop.js';
import { placedText, summaryText } from './assistant-words.js';

type Draft = typeof chatOrderDrafts.$inferSelect;

// What the model may send. null: leave it as it is saved
export const draftPatchSchema = z.object({
  lines: z
    .array(z.object({ id: z.string(), quantity: z.number() }))
    .nullable()
    .describe('The whole list of products, not only the new one. [] empties the order'),
  name: z.string().nullable(),
  phone: z.string().nullable().describe('The mobile number for the delivery, 01…'),
  address: z.string().nullable().describe('House, road, area and city, as the customer wrote it'),
  zoneId: z.string().nullable().describe('The id of a delivery area from get_shop_info'),
  deliveryTime: z
    .object({ date: z.string(), id: z.string() })
    .nullable()
    .describe('One of the times update_order offers; null when it offers none'),
  couponCode: z.string().nullable().describe('"" takes the code away'),
});
type DraftPatch = z.output<typeof draftPatchSchema>;

const rules = shopOrderRequestSchema.shape;

export interface DraftView {
  draft: Draft | null;
  // For the model: what is in the order, what it costs now and what is still missing
  facts: Record<string, unknown>;
  // The summary and its total, once nothing is missing
  summary: { text: string; total: string } | null;
}

export type Placing =
  | { kind: 'placed'; text: string; draftId: string }
  // The customer has not agreed to exactly this order yet; the text tells the model what to do
  | { kind: 'not_yet'; text: string }
  // A member took the chat, or the customer wrote again, while the model was thinking
  | { kind: 'lost' };

// Step 44b: the order the AI fills in. The model only hands us words; every value is checked here
// with the checkout's own rules, and every amount comes from the checkout's own quote
@Injectable()
export class ChatOrderDrafts {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: Pick<Config, 'storefront'>,
    private readonly storefront: PublicStorefrontService,
    private readonly orders: ShopOrdersService,
  ) {}

  async view(shop: AssistantShop, conversationId: string): Promise<DraftView> {
    const draft = await this.withTenant((tx) => openDraft(tx, conversationId));
    if (draft === undefined || draft.lines.length === 0) {
      return { draft: draft ?? null, facts: { products: [] }, summary: null };
    }
    const [settings, quote, page] = await Promise.all([
      this.storefront.checkoutSettings(shop.visit),
      this.quote(shop, draft),
      this.storefront.shop(shop.visit),
    ]);
    const zone = settings.zones.find(({ id }) => id === draft.zoneId);
    const times = openTimes(settings, draft.zoneId);
    const time = times.find((one) => one.date === draft.slotDate && one.slotId === draft.slotId);
    const problems = problemsOf(quote);
    const missing = [
      ...(draft.name === null ? ['name'] : []),
      ...(draft.phone === null ? ['phone'] : []),
      ...(draft.address === null ? ['address'] : []),
      ...(zone === undefined ? ['zoneId'] : []),
      ...(times.length > 0 && time === undefined ? ['deliveryTime'] : []),
    ];
    const facts = {
      products: quote.lines,
      subtotal: quote.subtotal,
      coupon: quote.coupon,
      deliveryCharge: quote.deliveryCharge,
      total: quote.deliveryCharge === null ? 'needs a delivery area' : quote.total,
      minimumOrder: settings.minimumOrder,
      addForFreeDelivery: quote.freeDeliveryLeft,
      problems,
      missing,
      ...(missing.includes('zoneId') ? { deliveryAreas: settings.zones } : {}),
      ...(missing.includes('deliveryTime')
        ? {
            deliveryTimes: times.map(({ date, slotId, from, to }) => ({
              date,
              id: slotId,
              from,
              to,
            })),
          }
        : {}),
    };
    if (
      problems.length > 0 ||
      missing.length > 0 ||
      zone === undefined ||
      draft.name === null ||
      draft.phone === null ||
      draft.address === null ||
      quote.deliveryCharge === null
    ) {
      return { draft, facts, summary: null };
    }
    const text = summaryText(shop.language, {
      lines: quote.lines.flatMap((line) =>
        line.status === 'available'
          ? [
              {
                // Step 46: with the country, or two lines may read the same
                name: [
                  line.name,
                  line.packSize,
                  line.originCountry && `(${countryName(line.originCountry, shop.language)})`,
                ]
                  .filter(Boolean)
                  .join(' '),
                ...pick(line),
              },
            ]
          : [],
      ),
      discount: quote.discount,
      couponCode: quote.coupon.status === 'applied' ? quote.coupon.code : null,
      delivery: quote.deliveryCharge,
      total: quote.total,
      name: draft.name,
      phone: draft.phone,
      address: draft.address,
      zone: zone.name,
      slot: time === undefined ? null : { date: time.date, from: time.from, to: time.to },
      termsLink: page.pages.includes('terms')
        ? shopUrl(this.config.storefront, shop.address, '/pages/terms')
        : null,
    });
    return { draft, facts, summary: { text, total: quote.total } };
  }

  // Saves what is right and says what is not. One wrong digit in the phone must not lose the
  // address the customer typed in the same message
  async update(shop: AssistantShop, conversationId: string, patch: DraftPatch): Promise<DraftView> {
    const refused: string[] = [];
    const checked = <T>(field: string, schema: z.ZodType<T>, value: unknown): T | undefined => {
      if (value === null) return undefined;
      const parsed = schema.safeParse(value);
      if (parsed.success) return parsed.data;
      refused.push(`${field}: ${parsed.error.issues[0]?.message ?? 'invalid_input'}`);
      return undefined;
    };
    const lines = checked(
      'lines',
      shopCartLines,
      patch.lines?.map(({ id, quantity }) => ({ listingId: id, quantity })) ?? null,
    );
    const values = {
      ...(lines === undefined ? {} : { lines }),
      ...given('name', checked('name', rules.name, patch.name)),
      ...given('phone', checked('phone', rules.phone, patch.phone)),
      ...given('address', checked('address', rules.address, patch.address)),
      ...given('zoneId', checked('zoneId', rules.zoneId, patch.zoneId)),
      ...(patch.couponCode === ''
        ? { couponCode: null }
        : given('couponCode', checked('couponCode', shopCouponCodeSchema, patch.couponCode))),
    };
    const slot = checked(
      'deliveryTime',
      rules.deliverySlot.unwrap(),
      patch.deliveryTime && { date: patch.deliveryTime.date, slotId: patch.deliveryTime.id },
    );
    const set = {
      ...values,
      ...(slot === undefined ? {} : { slotDate: slot.date, slotId: slot.slotId }),
      // A changed order needs a new summary, and a new yes
      shownTotal: null,
      shownMessageId: null,
    };
    await this.withTenant(async (tx) => {
      const draft = await openDraft(tx, conversationId);
      if (draft === undefined) {
        await tx
          .insert(chatOrderDrafts)
          .values({ tenantId: getTenantId(), conversationId, lines: [], ...set });
      } else {
        await tx.update(chatOrderDrafts).set(set).where(draftIs(draft.id));
      }
    });
    const view = await this.view(shop, conversationId);
    return refused.length === 0 ? view : { ...view, facts: { ...view.facts, notSaved: refused } };
  }

  async place(
    shop: AssistantShop,
    chat: { conversationId: string; runId: string; newest: string },
  ): Promise<Placing> {
    const { conversationId } = chat;
    const checked = await this.withTenant(async (tx) => {
      const [conversation] = await tx
        .select()
        .from(chatConversations)
        .where(
          and(
            eq(chatConversations.tenantId, getTenantId()),
            eq(chatConversations.id, conversationId),
          ),
        )
        .for('update');
      const newest = await newestIncoming(tx, conversationId);
      // "Yes" and then "no, wait": the second message must win
      if (conversation?.assistantRunId !== chat.runId || newest !== chat.newest) return 'lost';
      const draft = await openDraft(tx, conversationId);
      if (draft?.shownMessageId == null || draft.shownTotal === null) return 'not_shown';
      const [shown] = await tx
        .select({ status: chatMessages.status })
        .from(chatMessages)
        .where(
          and(eq(chatMessages.tenantId, getTenantId()), eq(chatMessages.id, draft.shownMessageId)),
        );
      // The customer must have got the summary, and written after it
      return shown?.status === 'sent' && newest > draft.shownMessageId ? draft : 'not_shown';
    });
    if (checked === 'lost') return { kind: 'lost' };
    const view = checked === 'not_shown' ? null : await this.view(shop, conversationId);
    if (
      checked === 'not_shown' ||
      view?.summary == null ||
      checked.shownTotal === null ||
      compareMoney(view.summary.total, checked.shownTotal) !== 0
    ) {
      return {
        kind: 'not_yet',
        text: 'The customer has not agreed to this order as it is now. Call show_order first.',
      };
    }
    // The checkout's own request, checked by the checkout's own schema: an order from the chat can
    // hold nothing an order from the website can't
    const request = shopOrderRequestSchema.parse({
      lines: checked.lines,
      zoneId: checked.zoneId,
      ...(checked.couponCode === null ? {} : { couponCode: checked.couponCode }),
      name: checked.name,
      phone: checked.phone,
      address: checked.address,
      paymentMethod: 'cod',
      ...(checked.slotDate === null
        ? {}
        : { deliverySlot: { date: checked.slotDate, slotId: checked.slotId } }),
      termsAccepted: true,
      expectedTotal: checked.shownTotal,
    });
    const { answer } = await this.orders.place(shop.visit.host, `chat-${conversationId}`, request, {
      chatDraftId: checked.id,
    });
    return {
      kind: 'placed',
      draftId: checked.id,
      text: this.placedText(shop, checked.shownTotal, answer),
    };
  }

  // The order an earlier run placed just before its worker died: its customer has no answer yet
  async forgotten(
    shop: AssistantShop,
    conversationId: string,
  ): Promise<{ draftId: string; text: string } | null> {
    const found = await this.withTenant(async (tx) => {
      const [row] = await tx
        .select({ order: storefrontOrders })
        .from(chatOrderDrafts)
        .innerJoin(
          storefrontOrders,
          and(
            eq(storefrontOrders.tenantId, chatOrderDrafts.tenantId),
            eq(storefrontOrders.chatDraftId, chatOrderDrafts.id),
          ),
        )
        .where(openIn(conversationId));
      return row?.order;
    });
    if (found?.chatDraftId == null || found.orderNo === null) return null;
    return {
      draftId: found.chatDraftId,
      text: this.words(shop, found.orderNo, found.total, waitsForCall(found)),
    };
  }

  private placedText(shop: AssistantShop, total: string, answer: ShopOrderPlaced): string {
    // place() waits for no code and no payment when the order comes from a chat
    if (answer.next !== 'confirmed') throw new Error(`A chat order ended as ${answer.next}`);
    return this.words(shop, answer.orderNo, total, answer.codCheck === 'call');
  }

  private words(shop: AssistantShop, orderNo: string, total: string, call: boolean): string {
    return placedText(shop.language, {
      orderNo,
      total,
      waitsForCall: call,
      trackLink: shopUrl(this.config.storefront, shop.address, '/track'),
    });
  }

  private quote(shop: AssistantShop, draft: Draft): Promise<ShopCartQuote> {
    return this.storefront.quote(shop.visit, {
      lines: draft.lines,
      ...(draft.zoneId === null ? {} : { zoneId: draft.zoneId }),
      ...(draft.couponCode === null ? {} : { couponCode: draft.couponCode }),
    });
  }
}

// The cart's own rule, but an empty one is fine here: the customer may start again
const shopCartLines = z.union([z.array(z.never()).length(0), rules.lines]);

function given<K extends string, T>(key: K, value: T | undefined): Partial<Record<K, T>> {
  const values: Partial<Record<K, T>> = {};
  if (value !== undefined) values[key] = value;
  return values;
}

function pick({ quantity, lineTotal }: { quantity: number; lineTotal: string }) {
  return { quantity, lineTotal };
}

function problemsOf(quote: ShopCartQuote): string[] {
  return [
    ...quote.lines.flatMap((line) => {
      if (line.status === 'unavailable') return [`${line.listingId} is not in the shop`];
      return line.status === 'out_of_stock'
        ? [`${line.name}: only ${String(line.maxQuantity)} in stock`]
        : [];
    }),
    ...(quote.belowMinimum ? ['The order is under the shop’s minimum'] : []),
  ];
}

function openTimes(settings: ShopCheckoutSettings, zoneId: string | null) {
  return settings.slots.filter((slot) => !slot.full && slot.zoneIds.includes(zoneId ?? ''));
}

function openIn(conversationId: string) {
  return and(
    eq(chatOrderDrafts.tenantId, getTenantId()),
    eq(chatOrderDrafts.conversationId, conversationId),
    isNull(chatOrderDrafts.placedAt),
  );
}

export function draftIs(id: string) {
  return and(eq(chatOrderDrafts.tenantId, getTenantId()), eq(chatOrderDrafts.id, id));
}

async function openDraft(tx: Transaction, conversationId: string): Promise<Draft | undefined> {
  const [draft] = await tx.select().from(chatOrderDrafts).where(openIn(conversationId));
  return draft;
}

export async function newestIncoming(tx: Transaction, conversationId: string): Promise<string> {
  const [message] = await tx
    .select({ id: chatMessages.id })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.tenantId, getTenantId()),
        eq(chatMessages.conversationId, conversationId),
        eq(chatMessages.direction, 'in'),
      ),
    )
    .orderBy(desc(chatMessages.id))
    .limit(1);
  return message?.id ?? '';
}
