# Operations

Host-side configuration that runs alongside the Dokku deployment. Nothing here
is built by the apps; it is reference config to copy onto the server.

## Observability (Grafana Cloud)

- **Logs**: Docker stdout/stderr for Dokku app containers and the `dokku`
  systemd unit are shipped by **Grafana Alloy** on the VPS to Grafana Cloud
  **Loki**.
- **Traces/metrics**: the API sends OpenTelemetry OTLP (spans, errors, scheduler
  metrics) directly to the Grafana Cloud OTLP gateway → **Tempo** + Prometheus.
- **Web traces**: Next.js server spans use `@vercel/otel` to the same OTLP
  gateway; browser errors/traces use Grafana **Faro** when configured.
- **Logs → traces**: every API log line carries `trace_id` and `span_id`; a
  Loki derived field on `trace_id` links to the Tempo trace.

### Alloy on the VPS

1. Install Alloy from Grafana's package repository.
2. Copy `ops/alloy/config.alloy` to `/etc/alloy/config.alloy`, replacing the
   `logs-prod-XXX` URL with the stack's Loki push URL.
3. Copy `ops/alloy/secrets.env.example` to `/etc/alloy/secrets.env`, fill it in
   and `chmod 600`.
4. Load the env file with a systemd drop-in:

   ```ini
   # /etc/systemd/system/alloy.service.d/env.conf
   [Service]
   EnvironmentFile=/etc/alloy/secrets.env
   ```

5. Give the Alloy service user access to the Docker socket (`docker` group) and
   journald (`systemd-journal` group).
6. `sudo systemctl daemon-reload && sudo systemctl enable --now alloy` and check
   `journalctl -u alloy -f`.

### Dokku config

Set on the `api` app (values from the Grafana Cloud stack's OTLP page; tokens
need `traces:write` and `metrics:write`):

```bash
dokku config:set iwifunni-api \
  OTEL_EXPORTER_OTLP_ENDPOINT='https://otlp-gateway-prod-<region>.grafana.net/otlp' \
  OTEL_EXPORTER_OTLP_HEADERS='Authorization=Basic <base64(instance:token)>' \
  OTEL_SERVICE_NAME='iwifunni-api' \
  OTEL_RESOURCE_ATTRIBUTES='deployment.environment=production,service.version=<git-sha>' \
  OTEL_TRACES_SAMPLER='parentbased_traceidratio' \
  OTEL_TRACES_SAMPLER_ARG='0.2'
```

Set the same on the web app with `OTEL_SERVICE_NAME=iwifunni-web`, plus Faro's
`NEXT_PUBLIC_FARO_URL` / `NEXT_PUBLIC_FARO_API_KEY` if Frontend Observability is
enabled. Leave `OTEL_EXPORTER_OTLP_ENDPOINT` unset to disable telemetry.

### Grafana Cloud wiring

- **Loki data source** → derived field `TraceID`: regex `"trace_id":"([a-f0-9]+)"`,
  link to the Tempo data source.
- **Tempo data source** → trace-to-logs correlation on `trace_id`.
- **Application Observability**: enable to get service overview, error rate and
  span metrics from Tempo.
- **Alerts**: create a contact point, then rules such as:
  - error logs: `sum(count_over_time({app="iwifunni-api"} | json | level=~"error|fatal" [5m])) > 0`
  - error rate: span-metrics error ratio from Application Observability
  - scheduler stale: `time() - max(iwifunni_scheduler_last_success_timestamp_seconds) > 120`
    (metric names may be translated with `_seconds` suffix — confirm in Explore)
  - uptime: Synthetic Monitoring HTTP checks on `/healthz` and `/readyz`

### Local development

Nothing is exported unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set. To debug
telemetry locally, point it at an OTLP collector or a Grafana Cloud stack and
call the API; logs are plain JSON on stdout.

### Docker log rotation

Alloy ships logs off-box, but Docker still keeps a copy locally. Ensure
`/etc/docker/daemon.json` sets `log-opts.max-size` and `max-file` so a chatty
container cannot fill the VPS disk.
