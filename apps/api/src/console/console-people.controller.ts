import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { ConsolePeopleService } from './console-people.service.js';

type Routes = typeof routes.consolePeople;

// Step 31a: the People page. The StaffGuard reads each route's key from the contract
// (platform.accounts.read or .manage, super admins only, P1)
@Controller()
export class ConsolePeopleController {
  constructor(private readonly people: ConsolePeopleService) {}

  @Endpoint(routes.consolePeople.list)
  list({ query }: RouteInput<Routes['list']>): Promise<RouteResponse<Routes['list']>> {
    return this.people.list(query);
  }

  @Endpoint(routes.consolePeople.get)
  get({ params }: RouteInput<Routes['get']>): Promise<RouteResponse<Routes['get']>> {
    return this.people.get(params.userId);
  }

  @Endpoint(routes.consolePeople.history)
  history({
    params,
    query,
  }: RouteInput<Routes['history']>): Promise<RouteResponse<Routes['history']>> {
    return this.people.history(params.userId, query);
  }

  @Endpoint(routes.consolePeople.sendLink)
  sendLink({
    params,
    body,
  }: RouteInput<Routes['sendLink']>): Promise<RouteResponse<Routes['sendLink']>> {
    return this.people.sendLink(params.userId, body);
  }

  @Endpoint(routes.consolePeople.confirmEmail)
  confirmEmail({
    params,
    body,
  }: RouteInput<Routes['confirmEmail']>): Promise<RouteResponse<Routes['confirmEmail']>> {
    return this.people.confirmEmail(params.userId, body);
  }

  @Endpoint(routes.consolePeople.disable)
  disable({
    params,
    body,
  }: RouteInput<Routes['disable']>): Promise<RouteResponse<Routes['disable']>> {
    return this.people.disable(params.userId, body);
  }

  @Endpoint(routes.consolePeople.enable)
  enable({ params, body }: RouteInput<Routes['enable']>): Promise<RouteResponse<Routes['enable']>> {
    return this.people.enable(params.userId, body);
  }

  // Step 31b: what a delete would take, then the delete (platform.accounts.manage)
  @Endpoint(routes.consolePeople.deletion)
  deletion({ params }: RouteInput<Routes['deletion']>): Promise<RouteResponse<Routes['deletion']>> {
    return this.people.deletion(params.userId);
  }

  @Endpoint(routes.consolePeople.remove)
  remove({ params, body }: RouteInput<Routes['remove']>): Promise<RouteResponse<Routes['remove']>> {
    return this.people.remove(params.userId, body);
  }
}
