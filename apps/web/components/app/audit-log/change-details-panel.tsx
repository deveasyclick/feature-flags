import type { AuditEventView } from "@/components/app/audit-log/audit-log-types";

export function ChangeDetailsPanel({ event }: { readonly event: AuditEventView | null }) {
  if (event === null) {
    return (
      <section className="bg-card self-start rounded-lg border lg:sticky lg:top-0">
        <header className="border-b px-4 py-3">
          <h2 className="text-[13px] font-medium">Change details</h2>
        </header>
        <p className="text-muted-foreground p-4 text-[12px]">
          Select an event to see what changed.
        </p>
      </section>
    );
  }

  const rows = [
    {
      label: event.targetFieldLabel,
      value: event.target ?? "—",
      mono: true,
    },
    { label: "Environment", value: event.environmentName, mono: false },
    { label: "Changed by", value: event.actorName, mono: false },
    { label: "Time", value: event.absoluteLabel, mono: true },
  ];

  return (
    <section className="bg-card self-start rounded-lg border lg:sticky lg:top-0">
      <header className="border-b px-4 py-3">
        <h2 className="text-[13px] font-medium">Change details</h2>
      </header>

      <div className="p-4">
        <dl className="divide-y text-[12px]">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-4 py-2.5 first:pt-0"
            >
              <dt className="text-muted-foreground shrink-0">{row.label}</dt>
              <dd
                className={
                  row.mono
                    ? "truncate text-right font-mono tabular-nums"
                    : "truncate text-right"
                }
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>

        {event.changes.length > 0 ? (
          <dl className="mt-3 space-y-2">
            {event.changes.map((change) => (
              <div
                key={change.field}
                className="bg-muted rounded-md px-3 py-2"
              >
                <dt className="text-muted-foreground font-mono text-[10px]">
                  {change.field}
                </dt>
                <dd className="mt-0.5 text-[12px] break-words">
                  {change.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-muted-foreground mt-3 rounded-lg border border-dashed p-3 text-[11px]">
            No field changes recorded for this event.
          </p>
        )}

        <p className="mt-3 text-[11px] text-muted-foreground">Audit records cannot be changed. To restore a flag configuration, open the flag’s History tab.</p>
      </div>
    </section>
  );
}
