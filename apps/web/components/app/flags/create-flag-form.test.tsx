import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { flags } from "@/lib/api";
import { CreateFlagForm } from "./create-flag-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/shared/analytics", () => ({ capture: vi.fn() }));
vi.mock("@/lib/api", () => ({ flags: { create: vi.fn() }, ApiError: class extends Error {} }));
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("creates boolean flags with distinct on and off values", async () => {
  vi.mocked(flags.create).mockRejectedValue(new Error("Captured creation"));
  render(<CreateFlagForm projectKey="checkout" environmentKey="development" environmentName="Development" />);
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Checkout" } });
  fireEvent.click(screen.getByRole("button", { name: "Create Flag" }));
  await waitFor(() => expect(flags.create).toHaveBeenCalledWith("checkout", expect.objectContaining({ variations: expect.arrayContaining([expect.objectContaining({ key: "on", value: true }), expect.objectContaining({ key: "off", value: false })]) }), expect.anything()));
});
