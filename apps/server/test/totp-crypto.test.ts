import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, hotp, otpauthUrl, totp, verifyTotp } from "../src/lib/totp";
import { decrypt, encrypt, hashPassword, verifyPassword } from "../src/lib/crypto";

// RFC 6238 appendix B, SHA-1 secret "12345678901234567890" (last 6 digits of the 8-digit values)
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("totp", () => {
  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1234567890, "005924"],
    [2000000000, "279037"],
  ])("RFC 6238 vector at t=%i", (t, code) => {
    expect(totp(RFC_SECRET, t * 1000)).toBe(code);
  });

  it("RFC 4226 HOTP vectors", () => {
    const secret = Buffer.from("12345678901234567890");
    expect([0, 1, 2, 9].map((c) => hotp(secret, c))).toEqual(["755224", "287082", "359152", "520489"]);
  });

  it("round-trips base32", () => {
    const buf = Buffer.from("hello petals!");
    expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
  });

  it("accepts one step of drift and blocks reuse", () => {
    const now = 1_800_000_000_000;
    const prev = totp(RFC_SECRET, now - 30_000);
    const step = verifyTotp(RFC_SECRET, prev, { nowMs: now });
    expect(step).not.toBeNull();
    expect(verifyTotp(RFC_SECRET, prev, { nowMs: now, afterStep: step })).toBeNull();
    expect(verifyTotp(RFC_SECRET, totp(RFC_SECRET, now - 90_000), { nowMs: now })).toBeNull();
  });

  it("builds an otpauth URL", () => {
    expect(otpauthUrl("ABC", "a@b.ae")).toBe(
      "otpauth://totp/Petals%20Admin%3Aa%40b.ae?secret=ABC&issuer=Petals+Admin&algorithm=SHA1&digits=6&period=30",
    );
  });
});

describe("crypto", () => {
  it("hashes and verifies passwords", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(await verifyPassword("correct horse battery", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
  });

  it("encrypts with AES-GCM and detects tampering", () => {
    const key = Buffer.alloc(32, 1);
    const enc = encrypt("JBSWY3DPEHPK3PXP", key);
    expect(decrypt(enc, key)).toBe("JBSWY3DPEHPK3PXP");
    const parts = enc.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decrypt(parts.join(":"), key)).toThrow();
  });
});
