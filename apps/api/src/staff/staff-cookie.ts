import type { IssuedTokens } from '@omnivo/auth';
import type { AuthSession } from '@omnivo/contracts';
import type { FastifyReply } from 'fastify';

// Step 23b (decision 4): the Admin console's refresh cookie. Its own name, so it never replaces a
// member's omnivo_rt in a browser that has both apps open, and its own path, so it goes only with
// the /staff-auth requests (refresh and sign-out), never with an ERP or /admin request.
export const STAFF_REFRESH_COOKIE = 'omnivo_admin_rt';

const COOKIE_PATH = '/staff-auth';

// httpOnly: the console's scripts never see it, so a script injected into a page can't take it
// away. SameSite=Strict: the browser sends it only from a page on the API's own site. That is not
// enough on its own (another tenant's shop is the same site), which is why the routes also check
// the request's Origin (staff-origin.guard.ts)
export function setStaffRefreshCookie(
  reply: FastifyReply,
  token: string,
  expiresAt: Date,
  secure: boolean,
): void {
  reply.setCookie(STAFF_REFRESH_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: COOKIE_PATH,
    // The sign-in's end (12 hours after the code), the same on every refresh: the cookie ends
    // with the sign-in, and the browser drops it by itself after that
    expires: expiresAt,
  });
}

export function clearStaffRefreshCookie(reply: FastifyReply, secure: boolean): void {
  reply.clearCookie(STAFF_REFRESH_COOKIE, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: COOKIE_PATH,
  });
}

// Like a member's sessionResponse (auth/refresh-cookie.ts): the refresh token goes only into the
// cookie, the access token only into the JSON
export function staffSessionResponse(
  reply: FastifyReply,
  tokens: IssuedTokens,
  secure: boolean,
): AuthSession {
  setStaffRefreshCookie(reply, tokens.refreshToken, tokens.refreshTokenExpiresAt, secure);
  return {
    accessToken: tokens.accessToken,
    accessTokenExpiresAt: tokens.accessTokenExpiresAt.toISOString(),
  };
}
