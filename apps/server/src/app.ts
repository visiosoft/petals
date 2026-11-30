import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { pinoHttp } from "pino-http";
import type { AppContext } from "./context";
import { pingDb } from "./db/client";
import { errorHandler, notFound } from "./lib/errors";
import { authRoutes } from "./modules/auth/routes";
import { userRoutes } from "./modules/users/routes";

export function createApp(ctx: AppContext) {
  const app = express();

  app.set("trust proxy", 1); // real client IP behind the load balancer
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || ctx.config.corsOrigins.includes(origin)),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  if (ctx.config.env !== "test") {
    app.use(
      pinoHttp({
        logger: ctx.logger,
        autoLogging: { ignore: (req) => req.url === "/health" },
        redact: ["req.headers.authorization", "req.headers.cookie", 'res.headers["set-cookie"]'],
      }),
    );
  }

  app.get("/health", async (_req, res) => {
    const dbOk = await pingDb(ctx.db);
    res.status(dbOk ? 200 : 503).json({ ok: dbOk, db: ctx.dbKind, sms: ctx.sms.name });
  });

  app.use(authRoutes(ctx));
  app.use(userRoutes(ctx));

  app.use(notFound);
  app.use(errorHandler(ctx.logger));
  return app;
}
