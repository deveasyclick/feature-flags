import { trace } from "@opentelemetry/api";
import pino from "pino";

import { env } from "../config/index.js";

/**
 * Structured JSON logger.
 *
 * Production log lines go to stdout and are shipped by Alloy to Loki, so they
 * must stay machine-parseable. Every line carries the active OpenTelemetry
 * trace and span IDs, which is what links a Loki entry back to its Tempo trace.
 */
export const logger = pino({
  level: env.nodeEnv === "test" ? "silent" : env.logLevel,
  base: { service: "iwifunni-api" },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
  serializers: {
    err: pino.stdSerializers.err,
  },
  mixin() {
    const span = trace.getActiveSpan();

    if (!span) return {};

    const { traceId, spanId } = span.spanContext();

    return { trace_id: traceId, span_id: spanId };
  },
});
