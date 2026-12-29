import "dotenv/config";

import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { NodeSDK } from "@opentelemetry/sdk-node";

const SHUTDOWN_KEY = Symbol.for("iwifunni.telemetry.shutdown");
const isProduction = process.env.NODE_ENV === "production";
const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
const disabled = process.env.OTEL_SDK_DISABLED === "true";

if (disabled) {
  // Telemetry intentionally off.
} else if (!endpoint) {
  if (isProduction) {
    console.warn(
      "[otel] OTEL_EXPORTER_OTLP_ENDPOINT is not set; traces and metrics are disabled.",
    );
  }
} else {
  process.env.OTEL_SERVICE_NAME ??= "iwifunni-api";

  if (!process.env.OTEL_TRACES_SAMPLER) {
    process.env.OTEL_TRACES_SAMPLER = isProduction
      ? "parentbased_traceidratio"
      : "always_on";
  }

  if (process.env.OTEL_TRACES_SAMPLER === "parentbased_traceidratio") {
    process.env.OTEL_TRACES_SAMPLER_ARG ??= isProduction ? "0.2" : "1.0";
  }

  const sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME,
    traceExporter: new OTLPTraceExporter(),
    metricReaders: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter(),
        exportIntervalMillis: 60_000,
      }),
    ],
    instrumentations: [
      getNodeAutoInstrumentations({
        // Filesystem, DNS and raw socket spans flood traces with internal Node
        // activity. pino is disabled because the logger attaches trace context
        // itself in `src/shared/logger.ts`.
        "@opentelemetry/instrumentation-fs": { enabled: false },
        "@opentelemetry/instrumentation-dns": { enabled: false },
        "@opentelemetry/instrumentation-net": { enabled: false },
        "@opentelemetry/instrumentation-pino": { enabled: false },
      }),
    ],
  });

  try {
    sdk.start();
    globalThis[SHUTDOWN_KEY] = () => sdk.shutdown();
  } catch (error) {
    console.warn("[otel] failed to start the OpenTelemetry SDK", error);
  }
}
