import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { ConsoleDesignsService } from './console-designs.service.js';

type Routes = typeof routes.consoleDesigns;

// Step 29e (F1): grant and revoke a shop design, platform.designs.manage (super admin). The
// StaffGuard reads the key from the contract (console.ts). Reading the grants needs no route of
// its own: they come with the workspace's page (platform.workspaces.read)
@Controller()
export class ConsoleDesignsController {
  constructor(private readonly designs: ConsoleDesignsService) {}

  @Endpoint(routes.consoleDesigns.grantDesign)
  grantDesign({
    params,
    body,
  }: RouteInput<Routes['grantDesign']>): Promise<RouteResponse<Routes['grantDesign']>> {
    return this.designs.grant(params.tenantId, body);
  }

  @Endpoint(routes.consoleDesigns.revokeDesign)
  revokeDesign({
    params,
    body,
  }: RouteInput<Routes['revokeDesign']>): Promise<RouteResponse<Routes['revokeDesign']>> {
    return this.designs.revoke(params.tenantId, body);
  }
}
