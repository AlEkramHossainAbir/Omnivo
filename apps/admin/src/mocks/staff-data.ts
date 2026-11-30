import {
  type AuthSession,
  type ChangeStaffRoleInput,
  STAFF_CHALLENGE_MINUTES,
  STAFF_CHALLENGE_TRIES,
  STAFF_RECOVERY_CODE_COUNT,
  STAFF_ROLE_PERMISSIONS,
  STAFF_SESSION_HOURS,
  STAFF_SIGN_IN_LIMITS,
  type StaffMe,
  type StaffMember,
  type StaffSignInInput,
  type StaffSignInResult,
  type StaffTwoStepInput,
  type StaffTwoStepSetupInput,
  type StaffTwoStepSetupResult,
} from '@omnivo/contracts';

import { auditCreated, auditDiff, recordAudit } from './audit-data';
import {
  MOCK_NEW_RECOVERY_CODES,
  MOCK_PASSWORD,
  MOCK_SETUP_SECRET,
  MOCK_SIGNED_IN_KEY,
  MOCK_TWO_STEP_CODE,
  type MockStaff,
  STAFF,
  writeMockKey,
} from './fixtures';
import { MockProblem } from './mock';

// Step 23b.8: the team and its sign-ins in mock mode: staff-auth.service.ts and
// staff-team.service.ts, cut down to what the console can see. What the mock does not do: real
// TOTP codes (one fixed code, fixtures.ts), the 5-minute end of a challenge, the 12-hour end of a
// sign-in, the origin check and the per-address limit. The API's own tests cover those.

interface TeamRow extends MockStaff {
  version: number;
}

// Copies, so a change in one page load never reaches the fixtures (the e2e helpers read them)
const team: TeamRow[] = STAFF.map((person) => ({
  ...person,
  recoveryCodes: [...person.recoveryCodes],
  version: 1,
}));

export function findStaff(userId: string): TeamRow | undefined {
  return team.find((person) => person.userId === userId);
}

// ---------------------------------------------------------------------------------------------
// The access token: "mock-staff-<user id>". The handlers read the person from it on every
// request and look them up on the team, as StaffGuard reads platform_staff: a person taken off
// the team is refused at once (403 staff_only), whatever token they hold

const TOKEN_PREFIX = 'mock-staff-';
const ACCESS_TOKEN_MINUTES = 15;

function sessionFor(person: TeamRow): AuthSession {
  return {
    accessToken: `${TOKEN_PREFIX}${person.userId}`,
    accessTokenExpiresAt: new Date(Date.now() + ACCESS_TOKEN_MINUTES * 60_000).toISOString(),
  };
}

// The user id in a token this mock made, or null for no token (or another one). The handlers then
// look the person up on the team: an id that is not there any more is 403, not 401
export function tokenUserId(header: string | null): string | null {
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
  if (!token?.startsWith(TOKEN_PREFIX)) return null;
  return token.slice(TOKEN_PREFIX.length);
}

// When this tab's sign-in ends: 12 hours after the code. The mock never ends it, but /admin/me
// says when it would, for the account page
const sessionEnds = new Map<string, string>();

function twelveHoursFromNow(): string {
  return new Date(Date.now() + STAFF_SESSION_HOURS * 3_600_000).toISOString();
}

function startSignIn(person: TeamRow): AuthSession {
  sessionEnds.set(person.userId, twelveHoursFromNow());
  writeMockKey(MOCK_SIGNED_IN_KEY, person.userId);
  return sessionFor(person);
}

// The refresh cookie: this tab's key (fixtures.ts). A person no longer on the team, or one whose
// two-step was reset, has no sign-in left (decision 54), like the API's deleted refresh rows
export function refresh(userId: string | null): AuthSession | null {
  const person = userId === null ? undefined : findStaff(userId);
  if (person?.twoStep !== 'on') {
    writeMockKey(MOCK_SIGNED_IN_KEY, null);
    return null;
  }
  // A reload keeps the sign-in it had; a tab a test opened signed in starts its 12 hours now
  if (!sessionEnds.has(person.userId)) sessionEnds.set(person.userId, twelveHoursFromNow());
  return sessionFor(person);
}

export function signOut(): void {
  writeMockKey(MOCK_SIGNED_IN_KEY, null);
}

export function meOf(person: TeamRow): StaffMe {
  return {
    user: { id: person.userId, email: person.email, fullName: person.fullName },
    role: person.role,
    permissions: [...STAFF_ROLE_PERMISSIONS[person.role]],
    recoveryCodesLeft: person.recoveryCodes.length,
    sessionExpiresAt: sessionEnds.get(person.userId) ?? twelveHoursFromNow(),
  };
}

// ---------------------------------------------------------------------------------------------
// The two steps

interface Challenge {
  userId: string;
  kind: 'code' | 'setup';
  tries: number;
}

const challenges = new Map<string, Challenge>();

// Wrong passwords and codes per email, like the API's Redis count (decision 51). The window never
// ends in the mock: a page load is far shorter than 15 minutes
const misses = new Map<string, number>();

