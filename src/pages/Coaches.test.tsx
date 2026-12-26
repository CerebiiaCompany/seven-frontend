import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import Coaches from "./Coaches";

const auth = vi.hoisted(() => ({ role: "admin" }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn().mockResolvedValue({ data: [] }) } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: auth }) }));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));

it.each([["admin", 4], ["coach", 3], ["psychologist", 1]])("el rol %s ve sus %i metodologías y no puede crear otras", async (role, count) => {
  auth.role = role;
  render(<MemoryRouter><Coaches /></MemoryRouter>);
  expect(await screen.findByText("No hay entrenadores registrados todavía.")).toBeInTheDocument();
  expect(screen.getAllByText(/^\d fases$/)).toHaveLength(count);
  expect(screen.queryByRole("button", { name: /metodología/i })).not.toBeInTheDocument();
});
