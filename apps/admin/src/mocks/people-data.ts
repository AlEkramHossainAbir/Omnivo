import type {
  ConsolePerson,
  ConsolePersonActionInput,
  ConsolePersonDeleteBlocker,
  ConsolePersonDeleteInput,
  ConsolePersonDeletion,
  ConsolePersonPage,
  ConsolePersonQuery,
  ConsolePersonVersionInput,
  PlatformAuditPage,
} from '@omnivo/contracts';

import { listAudit, recordAudit } from './audit-data';
import { removeWorkspace, workspaceDeleteBlockers } from './console-data';
import { type MockStaff, STAFF } from './fixtures';
import { MockProblem } from './mock';

// Step 31a: the People page in mock mode. Six people, one per thing the page must show: an owner
// who is the only owner of her workspace, an owner who never opened his link (sent yesterday), a
// member who joined by an invitation, a turned-off account, an account in no workspace, and
// Nusrat, who is on the team. The refusals are the API's (console-people.service.ts). The data
// starts again on every page load, like the rest of the mock.

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const now = Date.now();
const ago = (ms: number) => new Date(now - ms).toISOString();

// The workspaces' ids are console-data.ts's, so a person's workspace opens its real mock page
const RAHMAN = {
  id: '5b7d2e40-1c3a-4f6e-9d21-7a8b9c0d1e2f',
  name: 'Rahman Garments',
  subdomain: 'rahman',
};
const KARIM = {
  id: 'a4b6c8d0-e2f4-4a6b-9c8d-0e2f4a6b8c0d',
  name: 'Karim Electronics',
  subdomain: 'karimelectronics',
};
// Step 31b: a sign-up with nothing in it, the one the delete dialog lets go
const BOGURA = {
  id: 'd6e8f0a2-b4c6-4d8e-9f0a-2b4c6d8e0f1a',
  name: 'Bogura Mart',
  subdomain: 'boguramart',
};

const [nusrat] = STAFF;
if (nusrat === undefined) throw new Error('The mock team has a super admin');

// A link's life: 24 hours from when it was sent (EMAIL_VERIFICATION_TTL_HOURS)
const LINK_MS = 24 * HOUR_MS;
const karimSent = ago(20 * HOUR_MS);

