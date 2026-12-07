import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { adminWeb } from "../src/lib/adminWeb";

describe("admin website", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "petals-admin-"));
  mkdirSync(path.join(dir, "assets"));
  writeFileSync(path.join(dir, "index.html"), "<title>Petals Admin</title>");
  writeFileSync(path.join(dir, "assets", "app-abc123.js"), "console.log(1)");
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const app = express().use(adminWeb(dir));

  it("answers page addresses with the app and lets maps load", async () => {
    for (const url of ["/", "/login", "/bookings/123", "/reports"]) {
      const res = await request(app).get(url).set("Accept", "text/html").expect(200);
      expect(res.text).toContain("Petals Admin");
      expect(res.headers["content-security-policy"]).toContain("img-src 'self' data: blob: https:");
      expect(res.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    }
    const asset = await request(app).get("/assets/app-abc123.js").expect(200);
    expect(asset.headers["cache-control"]).toContain("immutable");
  });

  it("leaves API addresses, writes and missing files alone", async () => {
    for (const url of ["/v1/nope", "/health", "/r/CODE", "/pay/done", "/dev/pay/1", "/assets/old.js"]) {
      await request(app).get(url).set("Accept", "text/html").expect(404);
    }
    await request(app).post("/login").expect(404);
  });

  it("does nothing without a build", async () => {
    await request(express().use(adminWeb(path.join(dir, "missing")))).get("/").expect(404);
  });
});
