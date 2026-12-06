import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { ConsolePaymentsService } from './console-payments.service.js';

type Routes = typeof routes.consolePayments;

// Step 24d (D7, D8): the console's Payments pages. Reading and "Check with SSLCommerz" are
// platform.payments.read (D22); a note is platform.payments.record
@Controller()
export class ConsolePaymentsController {
  constructor(private readonly payments: ConsolePaymentsService) {}

  @Endpoint(routes.consolePayments.list)
  list({ query }: RouteInput<Routes['list']>): Promise<RouteResponse<Routes['list']>> {
    return this.payments.list(query);
  }

  @Endpoint(routes.consolePayments.summary)
  summary({ query }: RouteInput<Routes['summary']>): Promise<RouteResponse<Routes['summary']>> {
    return this.payments.summary(query);
  }

  @Endpoint(routes.consolePayments.get)
  get({ params }: RouteInput<Routes['get']>): Promise<RouteResponse<Routes['get']>> {
    return this.payments.get(params.paymentId);
  }

  @Endpoint(routes.consolePayments.check)
  check({ params }: RouteInput<Routes['check']>): Promise<RouteResponse<Routes['check']>> {
    return this.payments.check(params.paymentId);
  }

  @Endpoint(routes.consolePayments.addNote)
  addNote({
    params,
    body,
  }: RouteInput<Routes['addNote']>): Promise<RouteResponse<Routes['addNote']>> {
    return this.payments.addNote(params.paymentId, body);
  }
}