function miss(email: string): void {
  misses.set(email, (misses.get(email) ?? 0) + 1);
}

function checkLimit(email: string): void {
  if ((misses.get(email) ?? 0) >= STAFF_SIGN_IN_LIMITS.perEmail) {
    throw new MockProblem(429, 'staff_sign_in_too_many', undefined, {
      minutes: STAFF_SIGN_IN_LIMITS.windowMinutes,
    });
  }
}

function invalidCredentials(): MockProblem {
  return new MockProblem(401, 'invalid_credentials');
}

function challengeEnded(): MockProblem {
  return new MockProblem(401, 'staff_challenge_ended');
}

export function checkPassword(input: StaffSignInInput): StaffSignInResult {
  checkLimit(input.email);
  const person = team.find((member) => member.email === input.email);
  // Someone not on the team gets the same answer as a wrong password (decision 2)
  if (person === undefined || input.password !== MOCK_PASSWORD) {
    miss(input.email);
    throw invalidCredentials();
  }

  // A new sign-in replaces the person's half-done one, as the API deletes their old challenges
  for (const [token, challenge] of challenges) {
    if (challenge.userId === person.userId) challenges.delete(token);
  }
  const challenge = `mock-challenge-${crypto.randomUUID()}`;
  const kind = person.twoStep === 'on' ? 'code' : 'setup';
  challenges.set(challenge, { userId: person.userId, kind, tries: 0 });
  const expiresAt = new Date(Date.now() + STAFF_CHALLENGE_MINUTES * 60_000).toISOString();

  if (kind === 'code') return { step: 'code', challenge, expiresAt };
  const label = `${encodeURIComponent('Omnivo Admin')}:${encodeURIComponent(person.email)}`;
  const params = new URLSearchParams({
    secret: MOCK_SETUP_SECRET,
    issuer: 'Omnivo Admin',
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return {
    step: 'setup',
    challenge,
    expiresAt,
    secret: MOCK_SETUP_SECRET,
    otpauthUri: `otpauth://totp/${label}?${params.toString()}`,
  };
}

// The challenge and its person, for the kind of step asked. A setup challenge sent to the code
// step (or the other way round) is an ended one, as in the API: it costs no try
function openChallenge(token: string, kind: Challenge['kind']): [Challenge, TeamRow] {
  const challenge = challenges.get(token);
  const person = challenge === undefined ? undefined : findStaff(challenge.userId);
  if (challenge?.kind !== kind || person === undefined) throw challengeEnded();
  checkLimit(person.email);
  return [challenge, person];
}

// A wrong code costs a try. The fifth ends the challenge: triesLeft 0, and the console goes back to
// the password (codeRefusal in form-errors.ts)
function wrongCode(
  token: string,
  challenge: Challenge,
  person: TeamRow,
  code: 'two_step_code_wrong' | 'recovery_code_wrong',
): MockProblem {
  challenge.tries += 1;
  miss(person.email);
  const triesLeft = STAFF_CHALLENGE_TRIES - challenge.tries;
  if (triesLeft === 0) challenges.delete(token);
  return new MockProblem(401, code, undefined, { triesLeft });
}

function signedIn(token: string, person: TeamRow): AuthSession {
  challenges.delete(token);
  person.lastSignedInAt = new Date().toISOString();
  recordAudit({
    action: 'staff.signed_in',
    entityType: 'staff',
    entityId: person.userId,
    actor: person,
  });
  return startSignIn(person);
}

export function finishSignIn(input: StaffTwoStepInput): AuthSession {
  const [challenge, person] = openChallenge(input.challenge, 'code');
  if (input.method === 'code') {
    if (input.code !== MOCK_TWO_STEP_CODE) {
      throw wrongCode(input.challenge, challenge, person, 'two_step_code_wrong');
    }
    return signedIn(input.challenge, person);
  }
  // The schema made it upper case without dashes, the form the codes are kept in
  const index = person.recoveryCodes.indexOf(input.code);
  if (index === -1) throw wrongCode(input.challenge, challenge, person, 'recovery_code_wrong');
  // Used once: it is gone from the list, so the next try with it is wrong
  person.recoveryCodes.splice(index, 1);
  recordAudit({
    action: 'staff.recovery_code_used',
    entityType: 'staff',
    entityId: person.userId,
    actor: person,
  });
  return signedIn(input.challenge, person);
}

export function setUpTwoStep(input: StaffTwoStepSetupInput): StaffTwoStepSetupResult {
  const [challenge, person] = openChallenge(input.challenge, 'setup');
  if (input.code !== MOCK_TWO_STEP_CODE) {
    throw wrongCode(input.challenge, challenge, person, 'two_step_code_wrong');
  }
  person.twoStep = 'on';
  person.recoveryCodes = MOCK_NEW_RECOVERY_CODES.map((code) => code.replaceAll('-', ''));
  person.version += 1;
  recordAudit({
    action: 'staff.two_step_enabled',
    entityType: 'staff',
    entityId: person.userId,
    actor: person,
  });
  return {
    session: signedIn(input.challenge, person),
    recoveryCodes: [...MOCK_NEW_RECOVERY_CODES],
  };
}

// ---------------------------------------------------------------------------------------------
// The team page (staff-team.service.ts)

function toMember(person: TeamRow): StaffMember {
  return {
    userId: person.userId,
    email: person.email,
    fullName: person.fullName,
    role: person.role,
    twoStep: person.twoStep,
    recoveryCodesLeft: person.recoveryCodes.length,
    lastSignedInAt: person.lastSignedInAt,
    addedAt: person.addedAt,
    version: person.version,
  };
}

export function listTeam(): StaffMember[] {
  return [...team].sort((a, b) => a.addedAt.localeCompare(b.addedAt)).map(toMember);
}

// The person a change names, after the API's checks in its order: not oneself, on the team, and
// not changed by someone else since the list loaded
function target(actor: TeamRow, userId: string, version: number): TeamRow {
  if (userId === actor.userId) throw new MockProblem(409, 'staff_self');
  const person = findStaff(userId);
  if (person === undefined) throw new MockProblem(404, 'staff_not_found');
  if (person.version !== version) throw new MockProblem(409, 'version_conflict');
  return person;
}

// The last super admin can't go. The person asking is a super admin themself, so from the
// console this holds by itself; it is here for the same rule as the API (decision 46)
function keepASuperAdmin(person: TeamRow, nextRole: TeamRow['role'] | null): void {
  if (person.role !== 'super_admin' || nextRole === 'super_admin') return;
  const others = team.filter((member) => member.role === 'super_admin' && member !== person);
  if (others.length === 0) throw new MockProblem(409, 'staff_last_super_admin');
}

export function changeRole(
  actor: TeamRow,
  userId: string,
  input: ChangeStaffRoleInput,
): StaffMember {
  const person = target(actor, userId, input.version);
  // The same role is no change: no new version and no audit row, as in the API
  if (person.role === input.role) return toMember(person);
  keepASuperAdmin(person, input.role);
  const before = person.role;
  person.role = input.role;
  person.version += 1;
  recordAudit({
    action: 'staff.role_changed',
    entityType: 'staff',
    entityId: userId,
    actor,
    changes: auditDiff({ role: before }, { role: input.role }),
  });
  return toMember(person);
}

export function resetTwoStep(actor: TeamRow, userId: string, version: number): StaffMember {
  const person = target(actor, userId, version);
  person.twoStep = 'not_set_up';
  person.recoveryCodes = [];
  person.version += 1;
  recordAudit({ action: 'staff.two_step_reset', entityType: 'staff', entityId: userId, actor });
  return toMember(person);
}

export function removeStaff(actor: TeamRow, userId: string, version: number): void {
  const person = target(actor, userId, version);
  keepASuperAdmin(person, null);
  team.splice(team.indexOf(person), 1);
  recordAudit({
    action: 'staff.removed',
    entityType: 'staff',
    entityId: userId,
    actor,
    changes: auditDiff({ role: person.role }, { role: null }),
  });
}

// ---------------------------------------------------------------------------------------------
// The team's history: each person put on the team by the command, the app set up at their first
// sign-in, then a sign-in on most working days of the last month. More than one page of the audit
// log (50 rows), so its paging can be seen

const DAY = 86_400_000;

function daysAgo(days: number, hour: number): string {
  const day = new Date(Date.now() - days * DAY);
  day.setUTCHours(hour, (days * 7) % 60, 0, 0);
  return day.toISOString();
}

// How many days of the last month each person signed in on (Sabbir: none yet)
const SIGN_IN_DAYS: Record<string, number> = {
  'nusrat@omnivosoft.com': 24,
  'tanvir@omnivosoft.com': 18,
  'rafiq@omnivosoft.com': 12,
  'mitu@omnivosoft.com': 8,
};

for (const person of team) {
  recordAudit({
    action: 'staff.added',
    entityType: 'staff',
    entityId: person.userId,
    actor: null,
    changes: auditCreated({ role: person.role }),
    at: person.addedAt,
  });
  if (person.twoStep === 'on') {
    recordAudit({
      action: 'staff.two_step_enabled',
      entityType: 'staff',
      entityId: person.userId,
      actor: person,
      at: new Date(Date.parse(person.addedAt) + 3_600_000).toISOString(),
    });
  }
  const days = SIGN_IN_DAYS[person.email] ?? 0;
  for (let day = 1; day <= days; day += 1) {
    recordAudit({
      action: 'staff.signed_in',
      entityType: 'staff',
      entityId: person.userId,
      actor: person,
      // Every person's days spread over the month, so the log mixes them as a real one would
      at: daysAgo(Math.round((day * 30) / days), 3 + (day % 6)),
    });
  }
}

// A person with fewer codes than ten used some: the log says so, as it would
for (const person of team) {
  if (person.twoStep === 'on' && person.recoveryCodes.length < STAFF_RECOVERY_CODE_COUNT) {
    recordAudit({
      action: 'staff.recovery_code_used',
      entityType: 'staff',
      entityId: person.userId,
      actor: person,
      at: daysAgo(9, 4),
    });
  }
}
