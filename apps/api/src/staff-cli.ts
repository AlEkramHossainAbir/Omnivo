import './env.js';
import { text } from 'node:stream/consumers';
import { parseArgs } from 'node:util';

import { createAuth } from '@omnivo/auth';
import { createDb } from '@omnivo/db';
import { z } from 'zod';

import { loadConfig } from './config.js';
import {
  addStaff,
  listStaff,
  resetStaffTwoStep,
  StaffCommandError,
} from './staff/staff-commands.js';

// Step 23b (decision 6): the third entry point of the API's build, beside main.ts and worker.ts:
// `node dist/staff-cli.js <command>` (pnpm --filter @omnivo/api staff <command>, after a build).
// It needs the API's own .env (the password goes through Better Auth) plus MIGRATOR_DATABASE_URL,
// the only role that may add someone to the team.

const USAGE = `Usage:
  staff add --email <email> --role <role> [--name "<full name>"] [--password-stdin]
      Adds someone to the Omnivo team. An email with no account yet needs --name and
      --password-stdin (the password is read from standard input, so it stays out of the
      shell's history).
  staff list
      Lists the team.
  staff reset-two-step --email <email>
      Clears the person's authenticator app and recovery codes, and ends their console
      sign-ins. For a super admin who lost both, with no other super admin to reset them.

Roles: super_admin, catalog_manager, support, finance.`;

// Everything on standard input, without the line end a typed or echoed password ends with. A
// pipe (printf '%s' "$PW" | …) or a typed line followed by Ctrl-D both work
async function readStdin(): Promise<string> {
  return (await text(process.stdin)).replace(/\r?\n$/, '');
}

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      email: { type: 'string' },
      role: { type: 'string' },
      name: { type: 'string' },
      'password-stdin': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  const command = positionals[0];
  if (values.help || command === undefined) {
    console.log(USAGE);
    return command === undefined && !values.help ? 2 : 0;
  }

  const config = loadConfig(process.env);
  const migratorUrl = z.url().safeParse(process.env.MIGRATOR_DATABASE_URL);
  if (!migratorUrl.success) {
    throw new StaffCommandError('Set MIGRATOR_DATABASE_URL: only the migrator may add staff.');
  }
  // One connection each: a command is a few queries, then the process ends
  const migrator = createDb(migratorUrl.data, { max: 1 });
  const appDb = createDb(config.databaseUrl, { max: 1 });
  const auth = createAuth({ db: appDb, ...config.auth });

  try {
    if (command === 'add') {
      const password = values['password-stdin'] ? await readStdin() : undefined;
      const result = await addStaff(
        { migrator, auth },
        { email: values.email, role: values.role, fullName: values.name, password },
      );
      console.log(
        result.createdAccount
          ? 'Added, with a new account. The first sign-in to the console sets up the app.'
          : 'Added. The first sign-in to the console sets up the app.',
      );
      return 0;
    }
    if (command === 'list') {
      for (const member of await listStaff({ migrator })) {
        const twoStep = member.twoStep ? 'two-step on' : 'two-step not set up';
        console.log(`${member.email}\t${member.fullName}\t${member.role}\t${twoStep}`);
      }
      return 0;
    }
    if (command === 'reset-two-step') {
      await resetStaffTwoStep({ migrator }, { email: values.email });
      console.log('Reset. The next sign-in to the console sets up a new app.');
      return 0;
    }
    console.error(`Unknown command: ${command}\n\n${USAGE}`);
    return 2;
  } finally {
    await migrator.$client.end();
    await appDb.$client.end();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    // A mistake the person can fix gets its sentence alone; anything else is a bug, with its stack
    console.error(error instanceof StaffCommandError ? error.message : error);
    process.exitCode = 1;
  },
);
