import { Controller, Header, Inject, Req, Res, UseGuards } from '@nestjs/common';
import type { IssuedTokens } from '@omnivo/auth';
import { type AuthSession, type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { AppError } from '../common/http/app-error.js';
import { Endpoint } from '../common/http/endpoint.js';
import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import { StaffAuthService } from './staff-auth.service.js';
import {
  clearStaffRefreshCookie,
  STAFF_REFRESH_COOKIE,
  staffSessionResponse,
} from './staff-cookie.js';
import { StaffOriginGuard } from './staff-origin.guard.js';

type Routes = typeof routes.staffAuth;

// Step 23b: the Admin console's sign-in (routes.staffAuth). Every route here is public (there is
// no staff token yet, or it ended) and answers only the console's own page (StaffOriginGuard).
// no-store on each: an answer with a token or a challenge must never sit in a cache
@Controller()
@UseGuards(StaffOriginGuard)
export class StaffAuthController {
  constructor(
    private readonly staffAuth: StaffAuthService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  @Endpoint(routes.staffAuth.signIn)
  @Header('Cache-Control', 'no-store')
  signIn({ body }: RouteInput<Routes['signIn']>): Promise<RouteResponse<Routes['signIn']>> {
    return this.staffAuth.signIn(body);
  }

  @Endpoint(routes.staffAuth.twoStep)
  @Header('Cache-Control', 'no-store')
  async twoStep(
    { body }: RouteInput<Routes['twoStep']>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthSession> {
    return this.start(reply, await this.staffAuth.twoStep(body));
  }

  @Endpoint(routes.staffAuth.setUpTwoStep)
  @Header('Cache-Control', 'no-store')
  async setUpTwoStep(
    { body }: RouteInput<Routes['setUpTwoStep']>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<RouteResponse<Routes['setUpTwoStep']>> {
    const { tokens, recoveryCodes } = await this.staffAuth.setUpTwoStep(body);
    return { session: this.start(reply, tokens), recoveryCodes };
  }

  @Endpoint(routes.staffAuth.refresh)
  @Header('Cache-Control', 'no-store')
  async refresh(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthSession> {
    try {
      return this.start(reply, await this.staffAuth.refresh(request.cookies[STAFF_REFRESH_COOKIE]));
    } catch (error) {
      // A cookie that renews nothing is dropped, like a member's; a 5xx keeps it (the database
      // may be back in a minute, and the sign-in with it)
      if (error instanceof AppError && error.status === 401) {
        clearStaffRefreshCookie(reply, this.config.secureCookies);
      }
      throw error;
    }
  }

  @Endpoint(routes.staffAuth.signOut)
  async signOut(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.staffAuth.signOut(request.cookies[STAFF_REFRESH_COOKIE]);
    clearStaffRefreshCookie(reply, this.config.secureCookies);
  }

  private start(reply: FastifyReply, tokens: IssuedTokens): AuthSession {
    return staffSessionResponse(reply, tokens, this.config.secureCookies);
  }
}