const people: ConsolePerson[] = [
  {
    id: nusrat.userId,
    fullName: nusrat.fullName,
    email: nusrat.email,
    emailConfirmed: false,
    disabledAt: null,
    isStaff: true,
    workspaceCount: 0,
    lastSignedInAt: null,
    createdAt: nusrat.addedAt,
    version: 1,
    disabledBy: null,
    openSignIns: 0,
    emailLink: null,
    workspaces: [],
  },
  {
    id: '6c1a9e2b-3d4f-4a5b-8c6d-7e8f9a0b1c2d',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahmangarments.com',
    emailConfirmed: true,
    disabledAt: null,
    isStaff: false,
    workspaceCount: 1,
    lastSignedInAt: ago(3 * HOUR_MS),
    createdAt: ago(9 * DAY_MS),
    version: 3,
    disabledBy: null,
    openSignIns: 2,
    emailLink: {
      workspaceId: RAHMAN.id,
      sentAt: ago(9 * DAY_MS),
      expiresAt: ago(8 * DAY_MS),
      confirmedAt: ago(9 * DAY_MS - 10 * 60 * 1000),
    },
    workspaces: [
      {
        ...RAHMAN,
        owner: true,
        onlyOwner: true,
        joinedAt: ago(9 * DAY_MS),
        activeDevices: 2,
        lastSyncAt: ago(3 * HOUR_MS),
      },
    ],
  },
  {
    id: '3e5a7c9e-1b3d-4f5a-8c9e-1b3d5f7a9c1e',
    fullName: 'Abdul Karim',
    email: 'karim@karimelectronics.com.bd',
    emailConfirmed: false,
    disabledAt: null,
    isStaff: false,
    workspaceCount: 1,
    lastSignedInAt: null,
    createdAt: ago(DAY_MS),
    version: 1,
    disabledBy: null,
    openSignIns: 0,
    emailLink: {
      workspaceId: KARIM.id,
      sentAt: karimSent,
      expiresAt: new Date(new Date(karimSent).getTime() + LINK_MS).toISOString(),
      confirmedAt: null,
    },
    workspaces: [
      {
        ...KARIM,
        owner: true,
        onlyOwner: true,
        joinedAt: ago(DAY_MS),
        activeDevices: 0,
        lastSyncAt: null,
      },
    ],
  },
  {
    id: '4f6a8c0e-2b4d-4f6a-8c0e-2b4d6f8a0c2e',
    fullName: 'Rafiq Uddin',
    email: 'rafiq@boguramart.com',
    emailConfirmed: false,
    disabledAt: null,
    isStaff: false,
    workspaceCount: 1,
    lastSignedInAt: null,
    createdAt: ago(2 * DAY_MS),
    version: 1,
    disabledBy: null,
    openSignIns: 0,
    emailLink: {
      workspaceId: BOGURA.id,
      sentAt: ago(2 * DAY_MS),
      expiresAt: ago(DAY_MS),
      confirmedAt: null,
    },
    workspaces: [
      {
        ...BOGURA,
        owner: true,
        onlyOwner: true,
        joinedAt: ago(2 * DAY_MS),
        activeDevices: 0,
        lastSyncAt: null,
      },
    ],
  },
  {
    id: '8b0d2f4a-6c8e-4a0b-9d2f-4a6c8e0b2d4f',
    fullName: 'Sumi Akter',
    email: 'sumi@rahmangarments.com',
    emailConfirmed: true,
    disabledAt: null,
    isStaff: false,
    workspaceCount: 1,
    lastSignedInAt: ago(2 * DAY_MS),
    createdAt: ago(5 * DAY_MS),
    version: 2,
    disabledBy: null,
    openSignIns: 1,
    // Joined by an invitation: no link of her own
    emailLink: null,
    workspaces: [
      {
        ...RAHMAN,
        owner: false,
        onlyOwner: false,
        joinedAt: ago(5 * DAY_MS),
        activeDevices: 1,
        lastSyncAt: ago(2 * DAY_MS),
      },
    ],
  },
  {
    id: '2c4e6a8c-0e2a-4c4e-8a6c-8e0a2c4e6a8c',
    fullName: 'Jahid Hasan',
    email: 'jahid@quickmart.example',
    emailConfirmed: true,
    disabledAt: ago(4 * DAY_MS),
    isStaff: false,
    workspaceCount: 0,
    lastSignedInAt: ago(6 * DAY_MS),
    createdAt: ago(7 * DAY_MS),
    version: 4,
    disabledBy: { id: nusrat.userId, fullName: nusrat.fullName },
    openSignIns: 0,
    emailLink: null,
    workspaces: [],
  },
  {
    id: '5d7f9b1d-3f5b-4d7f-9b1d-3f5b7d9f1b3d',
    fullName: 'Tahmina Khatun',
    email: 'tahmina@greenleafagro.com',
    emailConfirmed: true,
    disabledAt: null,
    isStaff: false,
    workspaceCount: 0,
    lastSignedInAt: null,
    createdAt: ago(30 * DAY_MS),
    version: 2,
    disabledBy: null,
    openSignIns: 0,
    emailLink: null,
    workspaces: [],
  },
];

// Jahid's turn-off, so his page's history says why
recordAudit({
  action: 'user.disabled',
  entityType: 'user',
  entityId: '2c4e6a8c-0e2a-4c4e-8a6c-8e0a2c4e6a8c',
  actor: nusrat,
  changes: {
    reason: { from: null, to: 'A fake sign-up: the company and the phone number do not exist.' },
    disabledAt: { from: null, to: ago(4 * DAY_MS) },
  },
  at: ago(4 * DAY_MS),
});

