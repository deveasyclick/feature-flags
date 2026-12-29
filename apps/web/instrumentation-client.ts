// This file configures the browser instrumentation. The added config here will
// be used whenever a user loads a page in their browser. Next runs it before
// hydration.

import {
  getWebInstrumentations,
  initializeFaro,
} from "@grafana/faro-web-sdk";
import { TracingInstrumentation } from "@grafana/faro-web-tracing";
import posthog from "posthog-js";

import env from "shared/env";

// A missing variable turns every capture into a silent no-op, which is the
// failure that is hardest to notice, so development stops instead. Production
// stays a no-op: a deployment that has not configured analytics must still run.
const missingConfiguration = [
  ["NEXT_PUBLIC_POSTHOG_KEY", env.analyticsKey],
  ["NEXT_PUBLIC_POSTHOG_HOST", env.analyticsHost],
].find(([, value]) => value === undefined)?.[0];

if (missingConfiguration && env.environment === "development") {
  throw new Error(
    `${missingConfiguration} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missingConfiguration} is configured`,
  );
}

if (env.analyticsKey && env.analyticsHost) {
  posthog.init(env.analyticsKey, {
    api_host: env.analyticsHost,
    defaults: "2026-01-30",
    capture_exceptions: true,
    debug: env.environment === "development",
  });
}

if (env.faroUrl) {
  initializeFaro({
    url: env.faroUrl,
    apiKey: env.faroApiKey,
    app: { name: "iwifunni-web" },
    instrumentations: [
      ...getWebInstrumentations({ captureConsole: false }),
      new TracingInstrumentation(),
    ],
  });
}
