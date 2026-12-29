import { randomUUID } from "node:crypto";

import type { MiddlewareHandler } from "hono";

import { logger } from "../shared/logger.js";

const QUIET_PATHS = new Set(["/healthz"]);

/**
 * Emits one structured line per request, carrying the request id echoed in the
 * response header. Health checks that succeed are dropped so the 30-second
 * probes do not dominate log volume.
 */
export function createRequestLogging(): MiddlewareHandler {
  return async (c, next) => {
    const started = performance.now();
    const incoming = c.req.header("x-request-id")?.trim();
    const requestId =
      incoming && incoming.length <= 128 ? incoming : randomUUID();

    c.header("x-request-id", requestId);

    await next();

    const path = c.req.path;
    const status = c.res.status;

    if (QUIET_PATHS.has(path) && status < 400) return;

    const fields = {
      request_id: requestId,
      method: c.req.method,
      path,
      route: c.req.routePath,
      status,
      duration_ms: Math.round(performance.now() - started),
    };

    if (status >= 500) {
      logger.error(fields, "request failed");
    } else if (status >= 400) {
      logger.warn(fields, "request rejected");
    } else {
      logger.info(fields, "request completed");
    }
  };
}
