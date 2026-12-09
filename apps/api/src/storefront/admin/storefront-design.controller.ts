import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../../common/http/endpoint.js';
import { StorefrontDesignService } from './design.service.js';

type Routes = typeof routes.storefrontDesign;

// Step 29e: the Design card's three routes, behind storefront.manage (the contract says so; the
// guard reads it). Its own controller, as the contract has its own group (storefront-design-choice
// .ts), so the Appearance controller and its chunk's contracts stay as they were
@Controller()
export class StorefrontDesignController {
  constructor(private readonly designs: StorefrontDesignService) {}

  @Endpoint(routes.storefrontDesign.getDesign)
  getDesign(): Promise<RouteResponse<Routes['getDesign']>> {
    return this.designs.get();
  }

  @Endpoint(routes.storefrontDesign.setDesign)
  setDesign({
    body,
  }: RouteInput<Routes['setDesign']>): Promise<RouteResponse<Routes['setDesign']>> {
    return this.designs.set(body);
  }

  @Endpoint(routes.storefrontDesign.previewDesign)
  previewDesign({
    body,
  }: RouteInput<Routes['previewDesign']>): Promise<RouteResponse<Routes['previewDesign']>> {
    return this.designs.preview(body);
  }
}
