import { createServer } from "node:http";
import { createApp } from "../app";
import { bootstrap } from "../bootstrap";
import { scheduleDaily } from "../jobs";
import { startWorker } from "../lib/queue";
import { attachRealtime } from "../realtime";
import { seedIfEmpty } from "../scripts/seed-catalog";

const { ctx, handle, bus } = await bootstrap();
await seedIfEmpty(ctx);

const app = createApp(ctx);
const server = createServer(app);
attachRealtime(ctx, server, bus);

let stopWorker: (() => void) | null = null;
if (ctx.config.runWorker) {
  await scheduleDaily(ctx);
  stopWorker = startWorker(ctx);
}

server.listen(ctx.config.port, () => {
  ctx.logger.info(
    `Petals API listening on http://localhost:${ctx.config.port} (db: ${ctx.dbKind}, sms: ${ctx.sms.name}, payments: ${ctx.payments.name}, worker: ${ctx.config.runWorker ? "on" : "off"})`,
  );
});

async function shutdown(signal: string) {
  ctx.logger.info(`${signal} received, shutting down`);
  stopWorker?.();
  server.close();
  await handle.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
