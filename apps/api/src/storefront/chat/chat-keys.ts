import { type CredentialsKey, openSecret, sealSecret } from '../../payments/credentials.js';

// Step 44a: a bot's token in its own box, sealed for this table and this workspace: a box copied to
// another table or another workspace does not open
export function sealBotToken(
  key: CredentialsKey,
  tenantId: string,
  token: string,
): { tokenSealed: Buffer; keyVersion: number } {
  const { sealed, keyVersion } = sealSecret(key, 'chat_channels', tenantId, token);
  return { tokenSealed: sealed, keyVersion };
}

// null: disconnected, no CREDENTIALS_KEY here, or a box sealed by another key
export function openBotToken(
  key: CredentialsKey | null,
  row: { tenantId: string; tokenSealed: Buffer | null; keyVersion: number | null },
): string | null {
  if (key === null || row.tokenSealed === null || row.keyVersion === null) return null;
  return openSecret(key, 'chat_channels', row.tenantId, row.tokenSealed, row.keyVersion);
}
