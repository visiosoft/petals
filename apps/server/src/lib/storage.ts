import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { hmacSha256, randomToken, safeEqualHex } from "./crypto";

/**
 * Photos and documents. Local disk in development; swap for S3 in production by
 * implementing the same interface. Files are private: apps get short-lived
 * signed URLs from `url()`.
 */
export interface Storage {
  put(buffer: Buffer, contentType: string, prefix: string): Promise<string>;
  get(key: string): Promise<{ buffer: Buffer; contentType: string } | null>;
  /** Removing a file that isn't there is fine. */
  delete(key: string): Promise<void>;
  /** Signed URL valid for `ttlSeconds`. */
  url(key: string, ttlSeconds?: number): string;
  verify(key: string, exp: string, sig: string, nowMs: number): boolean;
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "application/pdf": "pdf" };

export class LocalStorage implements Storage {
  constructor(
    private readonly dir: string,
    private readonly publicUrl: string,
    private readonly secret: string,
  ) {}

  async put(buffer: Buffer, contentType: string, prefix: string): Promise<string> {
    const key = `${prefix}/${randomToken(18)}.${EXT[contentType] ?? "bin"}`;
    const file = path.join(this.dir, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, buffer);
    await writeFile(`${file}.type`, contentType);
    return key;
  }

  async get(key: string) {
    if (key.includes("..")) return null;
    const file = path.join(this.dir, key);
    try {
      const [buffer, contentType] = await Promise.all([readFile(file), readFile(`${file}.type`, "utf8")]);
      return { buffer, contentType };
    } catch {
      return null;
    }
  }

  async delete(key: string) {
    if (key.includes("..")) return;
    const file = path.join(this.dir, key);
    await Promise.all([rm(file, { force: true }), rm(`${file}.type`, { force: true })]);
  }

  url(key: string, ttlSeconds = 3600): string {
    const exp = String(Math.floor(Date.now() / 1000) + ttlSeconds);
    const sig = hmacSha256(this.secret, `${key}:${exp}`);
    return `${this.publicUrl}/v1/files/${key}?exp=${exp}&sig=${sig}`;
  }

  verify(key: string, exp: string, sig: string, nowMs: number): boolean {
    if (!/^\d+$/.test(exp) || Number(exp) * 1000 < nowMs || !/^[0-9a-f]{64}$/.test(sig)) return false;
    return safeEqualHex(sig, hmacSha256(this.secret, `${key}:${exp}`));
  }
}
