import type { Logger } from "pino";

/** Push notifications to the mobile apps via Expo's push service. */
export interface PushSender {
  readonly name: string;
  send(messages: { to: string; title: string; body: string; data?: unknown }[]): Promise<void>;
}

export class ConsolePushSender implements PushSender {
  readonly name = "console";
  readonly sent: { to: string; title: string; body: string }[] = [];
  constructor(private readonly logger?: Logger) {}
  async send(messages: { to: string; title: string; body: string }[]) {
    for (const m of messages) {
      this.sent.push(m);
      this.logger?.debug({ to: m.to.slice(0, 24) }, `[push:console] ${m.title} — ${m.body}`);
    }
  }
}

export class ExpoPushSender implements PushSender {
  readonly name = "expo";
  constructor(
    private readonly logger: Logger,
    private readonly accessToken?: string,
  ) {}
  async send(messages: { to: string; title: string; body: string; data?: unknown }[]) {
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100).map((m) => ({ ...m, sound: "default" }));
      const res = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(this.accessToken && { Authorization: `Bearer ${this.accessToken}` }),
        },
        body: JSON.stringify(batch),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) this.logger.warn({ status: res.status }, "expo push batch failed");
    }
  }
}

/**
 * Firebase Cloud Messaging (HTTP v1) for Android devices. Needs a Firebase service account key
 * (Project settings > Service accounts > Generate new private key), given as JSON or base64 JSON.
 */
export interface FcmServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export function parseServiceAccount(raw: string): FcmServiceAccount {
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const json = JSON.parse(text) as Partial<FcmServiceAccount>;
  if (!json.project_id || !json.client_email || !json.private_key) throw new Error("FCM_SERVICE_ACCOUNT must be the Firebase service account JSON");
  return json as FcmServiceAccount;
}

export class FcmPushSender implements PushSender {
  readonly name = "fcm";
  private cached?: { token: string; expiresAt: number };
  constructor(
    private readonly logger: Logger,
    private readonly account: FcmServiceAccount,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async accessToken(): Promise<string> {
    const now = Date.now();
    if (this.cached && this.cached.expiresAt > now + 60_000) return this.cached.token;
    const { SignJWT, importPKCS8 } = await import("jose");
    const key = await importPKCS8(this.account.private_key, "RS256");
    const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(this.account.client_email)
      .setSubject(this.account.client_email)
      .setAudience("https://oauth2.googleapis.com/token")
      .setIssuedAt()
      .setExpirationTime("55m")
      .sign(key);
    const res = await this.fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
    if (!res.ok || !json?.access_token) throw new Error(`Google sign-in for push failed (${res.status})`);
    this.cached = { token: json.access_token, expiresAt: now + (json.expires_in ?? 3600) * 1000 };
    return json.access_token;
  }

  async send(messages: { to: string; title: string; body: string; data?: unknown }[]) {
    let bearer: string;
    try {
      bearer = await this.accessToken();
    } catch (err) {
      this.logger.error({ err }, "fcm: could not get an access token");
      return;
    }
    const url = `https://fcm.googleapis.com/v1/projects/${this.account.project_id}/messages:send`;
    await Promise.all(
      messages.map(async (m) => {
        // FCM data values must all be strings.
        const data = Object.fromEntries(Object.entries((m.data ?? {}) as Record<string, unknown>).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
        try {
          const res = await this.fetchImpl(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
            body: JSON.stringify({
              message: { token: m.to, notification: { title: m.title, body: m.body }, data, android: { priority: "HIGH", notification: { channel_id: "default", sound: "default" } } },
            }),
            signal: AbortSignal.timeout(10_000),
          });
          if (!res.ok) this.logger.warn({ status: res.status, to: m.to.slice(0, 12) }, "fcm push failed");
        } catch (err) {
          this.logger.warn({ err }, "fcm push request failed");
        }
      }),
    );
  }
}

/** Expo tokens go through Expo (iPhone); every other token is a device token for Firebase (Android). */
export class RoutingPushSender implements PushSender {
  readonly name = "fcm+expo";
  constructor(
    private readonly expo: PushSender,
    private readonly fcm: PushSender,
  ) {}
  async send(messages: { to: string; title: string; body: string; data?: unknown }[]) {
    const isExpo = (m: { to: string }) => m.to.startsWith("ExponentPushToken[") || m.to.startsWith("ExpoPushToken[");
    await Promise.all([this.expo.send(messages.filter(isExpo)), this.fcm.send(messages.filter((m) => !isExpo(m)))]);
  }
}
