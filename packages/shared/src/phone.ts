/**
 * Phone numbers are stored in E.164 (+9715XXXXXXXX).
 * UAE mobile numbers: +971 5X XXX XXXX (prefixes 50, 52, 54, 55, 56, 58).
 */
const UAE_MOBILE = /^\+9715[024568]\d{7}$/;
const E164 = /^\+[1-9]\d{7,14}$/;

/** Turns what a person typed into E.164. Assumes UAE when no country code is given. */
export function normalizePhone(input: string, defaultCountryCode = "971"): string | null {
  let digits = input.replace(/[\s\-().]/g, "");
  if (digits.startsWith("00")) digits = "+" + digits.slice(2);
  if (!digits.startsWith("+")) {
    digits = digits.replace(/^0/, ""); // local 050… → 50…
    digits = `+${defaultCountryCode}${digits}`;
  }
  return E164.test(digits) ? digits : null;
}

export function isUaeMobile(e164: string): boolean {
  return UAE_MOBILE.test(e164);
}

/** "+971501234567" → "+971 50 123 4567". */
export function formatPhone(e164: string): string {
  const m = /^\+971(\d{2})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+971 ${m[1]} ${m[2]} ${m[3]}` : e164;
}

/** "+971501234567" → "+971 50 ••• 4567" for logs and masked displays. */
export function maskPhone(e164: string): string {
  return e164.length > 8 ? `${e164.slice(0, 6)}•••${e164.slice(-4)}` : "•••";
}
