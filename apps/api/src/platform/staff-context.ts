import { AsyncLocalStorage } from 'node:async_hooks';
import type { StaffPrincipal } from '@omnivo/auth';

// Step 23a: the staff member behind a request of the Admin console. Its own storage, apart from
// tenantStorage (tenant-context.ts): a staff request has no workspace, and keeping it out of that
// store means every workspace helper (getTenantId, currentPrincipal, withTenant) still throws on a
// staff request instead of quietly running without a tenant.
const staffStorage = new AsyncLocalStorage<StaffPrincipal>();

export function runWithStaff<T>(principal: StaffPrincipal, fn: () => T): T {
  return staffStorage.run(principal, fn);
}

// undefined = no staff token on this request (the guard then answers staff_only)
export function staffPrincipal(): StaffPrincipal | undefined {
  return staffStorage.getStore();
}

// For the services behind a staff route, where the guard has already checked the token
export function currentStaffId(): string {
  const principal = staffStorage.getStore();
  if (!principal) throw new Error('No staff member — is this route auth: staff?');
  return principal.userId;
}
