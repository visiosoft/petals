import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import type { Logger } from "pino";

/**
 * An error the client should see. `code` is stable and maps to the i18n
 * `error.<code>` keys in @petals/i18n, so apps can show a translated message.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message?: string,
    public readonly extra: { retryAfterSeconds?: number; details?: unknown } = {},
  ) {
    super(message ?? code);
    this.name = "AppError";
  }
}

export const notFound: RequestHandler = (_req, _res, next) => next(new AppError(404, "not_found", "Route not found"));

const CODE_LIKE = /^[a-z][a-z0-9_]*$/;

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      const code = first && CODE_LIKE.test(first.message) ? first.message : "validation_error";
      res.status(400).json({
        error: { code, message: "Invalid request", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      });
      return;
    }
    if (err instanceof AppError) {
      if (err.extra.retryAfterSeconds) res.setHeader("Retry-After", String(err.extra.retryAfterSeconds));
      res.status(err.status).json({ error: { code: err.code, message: err.message, ...err.extra } });
      return;
    }
    // Malformed JSON from express.json()
    if ((err as { type?: string }).type === "entity.parse.failed") {
      res.status(400).json({ error: { code: "invalid_json", message: "Request body is not valid JSON" } });
      return;
    }
    logger.error({ err, path: req.path }, "unhandled error");
    res.status(500).json({ error: { code: "unknown", message: "Something went wrong" } });
  };
}
