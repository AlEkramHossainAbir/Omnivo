import { createHash, randomBytes } from 'node:crypto';

// Step 23a: a preview link's token. 32 random bytes (256 bits) as 43 base64url characters, inside
// the contract's 20 to 512 (planPreviewTokenSchema). Only its SHA-256 is kept
// (plan_preview_tokens), like a share link's (documents/share-token.ts): the token is random, not
// a password a person chose, so a fast hash is enough, and a database dump opens no preview.
// Apart from both services, because the console makes the token and the website's route checks it
export function hashPreviewToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newPreviewToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashPreviewToken(token) };
}
