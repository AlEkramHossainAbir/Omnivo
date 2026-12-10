// Step 29c.6: Bento's mobile number box shows "+880" in front (CLAUDE.md → Bento design →
// Checkout), so a shopper may type the number without its first 0: "1786120356". The shared check
// (shopPhoneSchema in @omnivo/contracts) wants 11 digits from 01, or +880 in front of the 1, so the
// 10 digits get +880 here, before the check. Anything else goes on as typed: "01786120356",
// "+880 1786-120356" and Bangla digits already pass, and a wrong number is still the check's error.
const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

export function withCountryCode(typed: string): string {
  const digits = typed
    .replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit)))
    .replace(/[\s-]/g, '');
  return /^1[3-9]\d{8}$/.test(digits) ? `+880${digits}` : typed;
}
