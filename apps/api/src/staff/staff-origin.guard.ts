import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import { AppError } from '../common/http/app-error.js';
import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';

// Step 23b (decision 5): the staff sign-in routes answer the Admin console and nothing else. On
// StaffAuthController only (the /staff-auth routes). The /admin routes need no such check: they
// take a bearer token, which a page on another address can't send by itself, the way a browser
// sends a cookie.
//
// Why the Origin and not only SameSite=Strict: SameSite is about the *site* (omnivosoft.com), and
// every tenant's shop is a subdomain of it (sunanshop.omnivosoft.com). A script on a shop page
// would count as same-site, so its POST to /staff-auth/refresh would carry the console's cookie.
// The browser writes the Origin header itself and a page's script can't change it, so it tells the
// console's page from a shop's.
@Injectable()
export class StaffOriginGuard implements CanActivate {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  canActivate(context: ExecutionContext): boolean {
    const { origin, credentialsKey } = this.config.admin;
    // No console on this server: say so plainly, before anything is read or counted
    if (origin === null || credentialsKey === null) {
      throw new AppError(
        503,
        'admin_console_off',
        'The Admin console is not set up on this server (ADMIN_ORIGIN and CREDENTIALS_KEY).',
      );
    }
    // No Origin at all is refused too. A browser always sends one with a POST from a page, and
    // the console is the only client of these routes, so a missing one is a script or a tool. An
    // exact match: the config keeps the origin alone (config.ts), as the browser writes it
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    if (request.headers.origin !== origin) {
      throw new AppError(
        403,
        'staff_origin_refused',
        'The staff sign-in answers only the Admin console.',
      );
    }
    return true;
  }
}
