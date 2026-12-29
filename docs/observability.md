# Observability

The observability stack is all-Grafana on Grafana Cloud's free tier:

```text
api/web containers ── stdout JSON logs ──► Alloy (VPS) ──► Loki ──► Grafana
api OTel SDK ── OTLP/HTTPS ───────────────────────────────► Tempo + Prometheus
web @vercel/otel ── OTLP/HTTPS ───────────────────────────► Tempo
browser Faro SDK ── HTTPS ────────────────────────────────► Frontend Observability
```

Nothing is exported unless the matching env vars are set; local development
runs with telemetry disabled.

## Logs

- `apps/api/src/shared/logger.ts` is a pino logger writing one JSON object per
  line to stdout. Production runs at `LOG_LEVEL` (default `info`); tests run
  silent.
- Each line includes `service`, `level`, `time`, `msg`, and — when a span is
  active — `trace_id` and `span_id` from the OpenTelemetry context. These are
  what the Loki derived field uses to link a log line to its Tempo trace.
- `apps/api/src/middleware/request-logging.ts` replaces Hono's plain-text
  logger: one line per request with `request_id`, `method`, `path`, `route`,
  `status` and `duration_ms`. Successful `/healthz` probes are skipped. The
  request id is echoed in the `x-request-id` response header and accepts an
  incoming `x-request-id`.
- Unhandled API errors are logged with `err` (pino serializes type, message and
  stack) and recorded as an exception event on the active span.
- `apps/web/instrumentation.ts` logs server errors as JSON with `trace_id` and
  request context in `onRequestError`.
- Grafana Alloy on the VPS tails Dokku container logs plus the `dokku` systemd
  unit (`ops/alloy/config.alloy`) and pushes to Loki.

## Traces and errors

- `apps/api/instrument.mjs` starts the OpenTelemetry Node SDK before the app
  loads (`node --import ./instrument.mjs dist/server.js`; the Dockerfile copies
  the file and passes the flag). Auto-instrumentation covers HTTP and `pg`;
  filesystem, DNS, net and pino instrumentations are off.
- Traces go to Grafana Cloud's OTLP gateway (Tempo) and metrics to Prometheus.
  Production defaults to `parentbased_traceidratio` at `0.2`; override with
  `OTEL_TRACES_SAMPLER` / `OTEL_TRACES_SAMPLER_ARG`.
- Hono `onError` → `errorResponse` calls `recordError`, which records the
  exception and sets `SpanStatusCode.ERROR` on the active span. The HTTP
  instrumentation adds the request span around it. That replaces Sentry's
  exception capture; stack traces are readable because the API is built with
  source maps and runs with `--enable-source-maps`.
- The 15-second scheduler loop in `src/server.ts` runs inside a
  `scheduler.run` span. Failures record the exception on that span and change
  its status; the `iwifunni.scheduler.last_success_timestamp` gauge is updated
  on success for dead-man's-switch alerting.
- The web app registers `@vercel/otel` in `instrumentation.ts` when
  `OTEL_EXPORTER_OTLP_ENDPOINT` is set, exporting server spans with service name
  `iwifunni-web` (overridable via `OTEL_SERVICE_NAME`).
- Browser errors: `instrumentation-client.ts` initialises Grafana Faro (global
  errors, unhandled rejections, page navigations, fetch/XHR traces) when
  `NEXT_PUBLIC_FARO_URL` is configured. `app/global-error.tsx` also pushes React
  render failures to Faro and to PostHog. PostHog remains enabled independently.

### Error reporting and alerting

There is no Sentry-style issue grouping. Errors surface as:

- exception events and `ERROR` spans in Tempo traces, and in Grafana Cloud
  Application Observability's service overview,
- error log lines in Loki (query `{app="iwifunni-api"} | json | level="error"`),
  linked to traces via `trace_id`,
- Grafana Alerting rules evaluated against Loki logs, span metrics, the
  scheduler gauge, and Synthetic Monitoring checks on `/healthz` and `/readyz`.

Suggested rules and the Alloy setup live in [ops/README.md](../ops/README.md).

## Configuration

API variables (all optional; see `apps/api/.env.example`):

| Variable | Default | What it does |
| --- | --- | --- |
| `LOG_LEVEL` | `info` | pino level: `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`. |
| `OTEL_SERVICE_NAME` | `iwifunni-api` | `service.name` resource attribute. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | — | Grafana Cloud OTLP gateway base URL; telemetry is disabled when unset. |
| `OTEL_EXPORTER_OTLP_HEADERS` | — | `Authorization=Basic <base64(instance-id:token)>`. |
| `OTEL_RESOURCE_ATTRIBUTES` | — | e.g. `deployment.environment=production,service.version=<sha>`. |
| `OTEL_TRACES_SAMPLER` | `parentbased_traceidratio` in production | Standard OTel sampler name. |
| `OTEL_TRACES_SAMPLER_ARG` | `0.2` in production | Sampling ratio for the ratio samplers. |

Web variables (see `apps/web/.env.example`): `NEXT_PUBLIC_FARO_URL`,
`NEXT_PUBLIC_FARO_API_KEY`, `OTEL_SERVICE_NAME`, `OTEL_EXPORTER_OTLP_ENDPOINT`,
`OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_TRACES_SAMPLER`, `OTEL_TRACES_SAMPLER_ARG`.
Standard `OTEL_*` variables are read by the OpenTelemetry SDK libraries
themselves, not by application code.

## Retention and quota notes

- Free-tier Loki/Tempo retention is limited (about 14 days); page size and
  ingestion quotas are finite. `ops/alloy/config.alloy` drops `/healthz` lines,
  and request logs are capped at one line per request.
- Do not put high-cardinality values (flag keys, user ids, raw URLs with ids) in
  metric labels. Spans and logs carry that detail instead.
- Alloy is the only new process on the VPS. If it is down, the app keeps
  serving; logs simply stop reaching Loki.
