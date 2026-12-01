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
