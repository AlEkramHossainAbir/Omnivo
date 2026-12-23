import { CONSOLE_PERSON_DELETE_BLOCKERS, type ConsolePersonDeleteBlocker } from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 31b: the one delete of a workspace and of a person (R1). The console's People page uses it
// now; the 3-month job (Pending work) will use the same functions, never a copy. Everything runs in
// the database (migration 0123) as omnivo_migrator, so the caller's transaction must be
// omnivo_platform first (PlatformDb, or asPlatform()): only that role may EXECUTE them.
//
// Every answer is parsed: tx.execute gives rows of no known shape, and a cast would hide a wrong
// column. The blockers are parsed with the contract's own enum, so a code added in SQL without one
// in the contract fails loudly in the test, not quietly in the dialog.

const contentsSchema = z.object({
  rows: z.record(z.string(), z.number().int().min(1)),
  files: z.array(z.string()),
  shopImages: z.array(z.uuid()),
});
export type WorkspaceContents = z.output<typeof contentsSchema>;

export async function workspaceContents(
  tx: Transaction,
  tenantId: string,
): Promise<WorkspaceContents> {
  const [row] = z
    .array(z.object({ contents: contentsSchema }))
    .parse(
      await tx.execute(sql`SELECT platform_workspace_contents(${tenantId}::uuid) AS contents`),
    );
  if (row === undefined) throw new Error('platform_workspace_contents gave no row');
  return row.contents;
}

// tenantId null: the person has no workspace of their own (R4). Drizzle sends null as a parameter,
// and NULL::uuid is what the SQL function reads as "no workspace"
export async function personDeleteBlockers(
  tx: Transaction,
  userId: string,
  tenantId: string | null,
): Promise<ConsolePersonDeleteBlocker[]> {
  const [row] = z
    .array(z.object({ blockers: z.array(z.enum(CONSOLE_PERSON_DELETE_BLOCKERS)) }))
    .parse(
      await tx.execute(
        sql`SELECT platform_person_delete_blockers(${userId}::uuid, ${tenantId}::uuid) AS blockers`,
      ),
    );
  if (row === undefined) throw new Error('platform_person_delete_blockers gave no row');
  return row.blockers;
}

// Every row of the workspace and the workspace itself. Answers what was there, read in the same
// transaction right before, so the audit row's counts are exactly what went (R6) and the files are
// exactly the ones to delete after the commit (R5)
export async function deleteWorkspace(
  tx: Transaction,
  tenantId: string,
): Promise<WorkspaceContents> {
  const contents = await workspaceContents(tx, tenantId);
  await tx.execute(sql`SELECT platform_delete_workspace(${tenantId}::uuid)`);
  return contents;
}

// Step 41: the workspace's own blockers (31b's list), for the cleanup job and its console page.
// The same function the person's blockers call for their workspace
export async function workspaceDeleteBlockers(
  tx: Transaction,
  tenantId: string,
): Promise<ConsolePersonDeleteBlocker[]> {
  const [row] = z
    .array(z.object({ blockers: z.array(z.enum(CONSOLE_PERSON_DELETE_BLOCKERS)) }))
    .parse(
      await tx.execute(
        sql`SELECT platform_workspace_delete_blockers(${tenantId}::uuid) AS blockers`,
      ),
    );
  if (row === undefined) throw new Error('platform_workspace_delete_blockers gave no row');
  return row.blockers;
}

// Step 41 (U8): every person with a membership in the workspace, removed ones too (migration
// 0126). Read before the delete: after it, the memberships are gone
export async function workspacePeople(tx: Transaction, tenantId: string): Promise<string[]> {
  const [row] = z
    .array(z.object({ people: z.array(z.uuid()) }))
    .parse(await tx.execute(sql`SELECT platform_workspace_people(${tenantId}::uuid) AS people`));
  if (row === undefined) throw new Error('platform_workspace_people gave no row');
  return row.people;
}

// After the workspace: its rows point at the person
export async function deletePerson(tx: Transaction, userId: string): Promise<void> {
  await tx.execute(sql`SELECT platform_delete_user(${userId}::uuid)`);
}
