import { Controller } from '@nestjs/common';
import { type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { ConsoleCleanupService } from './console-cleanup.service.js';

type Routes = typeof routes.consoleCleanup;

// Step 41 (41.5): the Cleanup page, one read. The StaffGuard reads its key from the contract
// (platform.workspaces.read)
@Controller()
export class ConsoleCleanupController {
  constructor(private readonly cleanup: ConsoleCleanupService) {}

  @Endpoint(routes.consoleCleanup.read)
  read(): Promise<RouteResponse<Routes['read']>> {
    return this.cleanup.read();
  }
}
