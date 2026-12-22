import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../../common/http/endpoint.js';
import { CourierHistoryService } from './courier-history.service.js';

type Routes = typeof routes.courierHistory;

// Step 39: the Steadfast phone check on a shop order. Thin, like the other Storefront controllers.
// Both paths are one segment longer than getOrder's, so neither can be read as an order's id
@Controller()
export class CourierHistoryController {
  constructor(private readonly history: CourierHistoryService) {}

  @Endpoint(routes.courierHistory.getCourierHistory)
  getCourierHistory({
    params,
  }: RouteInput<Routes['getCourierHistory']>): Promise<RouteResponse<Routes['getCourierHistory']>> {
    return this.history.get(params.id);
  }

  @Endpoint(routes.courierHistory.checkCourierHistory)
  checkCourierHistory({
    params,
  }: RouteInput<Routes['checkCourierHistory']>): Promise<
    RouteResponse<Routes['checkCourierHistory']>
  > {
    return this.history.check(params.id);
  }
}
