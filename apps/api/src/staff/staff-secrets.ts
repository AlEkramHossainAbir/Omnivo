import { createHash, randomBytes, randomInt } from 'node:crypto';

import {
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_LENGTH,
  STAFF_RECOVERY_CODE_COUNT,
} from '@omnivo/contracts';

// Step 23b: the random values of a staff sign-in, and how the database keeps them.

// A challenge (decision 2) or a refresh token (decision 4): 32 random bytes, 43 characters of
// base64url. Far too many to guess, so a plain hash is enough to keep: nobody can try every
// token, with or without the database
export function newStaffToken(): string {
  return randomBytes(32).toString('base64url');
}

// SHA-256 in hex: the 64 characters the tables' checks ask for (^[0-9a-f]{64}$). Only the hash is
// kept, so a copy of the database (a backup, a dump) holds no token that opens a sign-in.
//
// Recovery codes are hashed the same way (mine 47). A code is about 2^59 guesses, and it is only
// the second step: someone who reads the hashes from a dump still needs the person's password,
// which Better Auth keeps with scrypt. An HMAC under a server key would add a key to keep for good
// (a changed key would make every code fail), for a code that is useless alone
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

// Ten new recovery codes, as the contracts' schema reads them back: 12 characters of the
// 30-character alphabet, no dashes. randomInt is uniform (crypto.randomInt draws again instead of
// taking a remainder), so no character comes up more often than another. Ten different codes:
// the table's unique index would refuse a second copy, and a repeat would be one code less
export function newRecoveryCodes(): string[] {
  const codes = new Set<string>();
  while (codes.size < STAFF_RECOVERY_CODE_COUNT) {
    let code = '';
    for (let index = 0; index < RECOVERY_CODE_LENGTH; index += 1) {
      code += RECOVERY_CODE_ALPHABET.charAt(randomInt(RECOVERY_CODE_ALPHABET.length));
    }
    codes.add(code);
  }
  return [...codes];
}
