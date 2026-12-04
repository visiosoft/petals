import { readFileSync, rmSync, writeFileSync } from "node:fs";

const held = new Set<string>();

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0); // signal 0 only checks that the process exists
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

function owner(file: string): number | null {
  try {
    return Number(readFileSync(file, "utf8")) || null;
  } catch {
    return null;
  }
}

/**
 * The embedded database can only be opened by one process; a second one damages
 * it. This claims `<dir>.lock` (holding our process id) and returns the release.
 * A lock left behind by a process that has stopped is taken over.
 */
export function lockDataDir(dir: string): () => void {
  const file = `${dir}.lock`;
  const claim = () => writeFileSync(file, String(process.pid), { flag: "wx" });
  try {
    claim();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    const pid = owner(file);
    // Our own id in a lock we don't hold is a leftover from an earlier process that had it.
    if (held.has(file) || (pid && pid !== process.pid && isRunning(pid))) {
      throw new Error(
        `The local database in ${dir} is already in use by another process (id ${pid}). ` +
          `Only one API or script can use it at a time: stop the other one first. ` +
          `If nothing else is running, delete ${file} and try again.`,
      );
    }
    rmSync(file, { force: true });
    claim();
  }
  held.add(file);

  const release = () => {
    if (!held.delete(file)) return;
    process.off("exit", release);
    if (owner(file) === process.pid) rmSync(file, { force: true });
  };
  process.on("exit", release);
  return release;
}
