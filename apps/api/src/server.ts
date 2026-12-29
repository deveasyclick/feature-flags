import net from "node:net";

import { serve } from "@hono/node-server";
import { trace } from "@opentelemetry/api";

import {
  app,
  runDueFlagSchedules,
  retainEvaluationEvents,
  runFlagRollbackPolicies,
} from "./app.js";
import { env } from "./config/index.js";
import { closeDatabase } from "./db/client.js";
import { logger } from "./shared/logger.js";
import {
  recordError,
  recordSchedulerSuccess,
  shutdownTelemetry,
} from "./shared/telemetry.js";

const tracer = trace.getTracer("iwifunni-api");

const HOST = "0.0.0.0";
const OUTBOUND_CONNECT_ATTEMPT_TIMEOUT_MS = 1500;

// Happy Eyeballs abandons an address after 250 ms, which is shorter than the TCP
// handshake to Google and Brevo here, so every outbound fetch died with ETIMEDOUT.
net.setDefaultAutoSelectFamilyAttemptTimeout(
  OUTBOUND_CONNECT_ATTEMPT_TIMEOUT_MS,
);

const server = serve({ fetch: app.fetch, port: env.port }, (info) => {
  logger.info(
    { host: HOST, port: info.port, environment: env.nodeEnv },
    "api listening",
  );
});

// Close the listener before draining the pool, so in-flight requests finish. A
// second signal exits immediately rather than hanging on a stuck connection.
let shuttingDown = false;
let scheduling = false;
let schedulingRun: Promise<void> = Promise.resolve();
let nextRetentionAt = 0;

async function runScheduledWork(): Promise<void> {
  await tracer.startActiveSpan("scheduler.run", async (span) => {
    try {
      const dueChanges = await runDueFlagSchedules();
      const rollbacks = await runFlagRollbackPolicies();
      span.setAttribute("scheduler.due_changes", dueChanges);
      span.setAttribute("scheduler.rollbacks", rollbacks);

      if (Date.now() >= nextRetentionAt) {
        await retainEvaluationEvents();
        nextRetentionAt = Date.now() + 3_600_000;
        span.setAttribute("scheduler.retention_ran", true);
      }

      recordSchedulerSuccess();
    } catch (error) {
      recordError(error, span);
      logger.error({ err: error }, "scheduler run failed");
    } finally {
      span.end();
    }
  });
}

const scheduleTimer = setInterval(() => {
  if (scheduling || shuttingDown) return;
  scheduling = true;
  schedulingRun = runScheduledWork().finally(() => {
    scheduling = false;
  });
}, 15_000);
scheduleTimer.unref();

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) {
    logger.warn({ signal }, "shutdown signal repeated, exiting immediately");
    process.exit(1);
  }

  shuttingDown = true;
  clearInterval(scheduleTimer);
  logger.info({ signal }, "shutdown signal received");

  const drainTimeout = setTimeout(() => {
    if (
      "closeAllConnections" in server &&
      typeof server.closeAllConnections === "function"
    )
      server.closeAllConnections();
  }, 10_000);
  drainTimeout.unref();
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  clearTimeout(drainTimeout);

  await schedulingRun;
  await closeDatabase();
  await shutdownTelemetry();
  process.exit(0);
}

process.on("SIGTERM", (signal) => void shutdown(signal));
process.on("SIGINT", (signal) => void shutdown(signal));
