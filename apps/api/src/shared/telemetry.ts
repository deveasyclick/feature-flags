import {
  type Span,
  SpanStatusCode,
  metrics,
  trace,
} from "@opentelemetry/api";

const SHUTDOWN_KEY = Symbol.for("iwifunni.telemetry.shutdown");

type Shutdown = () => Promise<void>;

/**
 * Flushes and stops the SDK started by `instrument.mjs`. Safe to call when
 * telemetry is disabled: the bootstrap simply never registered a shutdown.
 */
export async function shutdownTelemetry(): Promise<void> {
  const shutdown = (globalThis as Record<symbol, unknown>)[SHUTDOWN_KEY];

  if (typeof shutdown !== "function") return;

  try {
    await (shutdown as Shutdown)();
  } catch (error) {
    console.error("[otel] failed to shut down cleanly", error);
  }
}

/**
 * Marks the active (or given) span as failed. The exception event carries the
 * type, message and stack trace into Tempo, which is what replaces Sentry's
 * exception capture.
 */
export function recordError(error: unknown, span: Span | undefined): void {
  const exception =
    error instanceof Error ? error : new Error(String(error));

  span?.recordException(exception);
  span?.setStatus({
    code: SpanStatusCode.ERROR,
    message: exception.message,
  });
}

export function currentSpan(): Span | undefined {
  return trace.getActiveSpan();
}

let schedulerLastSuccessSeconds: number | undefined;

const meter = metrics.getMeter("iwifunni-api");

meter
  .createObservableGauge("iwifunni.scheduler.last_success_timestamp", {
    description:
      "Unix timestamp of the last successful scheduler tick; alerts fire when it goes stale.",
    unit: "s",
  })
  .addCallback((result) => {
    if (schedulerLastSuccessSeconds !== undefined) {
      result.observe(schedulerLastSuccessSeconds);
    }
  });

export function recordSchedulerSuccess(at: Date = new Date()): void {
  schedulerLastSuccessSeconds = at.getTime() / 1000;
}
