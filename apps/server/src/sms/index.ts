import type { Logger } from "pino";
import { maskPhone } from "@petals/shared";
import type { Config } from "../config";

/**
 * Every SMS goes through this interface, so Quo can be swapped for another
 * provider (Twilio, Unifonic…) without touching the rest of the code.
 */
export interface SmsProvider {
  readonly name: string;
  send(to: string, body: string): Promise<SmsResult>;
}

export interface SmsResult {
  providerMessageId?: string;
  status?: string;
}

export class SmsSendError extends Error {
  constructor(
    message: string,
    public readonly httpStatus?: number,
    public readonly providerCode?: string,
  ) {
    super(message);
    this.name = "SmsSendError";
  }
}

/** Development: prints the message to the server log instead of sending it. */
export class ConsoleSmsProvider implements SmsProvider {
  readonly name = "console";
  readonly sent: { to: string; body: string }[] = [];
  constructor(private readonly logger?: Logger) {}
  async send(to: string, body: string): Promise<SmsResult> {
    this.sent.push({ to, body });
    this.logger?.info({ to: maskPhone(to) }, `[sms:console] ${body}`);
    return { providerMessageId: `console-${this.sent.length}`, status: "logged" };
  }
}

/**
 * Quo (formerly OpenPhone) REST API.
 * - QUO_FROM = "PN…" (phone number id) → versioned API: POST /messages, header Quo-Api-Version: 2026-03-30
 * - QUO_FROM = "+1…" (E.164 number)     → POST /v1/messages (accepts a number or an id)
 * Auth: the API key goes in the Authorization header as-is (no "Bearer").
 * Docs: https://www.quo.com/docs/2026-03-30/messages/send-a-message
 */
export class QuoSmsProvider implements SmsProvider {
  readonly name = "quo";
  static readonly API_VERSION = "2026-03-30";

  constructor(
    private readonly opts: { apiKey: string; from: string; baseUrl: string; fetchImpl?: typeof fetch; timeoutMs?: number },
  ) {}

  async send(to: string, body: string): Promise<SmsResult> {
    const useVersioned = this.opts.from.startsWith("PN");
    const url = `${this.opts.baseUrl.replace(/\/$/, "")}${useVersioned ? "/messages" : "/v1/messages"}`;
    const headers: Record<string, string> = {
      Authorization: this.opts.apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (useVersioned) headers["Quo-Api-Version"] = QuoSmsProvider.API_VERSION;

    const doFetch = this.opts.fetchImpl ?? fetch;
    let res: Response;
    try {
      res = await doFetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ content: body, from: this.opts.from, to: [to] }),
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 10_000),
      });
    } catch (err) {
      throw new SmsSendError(`Quo request failed: ${(err as Error).message}`);
    }

    const json = (await res.json().catch(() => null)) as
      | { data?: { id?: string; status?: string }; message?: string; title?: string; code?: string }
      | null;

    if (!res.ok) {
      const detail = json?.message ?? json?.title ?? res.statusText;
      throw new SmsSendError(`Quo ${res.status}: ${detail}`, res.status, json?.code);
    }
    return { providerMessageId: json?.data?.id, status: json?.data?.status };
  }
}

export function createSmsProvider(config: Config, logger: Logger): SmsProvider {
  if (config.sms.provider === "quo") {
    return new QuoSmsProvider({ apiKey: config.sms.quoApiKey!, from: config.sms.quoFrom!, baseUrl: config.sms.quoBaseUrl });
  }
  return new ConsoleSmsProvider(logger);
}

export function otpMessage(code: string, locale: "en" | "es"): string {
  return locale === "es"
    ? `Tu código de Petals es ${code}. Caduca en 5 minutos. No lo compartas con nadie.`
    : `Your Petals code is ${code}. It expires in 5 minutes. Don't share it with anyone.`;
}
