import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { ConsoleCouponsService } from './console-coupons.service.js';

type Routes = typeof routes.consoleCoupons;

// Step 24d (D9): the platform's coupons. Reading is platform.coupons.read (Finance too), every
// change platform.coupons.manage
@Controller()
export class ConsoleCouponsController {
  constructor(private readonly coupons: ConsoleCouponsService) {}

  @Endpoint(routes.consoleCoupons.list)
  list({ query }: RouteInput<Routes['list']>): Promise<RouteResponse<Routes['list']>> {
    return this.coupons.list(query);
  }

  @Endpoint(routes.consoleCoupons.create)
  create({ body }: RouteInput<Routes['create']>): Promise<RouteResponse<Routes['create']>> {
    return this.coupons.create(body);
  }

  @Endpoint(routes.consoleCoupons.update)
  update({ params, body }: RouteInput<Routes['update']>): Promise<RouteResponse<Routes['update']>> {
    return this.coupons.update(params.id, body);
  }

  @Endpoint(routes.consoleCoupons.archive)
  archive({
    params,
    body,
  }: RouteInput<Routes['archive']>): Promise<RouteResponse<Routes['archive']>> {
    return this.coupons.setArchived(params.id, body.version, true);
  }

  @Endpoint(routes.consoleCoupons.restore)
  restore({
    params,
    body,
  }: RouteInput<Routes['restore']>): Promise<RouteResponse<Routes['restore']>> {
    return this.coupons.setArchived(params.id, body.version, false);
  }
}
