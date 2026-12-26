import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import Family from "./Family";

const profile = { full_name: "Jugador Uno", birth_date: null, status: "confirmed", category: null, group: null, position: "Defensa" };
vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(async (url: string) => {
    if (url === "/players/me/") return { data: profile };
    if (url === "/player-match-stats/") return { data: [] };
    throw new Error("sin datos");
  }) },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role: "player" } }) }));
vi.mock("@/hooks/use-notifications", () => ({
  useNotifications: () => ({ notifications: [], unreadCount: 0, loading: false, error: false, reload: vi.fn(), markRead: vi.fn() }),
}));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));

it("el encabezado solo muestra métricas reales, sin un rating de ejemplo", async () => {
  render(<MemoryRouter><Family /></MemoryRouter>);
  expect(await screen.findByText("Jugador Uno")).toBeInTheDocument();
  expect(screen.getByText("Goles temporada")).toBeInTheDocument();
  expect(screen.queryByText("Rating actual")).not.toBeInTheDocument();
  expect(screen.queryByText("8.7")).not.toBeInTheDocument();
});
