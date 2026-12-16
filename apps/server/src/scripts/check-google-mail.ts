/**
 * Shows the connected Google mail account (if any) and, with --to, sends it a test email.
 *   node --import tsx src/scripts/check-google-mail.ts --to you@example.com
 */
import { parseArgs } from "node:util";
import { bootstrap } from "../bootstrap";
import { googleMailStatus } from "../modules/integrations/google-mail";

const { values } = parseArgs({ options: { to: { type: "string" } } });

const { ctx, handle } = await bootstrap();
try {
  const status = await googleMailStatus(ctx);
  console.log("Google mail connection:", status);
  console.log("ctx.mail.enabled:", ctx.mail.enabled);

  if (values.to) {
    try {
      await ctx.mail.send({ to: values.to, subject: "Petals test email", text: "If you got this, outgoing mail is working." });
      console.log(`Sent a test email to ${values.to}`);
    } catch (err) {
      console.error("Send failed:", err instanceof Error ? err.message : err);
    }
  }
} finally {
  await handle.close();
}
