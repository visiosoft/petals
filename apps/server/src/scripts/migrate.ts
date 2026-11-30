import { bootstrap } from "../bootstrap";

// bootstrap() runs pending migrations; this script just does that and exits.
const { ctx, handle } = await bootstrap();
ctx.logger.info(`Migrations applied (${ctx.dbKind}).`);
await handle.close();
