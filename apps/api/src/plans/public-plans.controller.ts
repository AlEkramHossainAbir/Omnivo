import { Controller, Header } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { PublicPlansService } from './public-plans.service.js';

type Routes = typeof routes.publicPlans;

// Step 23a: the website's two reads. no-store, like every /public/v1 answer: the API's answer is
// never the thing cached. 23c's website renders the page from it and the CDN caches that page
// (decision 13), so Publish clears one cache, not two. A preview must never be cached at all
@Controller()
export class PublicPlansController {
  constructor(private readonly publicPlans: PublicPlansService) {}

  @Endpoint(routes.publicPlans.plans)
  @Header('Cache-Control', 'no-store')
  plans(): Promise<RouteResponse<Routes['plans']>> {
    return this.publicPlans.plans();
  }

  @Endpoint(routes.publicPlans.preview)
  @Header('Cache-Control', 'no-store')
  preview({ body }: RouteInput<Routes['preview']>): Promise<RouteResponse<Routes['preview']>> {
    return this.publicPlans.preview(body.token);
  }
}
