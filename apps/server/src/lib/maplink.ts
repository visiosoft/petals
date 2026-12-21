import { AppError } from "./errors";

/** Hosts a pasted map link may point at. The server only ever fetches these (never an address a customer typed in). */
const ALLOWED = [/^maps\.app\.goo\.gl$/, /^goo\.gl$/, /^g\.co$/, /^(www\.|maps\.)?google\.(com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/, /^maps\.apple\.com$/];

export function isMapHost(host: string) {
  return ALLOWED.some((re) => re.test(host.toLowerCase()));
}

function parse(raw: string): URL | null {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/**
 * Opens a short map link (WhatsApp and SMS share maps.app.goo.gl links) and returns the address of every redirect
 * on the way, which is where the coordinates are. Only allowed map hosts are fetched; a redirect to anything else
 * is returned as text but never followed.
 */
export async function resolveMapLink(raw: string, fetchFn: typeof fetch = fetch, maxHops = 5): Promise<string[]> {
  let url = parse(raw);
  if (!url || !isMapHost(url.hostname)) throw new AppError(400, "unsupported_link", "That isn't a Google or Apple Maps link");
  const seen: string[] = [url.toString()];
  for (let i = 0; i < maxHops; i++) {
    const res = await fetchFn(url.toString(), { method: "GET", redirect: "manual", signal: AbortSignal.timeout(5000), headers: { "user-agent": "Mozilla/5.0 (compatible; PetalsAdmin/1.0)" } });
    const next = res.headers.get("location");
    if (!next || res.status < 300 || res.status >= 400) break;
    const target = new URL(next, url);
    seen.push(target.toString());
    const nextUrl = parse(target.toString());
    if (!nextUrl || !isMapHost(nextUrl.hostname)) break;
    url = nextUrl;
  }
  return seen;
}
