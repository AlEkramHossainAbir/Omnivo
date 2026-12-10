import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { SHOP_DESIGN_PREVIEW_HEADER, SHOP_KEY_HEADER } from '@omnivo/contracts';
import type { FastifyRequest } from 'fastify';

import { AppError } from '../common/http/app-error.js';
import { routeOf } from '../common/http/endpoint.js';
import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import { shopKeyInvalid, shopKeyMatches } from './shop-key.js';

// Step 27a: the guard of the routes the contract marks auth: 'shop' (27a's decision 13). Global,
// between AuthGuard and PermissionGuard (app.module.ts), like them read from the contract: a route
// is guarded because its contract says 'shop', never because someone remembered a decorator. Every
// other route passes straight through. It runs before the body is parsed, so a call without the
// key costs no database work and learns nothing about the shop.
//
// Step 29e (F3): it also refuses every one of these routes while a design preview token comes
// with it. They are the order routes, and an order from a preview would send a real SMS and hold
// real stock. Here, not in each route: a new order route is guarded by its contract alone. Any
// value counts, a wrong token too, so nothing is ever asked of Redis here. After the key: a caller
// without the key learns nothing, not even that previews exist
@Injectable()
export class ShopKeyGuard implements CanActivate {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  canActivate(context: ExecutionContext): boolean {
    if (routeOf(context)?.auth !== 'shop') return true;
    const { headers } = context.switchToHttp().getRequest<FastifyRequest>();
    const sent = headers[SHOP_KEY_HEADER];
    // A header sent twice arrives as an array, which is no key at all
    if (
      !shopKeyMatches(typeof sent === 'string' ? sent : undefined, this.config.storefront.shopKey)
    ) {
      throw shopKeyInvalid();
    }
    if (headers[SHOP_DESIGN_PREVIEW_HEADER] !== undefined) {
      throw new AppError(403, 'shop_preview_no_orders', 'A preview of the shop takes no orders.');
    }
    return true;
  }
}
