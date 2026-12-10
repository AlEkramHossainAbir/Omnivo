import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../../common/http/endpoint.js';
import { StorefrontDomainsService } from './domains.service.js';

type Routes = typeof routes.storefrontDomain;

// Step 29f: the "Your own domain" card's four routes, behind storefront.manage (the contract says
// so; the guard reads it). Its own controller, as the contract has its own group
// (storefront-domain.ts), like 29e's Design card
@Controller()
export class StorefrontDomainsController {
  constructor(private readonly domains: StorefrontDomainsService) {}

  @Endpoint(routes.storefrontDomain.getDomain)
  getDomain(): Promise<RouteResponse<Routes['getDomain']>> {
    return this.domains.get();
  }

  @Endpoint(routes.storefrontDomain.addDomain)
  addDomain({
    body,
  }: RouteInput<Routes['addDomain']>): Promise<RouteResponse<Routes['addDomain']>> {
    return this.domains.add(body);
  }

  @Endpoint(routes.storefrontDomain.checkDomain)
  checkDomain({
    body,
  }: RouteInput<Routes['checkDomain']>): Promise<RouteResponse<Routes['checkDomain']>> {
    return this.domains.check(body);
  }

  @Endpoint(routes.storefrontDomain.removeDomain)
  removeDomain({
    query,
  }: RouteInput<Routes['removeDomain']>): Promise<RouteResponse<Routes['removeDomain']>> {
    return this.domains.remove(query);
  }
}
