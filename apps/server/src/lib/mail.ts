import nodemailer from "nodemailer";
import type { Config } from "../config";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  /** False when no mail server is set up, so screens can say nothing was sent. */
  readonly enabled: boolean;
  send(mail: Mail): Promise<void>;
}

/** Any SMTP server (Google Workspace, Microsoft 365, Zoho…). */
export function createMailer(config: Config): Mailer {
  const { host, port, user, password, from } = config.mail;
  if (!host) return { enabled: false, send: async () => {} };
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465 && !!user, // never send the mailbox password unencrypted
    auth: user ? { user, pass: password } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return {
    enabled: true,
    send: async (mail) => {
      await transport.sendMail({ from, ...mail });
    },
  };
}
