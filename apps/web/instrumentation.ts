import { SpanStatusCode, trace } from "@opentelemetry/api";
import type { Instrumentation } from "next";

import env from "./shared/env";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!env.otelEndpoint) return;

  const { registerOTel } = await import("@vercel/otel");

  registerOTel({ serviceName: env.otelServiceName });
}

function errorDetails(error: unknown): {
  message: string;
  digest?: string;
} {
  if (error instanceof Error) {
    const digest =
      "digest" in error && typeof error.digest === "string"
        ? error.digest
        : undefined;

    return { message: error.message, digest };
  }

  return { message: String(error) };
}

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  const exception = error instanceof Error ? error : new Error(String(error));
  const span = trace.getActiveSpan();

  span?.recordException(exception);
  span?.setStatus({ code: SpanStatusCode.ERROR, message: exception.message });

  const spanContext = span?.spanContext();

  console.error(
    JSON.stringify({
      level: "error",
      service: "iwifunni-web",
      event: "next.request.error",
      ...errorDetails(error),
      path: request.path,
      method: request.method,
      route: context.routePath,
      router_kind: context.routerKind,
      route_type: context.routeType,
      trace_id: spanContext?.traceId,
      span_id: spanContext?.spanId,
    }),
  );
};
