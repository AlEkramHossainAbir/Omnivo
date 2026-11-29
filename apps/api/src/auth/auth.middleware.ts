import type { IncomingMessage, ServerResponse } from 'node:http';
import { Inject, Injectable, type NestMiddleware } from '@nestjs/common';
import type { Auth } from '@omnivo/auth';

import { runWithPrincipal } from '../common/tenant/tenant-context.js';
import { AUTH } from '../infra/tokens.js';
import { runWithStaff } from '../platform/staff-context.js';

// RFC 6750: `Authorization: Bearer <token>`; scheme case-insensitive
const BEARER = /^Bearer\s+(\S+)$/i;

@Injectable()
export class AuthMiddleware implements NestMiddleware<IncomingMessage, ServerResponse> {
  // পুরো Auth না, শুধু verifier দুটো — টেস্টে DB ছাড়াই চালানো যায়
  constructor(
    @Inject(AUTH) private readonly auth: Pick<Auth, 'getPrincipal' | 'getStaffPrincipal'>,
  ) {}

  async use(req: IncomingMessage, _res: ServerResponse, next: () => void): Promise<void> {
    const token = BEARER.exec(req.headers.authorization ?? '')?.[1];
    if (token === undefined) {
      next();
      return;
    }

    const principal = await this.auth.getPrincipal(token);
    if (principal) {
      // tenant আসে শুধু যাচাই করা টোকেন থেকে — header/body/query থেকে কখনো না
      runWithPrincipal(principal, next);
      return;
    }

    // Step 23a: not a member's token, so maybe a staff member's (another audience). Asked only
    // after the member's check failed, so the ERP's requests pay nothing for it. A staff token
    // lands in its own store, never in the tenant's: on a workspace route it is "no token" (401)
    const staff = await this.auth.getStaffPrincipal(token);
    if (staff) {
      runWithStaff(staff, next);
      return;
    }

    // টোকেন ভুল: context ছাড়াই এগোনো; পাবলিক রুট চলবে, বাকিগুলো AuthGuard 401 দেবে
    next();
  }
}
