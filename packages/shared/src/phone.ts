/**
 * Phone numbers are stored in E.164 (+13105550123).
 * US numbers: +1, a 3-digit area code and 7 more digits. Mobiles and landlines
 * look the same, so we can't tell them apart.
 */
const US_NUMBER = /^\+1[2-9]\d{2}[2-9]\d{6}$/;
const E164 = /^\+[1-9]\d{7,14}$/;

/** Turns what a person typed into E.164. Assumes the US when no country code is given. */
export function normalizePhone(input: string, defaultCountryCode = "1"): string | null {
  let digits = input.replace(/[\s\-().]/g, "");
  if (digits.startsWith("00")) digits = "+" + digits.slice(2);
  if (!digits.startsWith("+")) {
    // "1 310 555 0123" already carries the country code.
    if (defaultCountryCode === "1" && digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
    digits = `+${defaultCountryCode}${digits}`;
  }
  if (digits.startsWith("+1")) return US_NUMBER.test(digits) ? digits : null;
  return E164.test(digits) ? digits : null;
}

export function isUsNumber(e164: string): boolean {
  return US_NUMBER.test(e164);
}

/** "+13105550123" → "+1 (310) 555-0123". */
export function formatPhone(e164: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : e164;
}

/** "+13105550123" → "+1310•••0123" for logs and masked displays. */
export function maskPhone(e164: string): string {
  return e164.length > 8 ? `${e164.slice(0, 5)}•••${e164.slice(-4)}` : "•••";
}
