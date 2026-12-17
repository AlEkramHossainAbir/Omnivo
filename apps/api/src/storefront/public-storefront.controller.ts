import { Controller, Header } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { PublicStorefrontService } from './public-storefront.service.js';
import { ShopHost } from './shop-host.decorator.js';
import { ShopVisit } from './shop-visit.decorator.js';

type Routes = typeof routes.publicStorefront;
type PreviewRoutes = typeof routes.publicDesignPreview;

// Step 26f: /public/v1, the shop's server's way into the ERP (no login). Every answer is no-store
// (the 26f.3 decision): a cache in front of the API keys an answer by its address, not by the
// X-Shop-Host header, so it could hand one shop's page to another. The shop's server keeps its own
// short cache, per host (26f.5).
//
// Step 29e: every read takes the visit (the host, and the design preview token while the shop's
// preview cookie is there), so a preview of a shop that is not launched opens all of its pages,
// not only the first one
@Controller()
export class PublicStorefrontController {
  constructor(private readonly storefront: PublicStorefrontService) {}

  @Endpoint(routes.publicStorefront.shop)
  @Header('Cache-Control', 'no-store')
  shop(@ShopVisit() visit: ShopVisit): Promise<RouteResponse<Routes['shop']>> {
    return this.storefront.shop(visit);
  }

  @Endpoint(routes.publicStorefront.categories)
  @Header('Cache-Control', 'no-store')
  categories(@ShopVisit() visit: ShopVisit): Promise<RouteResponse<Routes['categories']>> {
    return this.storefront.categories(visit);
  }

  @Endpoint(routes.publicStorefront.home)
  @Header('Cache-Control', 'no-store')
  home(
    { query }: RouteInput<Routes['home']>,
    @ShopVisit() visit: ShopVisit,
  ): Promise<RouteResponse<Routes['home']>> {
    return this.storefront.home(visit, query);
  }

  @Endpoint(routes.publicStorefront.listings)
  @Header('Cache-Control', 'no-store')
  listings(
    { query }: RouteInput<Routes['listings']>,
    @ShopVisit() visit: ShopVisit,
  ): Promise<RouteResponse<Routes['listings']>> {
    return this.storefront.listings(visit, query);
  }

  @Endpoint(routes.publicStorefront.product)
  @Header('Cache-Control', 'no-store')
  product(
    { params }: RouteInput<Routes['product']>,
    @ShopVisit() visit: ShopVisit,
  ): Promise<RouteResponse<Routes['product']>> {
    return this.storefront.product(visit, params.slug);
  }

  @Endpoint(routes.publicStorefront.quote)
  @Header('Cache-Control', 'no-store')
  quote(
    { body }: RouteInput<Routes['quote']>,
    @ShopVisit() visit: ShopVisit,
  ): Promise<RouteResponse<Routes['quote']>> {
    return this.storefront.quote(visit, body);
  }

  @Endpoint(routes.publicStorefront.lookup)
  @Header('Cache-Control', 'no-store')
  lookup(
    { body }: RouteInput<Routes['lookup']>,
    @ShopVisit() visit: ShopVisit,
  ): Promise<RouteResponse<Routes['lookup']>> {
    return this.storefront.lookup(visit, body);
  }

  @Endpoint(routes.publicStorefront.checkoutSettings)
  @Header('Cache-Control', 'no-store')
  checkoutSettings(
    @ShopVisit() visit: ShopVisit,
  ): Promise<RouteResponse<Routes['checkoutSettings']>> {
    return this.storefront.checkoutSettings(visit);
  }

  @Endpoint(routes.publicStorefront.textPage)
  @Header('Cache-Control', 'no-store')
  textPage(
    { params }: RouteInput<Routes['textPage']>,
    @ShopVisit() visit: ShopVisit,
  ): Promise<RouteResponse<Routes['textPage']>> {
    return this.storefront.textPage(visit, params.slug);
  }

  // Step 36: the shop's sitemap. no-store like the rest: the shop keeps its own cache per host
  @Endpoint(routes.publicStorefront.sitemap)
  @Header('Cache-Control', 'no-store')
  sitemap(@ShopVisit() visit: ShopVisit): Promise<RouteResponse<Routes['sitemap']>> {
    return this.storefront.sitemap(visit);
  }

  // Step 29e (11.2): the token comes in the body, once, when the link is opened; the header comes
  // on the requests after it. Both reach the same check in ShopDb.read
  @Endpoint(routes.publicDesignPreview.openPreview)
  @Header('Cache-Control', 'no-store')
  openPreview(
    { body }: RouteInput<PreviewRoutes['openPreview']>,
    @ShopHost() host: string | undefined,
  ): Promise<RouteResponse<PreviewRoutes['openPreview']>> {
    return this.storefront.openPreview({ host, preview: body.token });
  }
}
