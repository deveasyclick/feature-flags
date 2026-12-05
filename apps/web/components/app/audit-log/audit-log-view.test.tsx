import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { AuditLogView } from "./audit-log-view";
import type { AuditEventView } from "./audit-log-types";

afterEach(cleanup);

it("finds recorded names and keys rather than searching only resource UUIDs", () => {
  const event: AuditEventView = { id: "event", dayLabel: "Today", actor: "actor", actorName: "Ada", action: "api_key.updated", verb: "renamed API key", target: "opaque-resource-id", context: "checkout", environmentId: null, environmentName: "Workspace", targetFieldLabel: "API key", changes: [{ field: "to", value: "Release pipeline" }], timeLabel: "12:00", absoluteLabel: "2026-10-25", ageHours: 0 };
  render(<AuditLogView events={[event]} environments={[]} actors={[]} totalEvents={1} hasMore={false} nextCursor={null} />);
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "Release pipeline" } });
  expect(screen.getByText("1 of 1 events")).toBeTruthy();
  fireEvent.change(search, { target: { value: "does not exist" } });
  expect(screen.getByText("0 of 1 events")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Export visible CSV" }) as HTMLButtonElement).disabled).toBe(true);
});
