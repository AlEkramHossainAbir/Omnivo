import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { SHOP_DESIGN_PREVIEW_HEADER, SHOP_HOST_HEADER } from '@omnivo/contracts';
import type { FastifyRequest } from 'fastify';

// Step 29e: what a public read needs to find its shop: the X-Shop-Host header, and the design
// preview token the shop's server sends while its preview cookie is there (11.2). Both as they
// came, or undefined. ShopDb reads them: subdomainOf() the host, DesignPreviews the token
export interface ShopVisit {
  host: string | undefined;
  preview: string | undefined;
}

// A header sent twice arrives as an array: no host and no token at all, so the same 404 as any
// other wrong value, never the first or the last of the two
function one(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

// The decorator and the interface share one name (TypeScript keeps values and types apart), so a
// parameter reads `@ShopVisit() visit: ShopVisit`
export const ShopVisit = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const headers = context.switchToHttp().getRequest<FastifyRequest>().headers;
  const visit: ShopVisit = {
    host: one(headers[SHOP_HOST_HEADER]),
    preview: one(headers[SHOP_DESIGN_PREVIEW_HEADER]),
  };
  return visit;
});
