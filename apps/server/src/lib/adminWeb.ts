/**
 * Serves the built admin website from the API's own address, so its sign-in cookie just works.
 * Does nothing when there is no build there (development runs the admin with Vite instead).
 */
import { existsSync } from "node:fs";
import path from "node:path";
import express, { Router } from "express";
import helmet from "helmet";

/** Paths that belong to the API: a wrong address under them stays a JSON 404. */
const API_PATHS = /^\/(v1|health|pay|r|dev|socket\.io)(\/|$)/;

export function adminWeb(dir: string): Router {
  const r = Router();
  const root = path.resolve(dir);
  const index = path.join(root, "index.html");
  if (!existsSync(index)) return r;

  // The map tiles come from OpenStreetMap, which refuses requests that don't say which site they're for.
  const pageHeaders = [
    helmet.contentSecurityPolicy({ directives: { "img-src": ["'self'", "data:", "blob:", "https:"] } }),
    helmet.referrerPolicy({ policy: "strict-origin-when-cross-origin" }),
  ];
  r.use((req, res, next) => {
    if (API_PATHS.test(req.path) || (req.method !== "GET" && req.method !== "HEAD")) return next("router");
    pageHeaders[0]!(req, res, () => pageHeaders[1]!(req, res, next));
  });
  // Files under /assets have a hash in their name, so a new build never reuses one.
  r.use("/assets", express.static(path.join(root, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }));
  r.use(express.static(root, { index: false }));
  // Every other page address is the admin app, which does its own routing.
  r.use((req, res, next) => {
    if (!req.accepts("html")) return next();
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(index);
  });
  return r;
}
