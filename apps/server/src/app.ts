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
import { legalRoutes } from "./routes/legal.routes";
import { publicRoutes, webhookRoutes } from "./routes/public.routes";
import { customerRoutes, notificationRoutes } from "./routes/customer.routes";
import { partnerRoutes } from "./routes/partner.routes";
import { adminRoutes } from "./routes/admin.routes";
import { adminWeb } from "./lib/adminWeb";

export function createApp(ctx: AppContext) {
  const app = express();

  app.set("trust proxy", 1); // real client IP behind the load balancer
  app.disable("x-powered-by");
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  // Production: only the listed origins. Development: also any localhost / Wi-Fi address,
  // so the apps' web versions (Expo ports 8081-8099) and phones on the LAN can call the API.
  const localOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/;
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || ctx.config.corsOrigins.includes(origin) || (!ctx.config.isProd && localOrigin.test(origin))),
      credentials: true,
    }),
  );
  // Stripe webhooks need the raw body, so they come before the JSON parser.
  app.use(webhookRoutes(ctx));
  app.use(express.json({ limit: "200kb" }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());
  if (ctx.config.env !== "test") {
    app.use(
      pinoHttp({
        logger: ctx.logger,
        autoLogging: { ignore: (req) => req.url === "/health" || req.url === "/v1/partner/location" },
        serializers: {
          req: (req: { method: string; url: string }) => ({ method: req.method, url: req.url }),
          res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
        },
      }),
    );
  }

  app.get("/health", async (_req, res) => {
    const dbOk = await pingDb(ctx.db);
    res.status(dbOk ? 200 : 503).json({ ok: dbOk, db: ctx.dbKind, sms: ctx.sms.name, payments: ctx.payments.name });
  });

  app.use(authRoutes(ctx));
  app.use(userRoutes(ctx));
  app.use(publicRoutes(ctx));
  app.use(legalRoutes(ctx));
  app.use(customerRoutes(ctx));
  app.use(notificationRoutes(ctx));
  app.use(partnerRoutes(ctx));
  app.use(adminRoutes(ctx));
  app.use(adminWeb(ctx.config.adminDistDir));

  app.use(notFound);
  app.use(errorHandler(ctx.logger));
  return app;
}
