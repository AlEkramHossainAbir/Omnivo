import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { PlanReleasesService } from './plan-releases.service.js';

type Routes = typeof routes.adminPlanReleases;

// Step 23a: the draft as a whole, its preview link, and the releases. Publish and restore need
// platform.plans.publish (the contract says so; StaffGuard reads it), the rest only reading
@Controller()
export class AdminPlanReleasesController {
  constructor(private readonly releases: PlanReleasesService) {}

  @Endpoint(routes.adminPlanReleases.draft)
  draft(): Promise<RouteResponse<Routes['draft']>> {
    return this.releases.draft();
  }

  @Endpoint(routes.adminPlanReleases.previewLink)
  previewLink(): Promise<RouteResponse<Routes['previewLink']>> {
    return this.releases.previewLink();
  }

  @Endpoint(routes.adminPlanReleases.listReleases)
  listReleases({
    query,
  }: RouteInput<Routes['listReleases']>): Promise<RouteResponse<Routes['listReleases']>> {
    return this.releases.listReleases(query);
  }

  @Endpoint(routes.adminPlanReleases.getRelease)
  getRelease({
    params,
  }: RouteInput<Routes['getRelease']>): Promise<RouteResponse<Routes['getRelease']>> {
    return this.releases.getRelease(params.id);
  }

  @Endpoint(routes.adminPlanReleases.publish)
  publish({ body }: RouteInput<Routes['publish']>): Promise<RouteResponse<Routes['publish']>> {
    return this.releases.publish(body);
  }

  @Endpoint(routes.adminPlanReleases.restore)
  restore({
    params,
    body,
  }: RouteInput<Routes['restore']>): Promise<RouteResponse<Routes['restore']>> {
    return this.releases.restore(params.id, body);
  }
}
