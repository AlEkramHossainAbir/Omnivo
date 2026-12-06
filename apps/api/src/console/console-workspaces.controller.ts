import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { ConsoleBankTransfersService } from './console-bank-transfers.service.js';
import { ConsoleWorkspacesService } from './console-workspaces.service.js';

type Routes = typeof routes.consoleWorkspaces;

// Step 24d (D3–D6): the console's Workspaces pages. Each route's staff permission is in its
// contract (console.ts), and StaffGuard checks it: reading is platform.workspaces.read, more days
// platform.workspaces.extend, a bank transfer platform.payments.record
@Controller()
export class ConsoleWorkspacesController {
  constructor(
    private readonly workspaces: ConsoleWorkspacesService,
    private readonly bankTransfers: ConsoleBankTransfersService,
  ) {}

  @Endpoint(routes.consoleWorkspaces.list)
  list({ query }: RouteInput<Routes['list']>): Promise<RouteResponse<Routes['list']>> {
    return this.workspaces.list(query);
  }

  @Endpoint(routes.consoleWorkspaces.get)
  get({ params }: RouteInput<Routes['get']>): Promise<RouteResponse<Routes['get']>> {
    return this.workspaces.get(params.tenantId);
  }

  @Endpoint(routes.consoleWorkspaces.history)
  history({
    params,
    query,
  }: RouteInput<Routes['history']>): Promise<RouteResponse<Routes['history']>> {
    return this.workspaces.history(params.tenantId, query);
  }

  @Endpoint(routes.consoleWorkspaces.extendTrial)
  extendTrial({
    params,
    body,
  }: RouteInput<Routes['extendTrial']>): Promise<RouteResponse<Routes['extendTrial']>> {
    return this.workspaces.extend(params.tenantId, body, 'trial');
  }

  @Endpoint(routes.consoleWorkspaces.extendGrace)
  extendGrace({
    params,
    body,
  }: RouteInput<Routes['extendGrace']>): Promise<RouteResponse<Routes['extendGrace']>> {
    return this.workspaces.extend(params.tenantId, body, 'grace');
  }

  @Endpoint(routes.consoleWorkspaces.bankTransferQuote)
  bankTransferQuote({
    params,
    body,
  }: RouteInput<Routes['bankTransferQuote']>): Promise<RouteResponse<Routes['bankTransferQuote']>> {
    return this.bankTransfers.quote(params.tenantId, body);
  }

  @Endpoint(routes.consoleWorkspaces.recordBankTransfer)
  recordBankTransfer({
    params,
    body,
  }: RouteInput<Routes['recordBankTransfer']>): Promise<
    RouteResponse<Routes['recordBankTransfer']>
  > {
    return this.bankTransfers.record(params.tenantId, body);
  }
}
