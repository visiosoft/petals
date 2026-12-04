import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lockDataDir } from "../src/db/lock";

let root: string;
let dir: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "petals-lock-"));
  dir = path.join(root, "pglite");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("embedded database lock", () => {
  it("refuses a second opener until the first releases", () => {
    const release = lockDataDir(dir);
    expect(() => lockDataDir(dir)).toThrow(/already in use/);
    release();
    expect(existsSync(`${dir}.lock`)).toBe(false);
    lockDataDir(dir)();
  });

  it("refuses while another running process holds it", () => {
    writeFileSync(`${dir}.lock`, String(process.ppid));
    expect(() => lockDataDir(dir)).toThrow(/already in use/);
    expect(readFileSync(`${dir}.lock`, "utf8")).toBe(String(process.ppid));
  });

  it("takes over a lock left by a process that has stopped", () => {
    const stopped = spawnSync(process.execPath, ["-e", ""]).pid;
    writeFileSync(`${dir}.lock`, String(stopped));
    const release = lockDataDir(dir);
    expect(readFileSync(`${dir}.lock`, "utf8")).toBe(String(process.pid));
    release();
  });
});
