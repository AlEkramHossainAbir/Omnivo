import { Inject, Injectable } from '@nestjs/common';
import {
  type ChatHandover,
  countryName,
  type PublicListingParams,
  SHOP_SEARCH_MAX_LENGTH,
  type ShopListing,
  shopTrackRequestSchema,
} from '@omnivo/contracts';
import { z } from 'zod';

import type { AssistantCall, AssistantTool } from '../../../assistant/assistant.js';
import { AppError } from '../../../common/http/app-error.js';
import type { Config } from '../../../config.js';
import { CONFIG } from '../../../infra/tokens.js';
import { ShopOrdersService } from '../../orders/shop-orders.service.js';
import { PublicStorefrontService } from '../../public-storefront.service.js';
import { shopUrl } from '../../shop-url.js';
import type { AssistantShop } from './assistant-shop.js';
import { ChatOrderDrafts, draftPatchSchema } from './order-drafts.js';

const FOUND_MAX = 8;
const DESCRIPTION_MAX = 2000;

// The description tells the model when to use a tool; the schema is what it must send. Plain types
// only: the provider checks a call against the schema, and takes no lengths or patterns in it. Those
// are checked in the code
const TOOLS = {
  search_products: {
    description:
      'Find products in the shop by a word, a category or a price. Use it before you name any product, price or stock.',
    input: z.object({
      words: z.string().nullable().describe('One to three words of the name, in any language'),
      category: z.string().nullable().describe('A category’s slug from get_shop_info'),
      maxPrice: z.number().nullable().describe('In taka'),
    }),
  },
  get_product: {
    description: 'Everything the shop says about one product. Use it for a question about it.',
    input: z.object({ slug: z.string() }),
  },
  get_shop_info: {
    description:
      'Delivery areas and charges, free delivery, the smallest order, payment, categories, the phone number, the address and the shop’s pages.',
    input: z.object({}),
  },
  update_order: {
    description:
      'Save what the customer wants to order and where it goes. null leaves a field as it is. The answer has the totals and what is still missing.',
    input: draftPatchSchema,
  },
  show_order: {
    description:
      'Send the customer the summary of the order and ask for their yes. Ends your turn.',
    input: z.object({}),
  },
  place_order: {
    description:
      'Place the order. Only right after the customer said yes to the summary. Ends your turn.',
    input: z.object({}),
  },
  find_order: {
    description: 'Where an order is. Needs its number and the mobile number it was placed with.',
    input: z.object({ orderNo: z.string(), phone: z.string() }),
  },
  hand_over: {
    description: 'Pass the chat to a person of the shop. Ends your turn.',
    input: z.object({
      reason: z
        .enum(['asked', 'unsure', 'order_problem'])
        .describe(
          'asked: they want a person. unsure: you do not know. order_problem: about an order',
        ),
    }),
  },
} as const;
type ToolName = keyof typeof TOOLS;

// In one fixed order: a list that changes would empty the provider's cache
export const ASSISTANT_TOOLS: readonly AssistantTool[] = Object.entries(TOOLS).map(
  ([name, { description, input }]) => {
    const inputSchema = z.toJSONSchema(input);
    // The provider's strict tools take no "$schema" line
    delete inputSchema.$schema;
    return { name, description, inputSchema };
  },
);

// How a run ends
export type RunEnd =
  | { kind: 'answer'; text: string }
  | { kind: 'summary'; text: string; total: string; draftId: string }
  | { kind: 'ordered'; text: string; draftId: string }
  | { kind: 'hand_over'; reason: ChatHandover }
  | { kind: 'lost' };

export type ToolAnswer =
  { kind: 'result'; text: string; failed: boolean } | { kind: 'end'; end: RunEnd };

export interface ToolChat {
  shop: AssistantShop;
  conversationId: string;
  runId: string;
  newest: string;
  canOrder: boolean;
}

// Step 44b: what the AI can do. Every tool is a thin line to code the shop's website already uses, as
// the same database roles, so the AI sees what a shopper sees and nothing else
@Injectable()
export class AssistantTools {
  constructor(
    @Inject(CONFIG) private readonly config: Pick<Config, 'storefront'>,
    private readonly storefront: PublicStorefrontService,
    private readonly orders: ShopOrdersService,
    private readonly drafts: ChatOrderDrafts,
  ) {}

  async run(call: AssistantCall, chat: ToolChat): Promise<ToolAnswer> {
    try {
      return await this.answer(call, chat);
    } catch (error) {
      // A refusal is an answer the model can work with ("not enough stock"). Anything else is a bug
      // or a database that is down, and the job must fail
      if (error instanceof AppError) return failed(`${error.code}: ${error.message}`);
      if (error instanceof z.ZodError) return failed(z.prettifyError(error));
      throw error;
    }
  }