// When each person's last link went from the console, for the API's limit of one a minute (P10)
const linkSentAt = new Map<string, number>();

function find(userId: string): ConsolePerson {
  const person = people.find((row) => row.id === userId);
  if (person === undefined) throw new MockProblem(404, 'not_found');
  return person;
}

// The checks every action makes first, in the API's order
function checked(userId: string, version: number): ConsolePerson {
  const person = find(userId);
  if (person.version !== version) throw new MockProblem(409, 'version_conflict');
  return person;
}

function refuseStaff(person: ConsolePerson): void {
  if (person.isStaff) throw new MockProblem(409, 'console_person_is_staff');
}

export function listPeople(query: ConsolePersonQuery): ConsolePersonPage {
  const text = query.search?.toLowerCase();
  const matching = people
    .filter(
      (person) =>
        text === undefined ||
        person.email.toLowerCase().includes(text) ||
        person.fullName.toLowerCase().includes(text),
    )
    .filter(
      (person) =>
        query.filter === undefined ||
        (query.filter === 'unconfirmed'
          ? !person.emailConfirmed && person.disabledAt === null
          : person.disabledAt !== null),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // The cursor is how many rows came before, like the audit mock's
  const start = query.cursor === undefined ? 0 : Number(query.cursor);
  const end = start + query.limit;
  return {
    items: matching.slice(start, end).map((person) => ({
      id: person.id,
      fullName: person.fullName,
      email: person.email,
      emailConfirmed: person.emailConfirmed,
      disabledAt: person.disabledAt,
      isStaff: person.isStaff,
      workspaceCount: person.workspaceCount,
      lastSignedInAt: person.lastSignedInAt,
      createdAt: person.createdAt,
    })),
    nextCursor: end < matching.length ? String(end) : null,
  };
}

export function getPerson(userId: string): ConsolePerson {
  return find(userId);
}

export function personHistory(
  userId: string,
  limit: number,
  cursor: string | undefined,
): PlatformAuditPage {
  find(userId);
  return listAudit({ entityType: 'user', entityId: userId, limit, cursor });
}

export function sendLink(
  userId: string,
  { version }: ConsolePersonVersionInput,
  actor: MockStaff,
): ConsolePerson {
  const person = checked(userId, version);
  if (person.emailConfirmed) throw new MockProblem(409, 'console_email_confirmed');
  if (person.disabledAt !== null) throw new MockProblem(409, 'console_person_disabled');
  if (person.emailLink?.confirmedAt !== null) {
    throw new MockProblem(409, 'console_no_email_link');
  }
  refuseStaff(person);
  const last = linkSentAt.get(userId);
  if (last !== undefined && Date.now() - last < 60_000) {
    throw new MockProblem(429, 'console_link_limit');
  }
  linkSentAt.set(userId, Date.now());
  // The worker has not sent it yet: "The link is on its way"
  person.emailLink = { ...person.emailLink, sentAt: null };
  recordAudit({
    action: 'user.link_sent',
    entityType: 'user',
    entityId: userId,
    workspaceId: person.emailLink.workspaceId,
    actor,
  });
  return person;
}

export function confirmEmail(
  userId: string,
  { reason, version }: ConsolePersonActionInput,
  actor: MockStaff,
): ConsolePerson {
  const person = checked(userId, version);
  if (person.emailConfirmed) throw new MockProblem(409, 'console_email_confirmed');
  if (person.disabledAt !== null) throw new MockProblem(409, 'console_person_disabled');
  refuseStaff(person);
  const link = person.emailLink;
  person.emailConfirmed = true;
  person.version += 1;
  if (link !== null) person.emailLink = { ...link, confirmedAt: new Date().toISOString() };
  recordAudit({
    action: 'user.email_confirmed',
    entityType: 'user',
    entityId: userId,
    ...(link !== null && { workspaceId: link.workspaceId }),
    actor,
    changes: {
      reason: { from: null, to: reason },
      emailConfirmed: { from: false, to: true },
    },
  });
  return person;
}

export function setDisabled(
  userId: string,
  disabled: boolean,
  { reason, version }: ConsolePersonActionInput,
  actor: MockStaff,
): ConsolePerson {
  const person = checked(userId, version);
  // A second click with the new version changes nothing and logs nothing, like the API
  if ((person.disabledAt !== null) === disabled) return person;
  refuseStaff(person);
  const before = person.disabledAt;
  const at = new Date().toISOString();
  person.disabledAt = disabled ? at : null;
  person.disabledBy = disabled ? { id: actor.userId, fullName: actor.fullName } : null;
  // P4: every sign-in ends
  if (disabled) person.openSignIns = 0;
  person.version += 1;
  recordAudit({
    action: disabled ? 'user.disabled' : 'user.enabled',
    entityType: 'user',
    entityId: userId,
    actor,
    changes: {
      reason: { from: null, to: reason },
      disabledAt: { from: before, to: disabled ? at : null },
    },
  });
  return person;
}

// Step 31b: the delete. The rules are the API's (platform_person_delete_blockers), in its order;
// a person's own workspace is the one they own alone. The mock's counts are what a fresh sign-up
// has
const FRESH_WORKSPACE_TABLES = [
  { name: 'ledger_accounts', rows: 66 },
  { name: 'stock_accounts', rows: 11 },
  { name: 'units', rows: 9 },
  { name: 'roles', rows: 6 },
  { name: 'email_verifications', rows: 1 },
  { name: 'memberships', rows: 1 },
  { name: 'tenant_settings', rows: 1 },
  { name: 'tenant_subscriptions', rows: 1 },
];

function deletionOf(person: ConsolePerson): ConsolePersonDeletion {
  const own = person.workspaces.find((workspace) => workspace.onlyOwner);
  const blockers: ConsolePersonDeleteBlocker[] = [];
  if (person.isStaff) blockers.push('staff');
  if (person.emailConfirmed) blockers.push('email_confirmed');
  if (person.workspaces.some((workspace) => workspace.id !== own?.id)) {
    blockers.push('other_workspaces');
  }
  if (own !== undefined) blockers.push(...workspaceDeleteBlockers(own.id));
  return {
    person: {
      id: person.id,
      fullName: person.fullName,
      email: person.email,
      version: person.version,
    },
    workspace: own === undefined ? null : { id: own.id, name: own.name, subdomain: own.subdomain },
    blockers,
    tables: own === undefined ? [] : FRESH_WORKSPACE_TABLES,
    files: 0,
  };
}

export function personDeletion(userId: string): ConsolePersonDeletion {
  return deletionOf(find(userId));
}

export function deletePerson(
  userId: string,
  { email, reason, version }: ConsolePersonDeleteInput,
  actor: MockStaff,
): void {
  const person = checked(userId, version);
  if (email.trim().toLowerCase() !== person.email.toLowerCase()) {
    throw new MockProblem(422, 'console_delete_email_mismatch', {
      email: ['console_delete_email_mismatch'],
    });
  }
  const deletion = deletionOf(person);
  if (deletion.blockers.length > 0) throw new MockProblem(409, 'console_person_not_deletable');
  const { workspace } = deletion;
  if (workspace !== null) {
    removeWorkspace(workspace.id);
    recordAudit({
      action: 'workspace.deleted',
      entityType: 'workspace',
      entityId: workspace.id,
      workspaceId: workspace.id,
      actor,
      changes: {
        reason: { from: null, to: reason },
        name: { from: workspace.name, to: null },
        subdomain: { from: workspace.subdomain, to: null },
      },
    });
  }
  people.splice(people.indexOf(person), 1);
  recordAudit({
    action: 'user.deleted',
    entityType: 'user',
    entityId: userId,
    ...(workspace !== null && { workspaceId: workspace.id }),
    actor,
    changes: {
      reason: { from: null, to: reason },
      email: { from: person.email, to: null },
      fullName: { from: person.fullName, to: null },
    },
  });
}
