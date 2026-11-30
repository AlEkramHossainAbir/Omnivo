import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Step 23b (decision 1): the 6-digit codes of an authenticator app, written here instead of
// taken from a library or Better Auth's twoFactor plugin. Two small RFCs: HOTP (RFC 4226) turns a
// secret and a counter into a code, and TOTP (RFC 6238) uses the time as the counter. totp.spec.ts
// checks this file against the RFCs' own test values.

// RFC 4648's Base32 alphabet: what every authenticator app reads from a QR code or a typed key
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// 20 bytes (160 bits): RFC 4226 asks for at least 128 and recommends 160, the size of a SHA-1
// output. In Base32 it is 32 characters, a key short enough to type from the screen
const SECRET_BYTES = 20;

export interface TotpOptions {
  digits: number;
  periodSeconds: number;
}

// Bytes → Base32 without padding ("=" at the end). Google's key URI format leaves the padding
// out, and some apps refuse a key that has it
export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32.charAt((value >>> (bits - 5)) & 31);
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32.charAt((value << (5 - bits)) & 31);
  return output;
}

// Base32 → bytes, or null when a character is not in the alphabet. Only our own secrets come in
// here (opened from the database), so a null is a bug the caller throws on, never a person's typo
export function base32Decode(text: string): Buffer | null {
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const char of text.replace(/=+$/, '')) {
    const index = BASE32.indexOf(char);
    if (index === -1) return null;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

// A new secret, in Base32, the form it is sealed, shown and put in the QR code
export function newTotpSecret(): string {
  return base32Encode(randomBytes(SECRET_BYTES));
}

// RFC 4226 section 5.3: HMAC-SHA-1 of the 8-byte counter, then "dynamic truncation": the last
// nibble picks 4 bytes of the HMAC, the top bit is dropped (so the number is the same signed or
// unsigned), and the last `digits` digits are the code. SHA-1 is what the apps use by default; it
// is safe here, because HMAC needs no collision resistance
export function hotp(secret: Buffer, counter: number, digits: number): string {
  const message = Buffer.alloc(8);
  // A BigInt, because a JavaScript number has no 64-bit integer write. The counter is a time step
  // (about 59 million today), so it always fits
  message.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', secret).update(message).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const number = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 10 ** digits).padStart(digits, '0');
}

// RFC 6238: the counter is the number of whole periods since 1970
export function totpStep(atMs: number, periodSeconds: number): number {
  return Math.floor(atMs / 1000 / periodSeconds);
}

// The step a typed code belongs to, or null when it matches none. One step either side of now:
// a phone's clock a few seconds off, or a code typed in the last second of its 30, still works
// (RFC 6238 section 5.2 suggests at most one step of drift). The caller still checks that the
// step is newer than the last one accepted, so a code never works twice.
//
// Every candidate is compared, and with timingSafeEqual: a comparison that stops at the first
// wrong digit, or a loop that stops at the first match, would let the answer's timing tell a
// guesser something. Both strings have `digits` characters (the contracts' schema checks the
// typed one), so timingSafeEqual never throws on a length difference
export function verifyTotp(
  secret: Buffer,
  code: string,
  atMs: number,
  options: TotpOptions,
): number | null {
  const now = totpStep(atMs, options.periodSeconds);
  const typed = Buffer.from(code);
  let matched: number | null = null;
  for (const step of [now - 1, now, now + 1]) {
    const expected = Buffer.from(hotp(secret, step, options.digits));
    if (expected.length === typed.length && timingSafeEqual(expected, typed)) {
      // The newest match wins: if one code matched two steps (one in a million), the later step is
      // the one the app showed last, and accepting it never lets an older code in again
      matched = step;
    }
  }
  return matched;
}

// The QR code's text (Google's "Key Uri Format", which every app reads). The label is the issuer
// and the email, so the app's list says "Omnivo Admin (farhana@omnivo.app)" and is never mixed
// up with an ERP account of the same email in the same app. The digits and the period are
// written even though they are the defaults: an app that reads them shows the same codes, and one
// that ignores them uses the same defaults anyway
export function otpauthUri(input: {
  issuer: string;
  accountName: string;
  secret: string;
  options: TotpOptions;
}): string {
  const label = `${encodeURIComponent(input.issuer)}:${encodeURIComponent(input.accountName)}`;
  const params = new URLSearchParams({
    secret: input.secret,
    issuer: input.issuer,
    algorithm: 'SHA1',
    digits: String(input.options.digits),
    period: String(input.options.periodSeconds),
  });
  // URLSearchParams writes a space as "+", which some apps show as a "+" in the issuer. %20 is
  // read right by all of them
  return `otpauth://totp/${label}?${params.toString().replace(/\+/g, '%20')}`;
}