  private async answer({ name, input }: AssistantCall, chat: ToolChat): Promise<ToolAnswer> {
    const { shop } = chat;
    if (!isToolName(name)) return failed(`There is no tool ${name}`);
    switch (name) {
      case 'search_products': {
        const asked = TOOLS.search_products.input.parse(input);
        const params: PublicListingParams = {
          ...(asked.words === null ? {} : { q: asked.words.slice(0, SHOP_SEARCH_MAX_LENGTH) }),
          ...(asked.category === null ? {} : { category: asked.category }),
          ...(asked.maxPrice === null || asked.maxPrice < 0
            ? {}
            : { maxPrice: String(Math.floor(asked.maxPrice)) }),
        };
        const page = await this.storefront.listings(shop.visit, params);
        return result({
          maxPrice: asked.maxPrice,
          // similar: nothing has these words, and these are close to them
          match: page.match,
          products: page.items.slice(0, FOUND_MAX).map((item) => this.card(shop, item)),
          more: page.items.length > FOUND_MAX || page.nextCursor !== null,
        });
      }
      case 'get_product': {
        const { slug } = TOOLS.get_product.input.parse(input);
        const { product } = await this.storefront.product(shop.visit, slug);
        return result({
          ...this.card(shop, product),
          soldBy: product.unitName,
          pack: product.pack,
          otherSizes: product.options.map((option) => option.slug),
          description: plainText(product.descriptionHtml).slice(0, DESCRIPTION_MAX),
        });
      }
      case 'get_shop_info': {
        const [page, settings, categories] = await Promise.all([
          this.storefront.shop(shop.visit),
          this.storefront.checkoutSettings(shop.visit),
          this.storefront.categories(shop.visit),
        ]);
        return result({
          phone: page.hotline,
          address: page.address,
          website: this.link(shop, ''),
          pages: page.pages.map((slug) => this.link(shop, `/pages/${slug}`)),
          deliveryAreas: settings.zones,
          freeDeliveryFrom: settings.freeDeliveryFrom,
          minimumOrder: settings.minimumOrder,
          payment: chat.canOrder ? 'Cash on Delivery here' : 'On the website',
          categories: categories.map(({ slug, name: category }) => ({ slug, name: category })),
        });
      }
      case 'update_order': {
        if (!chat.canOrder) return failed('This chat can’t take orders. Send the product’s link.');
        const patch = draftPatchSchema.parse(input);
        return result((await this.drafts.update(shop, chat.conversationId, patch)).facts);
      }
      case 'show_order': {
        if (!chat.canOrder) return failed('This chat can’t take orders. Send the product’s link.');
        const { draft, summary, facts } = await this.drafts.view(shop, chat.conversationId);
        if (draft === null || summary === null) {
          return failed(`The order is not complete: ${factsText(facts)}`);
        }
        return { kind: 'end', end: { kind: 'summary', draftId: draft.id, ...summary } };
      }
      case 'place_order': {
        const placing = await this.drafts.place(shop, chat);
        if (placing.kind === 'not_yet') return failed(placing.text);
        if (placing.kind === 'lost') return { kind: 'end', end: { kind: 'lost' } };
        const { text, draftId } = placing;
        return { kind: 'end', end: { kind: 'ordered', text, draftId } };
      }
      case 'find_order': {
        // The /track form's own rule: both must match, and ten misses from one chat stop it
        const asked = shopTrackRequestSchema.parse(TOOLS.find_order.input.parse(input));
        const order = await this.orders.track(
          shop.visit.host,
          `chat-${chat.conversationId}`,
          asked,
        );
        return result({ ...order, trackPage: this.link(shop, '/track') });
      }
      case 'hand_over': {
        const { reason } = TOOLS.hand_over.input.parse(input);
        return { kind: 'end', end: { kind: 'hand_over', reason } };
      }
    }
  }

  private card(shop: AssistantShop, item: ShopListing) {
    return {
      id: item.id,
      slug: item.slug,
      name: item.name,
      otherName: item.altName,
      size: item.packSize,
      // Step 46: two products may differ only in this
      madeIn: item.originCountry === null ? null : countryName(item.originCountry, shop.language),
      price: item.price,
      priceBefore: item.compareAtPrice,
      inStock: item.inStock,
      link: this.link(shop, `/p/${item.slug}`),
    };
  }

  private link(shop: AssistantShop, path: string): string {
    return shopUrl(this.config.storefront, shop.address, path);
  }
}

function isToolName(name: string): name is ToolName {
  return Object.hasOwn(TOOLS, name);
}

// What the model reads. The database keeps "229.0000", and a model that reads it writes it: here it
// becomes "229", and "247.5000" becomes "247.50"
export function factsText(facts: object): string {
  return JSON.stringify(facts, (_key, value: unknown) =>
    typeof value === 'string' && /^\d+\.\d{4}$/.test(value)
      ? value.replace(/\.0000$|00$/, '')
      : value,
  );
}

function result(facts: object): ToolAnswer {
  return { kind: 'result', text: factsText(facts), failed: false };
}

function failed(text: string): ToolAnswer {
  return { kind: 'result', text, failed: true };
}

// The description is our own HTML (renderSections): tags we wrote, and the owner's words escaped
function plainText(html: string): string {
  return html
    .replace(/<li>/g, '\n- ')
    .replace(/<\/(?:h2|p|ul|ol)>|<br>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}
