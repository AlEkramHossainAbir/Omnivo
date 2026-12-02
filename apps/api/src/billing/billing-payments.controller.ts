import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { BillingPaymentsService } from './billing-payments.service.js';

type Routes = typeof routes.billingPayments;

// Step 24b: paying for the plan. The member's routes need core.billing.manage (the contract), and
// stay open while the workspace is read only (gating.ts), so a closed workspace can pay to open
// itself again. The gateway's two routes are 'public': SSLCommerz's page and server call them
// with a form (bodyType 'form'), and they trust nothing in it but the ids
@Controller()
export class BillingPaymentsController {
  constructor(private readonly payments: BillingPaymentsService) {}

  @Endpoint(routes.billingPayments.quote)
  quote({ body }: RouteInput<Routes['quote']>): Promise<RouteResponse<Routes['quote']>> {
    return this.payments.quote(body);
  }

  @Endpoint(routes.billingPayments.checkout)
  checkout({ body }: RouteInput<Routes['checkout']>): Promise<RouteResponse<Routes['checkout']>> {
    return this.payments.checkout(body);
  }

  @Endpoint(routes.billingPayments.list)
  list({ query }: RouteInput<Routes['list']>): Promise<RouteResponse<Routes['list']>> {
    return this.payments.list(query);
  }

  @Endpoint(routes.billingPayments.get)
  get({ params }: RouteInput<Routes['get']>): Promise<RouteResponse<Routes['get']>> {
    return this.payments.get(params.paymentId);
  }

  @Endpoint(routes.billingPayments.check)
  check({ params }: RouteInput<Routes['check']>): Promise<RouteResponse<Routes['check']>> {
    return this.payments.check(params.paymentId);
  }

  @Endpoint(routes.billingPayments.gatewayReturn)
  gatewayReturn({
    body,
  }: RouteInput<Routes['gatewayReturn']>): Promise<RouteResponse<Routes['gatewayReturn']>> {
    return this.payments.gatewayReturn(body);
  }

  @Endpoint(routes.billingPayments.gatewayNotice)
  gatewayNotice({
    body,
  }: RouteInput<Routes['gatewayNotice']>): Promise<RouteResponse<Routes['gatewayNotice']>> {
    return this.payments.gatewayNotice(body);
  }
}
