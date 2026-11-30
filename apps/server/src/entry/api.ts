import { createApp } from "../app";
import { bootstrap } from "../bootstrap";

const { ctx, handle } = await bootstrap();
const app = createApp(ctx);

const server = app.listen(ctx.config.port, () => {
  ctx.logger.info(`Petals API listening on http://localhost:${ctx.config.port} (db: ${ctx.dbKind}, sms: ${ctx.sms.name})`);
});

async function shutdown(signal: string) {
  ctx.logger.info(`${signal} received, shutting down`);
  server.close();
  await handle.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
