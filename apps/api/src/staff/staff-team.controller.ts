import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { StaffTeamService } from './staff-team.service.js';

type Team = typeof routes.staffTeam;

// Step 23b: who is signed in (any member of the team) and the team page (platform.staff.manage,
// super admins only). The contract names each route's staff permission; StaffGuard reads it
@Controller()
export class StaffTeamController {
  constructor(private readonly team: StaffTeamService) {}

  @Endpoint(routes.staffMe.me)
  me(): Promise<RouteResponse<typeof routes.staffMe.me>> {
    return this.team.me();
  }

  @Endpoint(routes.staffTeam.list)
  list(): Promise<RouteResponse<Team['list']>> {
    return this.team.list();
  }

  @Endpoint(routes.staffTeam.changeRole)
  changeRole({
    params,
    body,
  }: RouteInput<Team['changeRole']>): Promise<RouteResponse<Team['changeRole']>> {
    return this.team.changeRole(params.userId, body);
  }

  @Endpoint(routes.staffTeam.resetTwoStep)
  resetTwoStep({
    params,
    body,
  }: RouteInput<Team['resetTwoStep']>): Promise<RouteResponse<Team['resetTwoStep']>> {
    return this.team.resetTwoStep(params.userId, body.version);
  }

  @Endpoint(routes.staffTeam.remove)
  remove({ params, body }: RouteInput<Team['remove']>): Promise<void> {
    return this.team.remove(params.userId, body.version);
  }
}
