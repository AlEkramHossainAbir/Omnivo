import { createHash, randomBytes } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import {
  SHOP_DESIGN_PREVIEW_MINUTES,
  SHOP_DESIGN_IDS,
  type ShopDesignId,
  shopDesignPreviewTokenSchema,
} from '@omnivo/contracts';
import type { Redis } from 'ioredis';
import { z } from 'zod';

import { AppError } from '../common/http/app-error.js';
import { REDIS } from '../infra/tokens.js';

// What a preview token opens: one shop, in one design, until a moment
export interface DesignPreview {
  tenantId: string;
  design: ShopDesignId;
  expiresAt: Date;
}

// The value kept under the token's hash. Read back through a schema: Redis holds text, and a key
// written by another version (or by hand) must be "no preview", never a crash. A design this code
// does not know fails the enum, so it is no preview either, not Classic: the person asked to see
// that design, and showing another one would say it looks like that
const storedSchema = z.object({
  tenantId: z.uuid(),
  design: z.enum(SHOP_DESIGN_IDS),
  expiresAt: z.iso.datetime(),
});

// The one answer for every token that opens nothing: wrong, ended, made for another shop, or a
// shop that is gone. 404 like plan_preview_invalid (23a): telling them apart would tell a stranger
// which tokens were real. The shop's server drops its cookie on it and shows the shop as it is
export function previewInvalid(): AppError {
  return new AppError(404, 'shop_preview_invalid', 'The preview link is not valid any more.');
}

// SHA-256 of the token, like a share link's and a plan preview's (plans/preview-token.ts): the
// token is 128 random bits, not a password a person chose, so a fast hash is enough, and a Redis
// dump opens no shop
function keyOf(token: string): string {
  return `shop-design-preview:${createHash('sha256').update(token).digest('hex')}`;
}

// Step 29e (11.2): the design preview links. In Redis, not a table: a link lives 30 minutes, is
// never listed and never changed, and Redis drops it by itself when it ends (EX), so nothing needs
// a cleanup job. The audit log keeps that one was made (storefront.design_previewed).
//
// Only a request with a token comes here. A shopper's request has none, so Redis being down never
// stops a shop: it stops only the previews, with a 500.
@Injectable()
export class DesignPreviews {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async create(
    tenantId: string,
    design: ShopDesignId,
  ): Promise<{ token: string; expiresAt: Date }> {
    // 16 bytes = 128 bits = 22 base64url characters, the shape shopDesignPreviewTokenSchema reads
    const token = randomBytes(16).toString('base64url');
    const expiresAt = new Date(Date.now() + SHOP_DESIGN_PREVIEW_MINUTES * 60_000);
    const value: z.input<typeof storedSchema> = {
      tenantId,
      design,
      expiresAt: expiresAt.toISOString(),
    };
    // NX: a token that is already there (128 random bits make it never happen) is not overwritten,
    // so two links can never share one key
    const set = await this.redis.set(
      keyOf(token),
      JSON.stringify(value),
      'EX',
      SHOP_DESIGN_PREVIEW_MINUTES * 60,
      'NX',
    );
    if (set !== 'OK') throw new Error('A design preview token was made twice');
    return { token, expiresAt };
  }

  // The preview the token opens, or null. The shape is checked before Redis is asked, so a header
  // full of junk costs no round trip and never becomes part of a key
  async find(token: string): Promise<DesignPreview | null> {
    if (!shopDesignPreviewTokenSchema.safeParse(token).success) return null;
    const raw = await this.redis.get(keyOf(token));
    if (raw === null) return null;
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return null;
    }
    const parsed = storedSchema.safeParse(json);
    if (!parsed.success) return null;
    const expiresAt = new Date(parsed.data.expiresAt);
    // Redis ends the key at the same moment; this covers the few milliseconds between the two
    // clocks, so a link never works a moment after the cookie the shop set for it has ended
    if (expiresAt.getTime() <= Date.now()) return null;
    return { tenantId: parsed.data.tenantId, design: parsed.data.design, expiresAt };
  }
}
