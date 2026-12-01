import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { PlansService } from './plans.service.js';

type Routes = typeof routes.adminPlans;

// Step 23a: the Admin console's plans, modules and add-ons. Every route is auth 'staff' with its
// staff permission in the contract, so AuthGuard and StaffGuard guard them without a decorator
// here. Thin on purpose: each one hands its parsed input to the service
@Controller()
export class AdminPlansController {
  constructor(private readonly plans: PlansService) {}

  @Endpoint(routes.adminPlans.listProducts)
  listProducts({
    query,
  }: RouteInput<Routes['listProducts']>): Promise<RouteResponse<Routes['listProducts']>> {
    return this.plans.list(query);
  }

  @Endpoint(routes.adminPlans.getProduct)
  getProduct({
    params,
  }: RouteInput<Routes['getProduct']>): Promise<RouteResponse<Routes['getProduct']>> {
    return this.plans.get(params.id);
  }

  @Endpoint(routes.adminPlans.priceHistory)
  priceHistory({
    params,
  }: RouteInput<Routes['priceHistory']>): Promise<RouteResponse<Routes['priceHistory']>> {
    return this.plans.priceHistory(params.id);
  }

  @Endpoint(routes.adminPlans.createProduct)
  createProduct({
    body,
  }: RouteInput<Routes['createProduct']>): Promise<RouteResponse<Routes['createProduct']>> {
    return this.plans.create(body);
  }

  @Endpoint(routes.adminPlans.updateProduct)
  updateProduct({
    params,
    body,
  }: RouteInput<Routes['updateProduct']>): Promise<RouteResponse<Routes['updateProduct']>> {
    return this.plans.update(params.id, body);
  }

  @Endpoint(routes.adminPlans.moveProduct)
  moveProduct({
    params,
    body,
  }: RouteInput<Routes['moveProduct']>): Promise<RouteResponse<Routes['moveProduct']>> {
    return this.plans.move(params.id, body);
  }

  @Endpoint(routes.adminPlans.archiveProduct)
  archiveProduct({
    params,
    body,
  }: RouteInput<Routes['archiveProduct']>): Promise<RouteResponse<Routes['archiveProduct']>> {
    return this.plans.archive(params.id, body.version);
  }

  @Endpoint(routes.adminPlans.restoreProduct)
  restoreProduct({
    params,
    body,
  }: RouteInput<Routes['restoreProduct']>): Promise<RouteResponse<Routes['restoreProduct']>> {
    return this.plans.restore(params.id, body.version);
  }
}
