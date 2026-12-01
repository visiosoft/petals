import { api, getAccessToken } from "../../auth";

/**
 * Downloads a file from the API with the admin's Bearer token
 * (a plain window.open would be unauthenticated).
 */
export async function downloadFromApi(path: string, filename: string): Promise<void> {
  const token = getAccessToken();
  const res = await fetch(`${api.baseUrl}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: "include",
  });
  if (!res.ok) throw Object.assign(new Error(res.statusText), { code: res.status >= 502 ? "server_unreachable" : "unknown" });
  saveBlob(await res.blob(), filename);
}

/** Builds a CSV from rows on the client and downloads it. */
export function downloadCsv(rows: Record<string, unknown>[], filename: string) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]!);
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
  saveBlob(new Blob([text], { type: "text/csv" }), filename);
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
