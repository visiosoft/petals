/** US bank details for partner payouts (ACH). */
export function normalizeDigits(raw: string): string {
  return raw.replace(/[\s-]/g, "");
}

/** ABA routing number: 9 digits with the 3-7-1 checksum. */
export function isValidRoutingNumber(raw: string): boolean {
  const d = normalizeDigits(raw);
  if (!/^\d{9}$/.test(d) || d === "000000000") return false;
  const sum = [...d].reduce((s, ch, i) => s + Number(ch) * [3, 7, 1][i % 3]!, 0);
  return sum % 10 === 0;
}

export function isValidAccountNumber(raw: string): boolean {
  return /^\d{4,17}$/.test(normalizeDigits(raw));
}
