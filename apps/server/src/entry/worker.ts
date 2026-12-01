/**
 * Background worker as its own process (production). Set RUN_WORKER=false on
 * the API servers and run one or more of these. In development the API runs
 * the worker itself, so you don't need this.
 */
import { bootstrap } from "../bootstrap";
import { scheduleDaily } from "../jobs";
import { startWorker } from "../lib/queue";

const { ctx, handle } = await bootstrap();
await scheduleDaily(ctx);
const stop = startWorker(ctx);
ctx.logger.info("Petals worker running");

async function shutdown() {
  stop();
  await handle.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
