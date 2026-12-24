import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { ConsoleDesignsService } from './console-designs.service.js';

type Routes = typeof routes.consoleDesigns;

// Step 42: the Templates page and "Change template", platform.designs.manage (super admin). The
// StaffGuard reads the key from the contract (console.ts). A workspace's own page needs no route
// here to show its template: it comes with the page (platform.workspaces.read)
@Controller()
export class ConsoleDesignsController {
  constructor(private readonly designs: ConsoleDesignsService) {}

  @Endpoint(routes.consoleDesigns.listDesigns)
  listDesigns({
    query,
  }: RouteInput<Routes['listDesigns']>): Promise<RouteResponse<Routes['listDesigns']>> {
    return this.designs.list(query);
  }

  @Endpoint(routes.consoleDesigns.assignDesign)
  assignDesign({
    params,
    body,
  }: RouteInput<Routes['assignDesign']>): Promise<RouteResponse<Routes['assignDesign']>> {
    return this.designs.assign(params.tenantId, body);
  }
}
