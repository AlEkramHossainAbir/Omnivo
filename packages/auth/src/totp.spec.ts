import { describe, expect, it } from 'vitest';

import {
  base32Decode,
  base32Encode,
  hotp,
  newTotpSecret,
  otpauthUri,
  totpStep,
  verifyTotp,
} from './totp.js';

// The RFCs' own test values. If one of these fails, the codes would not match any real app's
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');
const APP = { digits: 6, periodSeconds: 30 };

describe('base32 (RFC 4648 section 10, without padding)', () => {
  const vectors: [string, string][] = [
    ['', ''],
    ['f', 'MY'],
    ['fo', 'MZXQ'],
    ['foo', 'MZXW6'],
    ['foob', 'MZXW6YQ'],
    ['fooba', 'MZXW6YTB'],
    ['foobar', 'MZXW6YTBOI'],
  ];

  it.each(vectors)('writes %j as %j and reads it back', (text, encoded) => {
    expect(base32Encode(Buffer.from(text))).toBe(encoded);
    expect(base32Decode(encoded)?.toString()).toBe(text);
  });

  it('reads a key with its padding too, and refuses a character outside the alphabet', () => {
    expect(base32Decode('MZXW6YQ=')?.toString()).toBe('foob');
    expect(base32Decode('MZXW1')).toBeNull();
  });
});

describe('hotp (RFC 4226 appendix D)', () => {
  const codes = [
    '755224',
    '287082',
    '359152',
    '969429',
    '338314',
    '254676',
    '287922',
    '162583',
    '399871',
    '520489',
  ];

  it.each(codes.map((code, counter) => [counter, code] as const))(
    'counter %i gives %s',
    (counter, code) => {
      expect(hotp(RFC_SECRET, counter, 6)).toBe(code);
    },
  );
});

describe('totp (RFC 6238 appendix B, SHA-1)', () => {
  const vectors: [number, string][] = [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ];

  it.each(vectors)('at %i s the 8-digit code is %s', (seconds, code) => {
    expect(hotp(RFC_SECRET, totpStep(seconds * 1000, 30), 8)).toBe(code);
  });
});

describe('verifyTotp', () => {
  const at = 1_111_111_111_000;
  const step = totpStep(at, 30);

  it('accepts the code of now and of one step either side, and says which step', () => {
    for (const offset of [-1, 0, 1]) {
      const code = hotp(RFC_SECRET, step + offset, 6);
      expect(verifyTotp(RFC_SECRET, code, at, APP)).toBe(step + offset);
    }
  });

  it('refuses a code two steps away, and a wrong code', () => {
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 2, 6), at, APP)).toBeNull();
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step + 2, 6), at, APP)).toBeNull();
    const wrong = hotp(RFC_SECRET, step, 6) === '000000' ? '000001' : '000000';
    expect(verifyTotp(RFC_SECRET, wrong, at, APP)).toBeNull();
  });

  it('refuses a code of another length instead of throwing', () => {
    expect(verifyTotp(RFC_SECRET, '12345', at, APP)).toBeNull();
  });
});

describe('newTotpSecret and otpauthUri', () => {
  it('makes a 160-bit Base32 secret, a new one every time', () => {
    const secret = newTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(secret)).toHaveLength(20);
    expect(newTotpSecret()).not.toBe(secret);
  });

  it('writes the label, the issuer and the settings the apps read', () => {
    const uri = otpauthUri({
      issuer: 'Omnivo Admin',
      accountName: 'farhana@omnivo.app',
      secret: 'JBSWY3DPEHPK3PXP',
      options: APP,
    });
    expect(uri).toBe(
      'otpauth://totp/Omnivo%20Admin:farhana%40omnivo.app?secret=JBSWY3DPEHPK3PXP&issuer=Omnivo%20Admin&algorithm=SHA1&digits=6&period=30',
    );
  });
});
