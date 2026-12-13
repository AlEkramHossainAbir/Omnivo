import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../../common/http/endpoint.js';
import { StorefrontBulkService } from './bulk.service.js';
import { StorefrontListingsService } from './listings.service.js';

type Routes = typeof routes.storefrontBulk;

// Step 32: many products into the shop at once, and many drafts shown at once. Thin, like the
// other Storefront controllers. No path here can be read as a listing's id: every route with an :id
// is one segment longer (POST …/:id/publish) or another method
@Controller()
export class StorefrontBulkController {
  constructor(
    private readonly bulk: StorefrontBulkService,
    private readonly listings: StorefrontListingsService,
  ) {}

  @Endpoint(routes.storefrontBulk.productStatus)
  async productStatus({
    query,
  }: RouteInput<Routes['productStatus']>): Promise<RouteResponse<Routes['productStatus']>> {
    return { items: await this.bulk.productStatus(query.ids) };
  }

  @Endpoint(routes.storefrontBulk.previewListings)
  async previewListings({
    body,
  }: RouteInput<Routes['previewListings']>): Promise<RouteResponse<Routes['previewListings']>> {
    return { items: await this.bulk.preview(body.productIds) };
  }

  @Endpoint(routes.storefrontBulk.createListings)
  createListings({
    body,
  }: RouteInput<Routes['createListings']>): Promise<RouteResponse<Routes['createListings']>> {
    return this.bulk.create(body);
  }

  @Endpoint(routes.storefrontBulk.publishListings)
  publishListings({
    body,
  }: RouteInput<Routes['publishListings']>): Promise<RouteResponse<Routes['publishListings']>> {
    return this.listings.publishMany(body.items);
  }
}
