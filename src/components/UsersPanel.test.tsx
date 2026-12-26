import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { UsersPanel } from "./UsersPanel";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "admin" } }) }));

// El Select de Radix no se abre en jsdom.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, children }: { value: string; children: React.ReactNode }) => <select value={value} onChange={() => {}}>{children}</select>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));

const roles = [{ value: "admin", label: "Admin" }, { value: "coach", label: "entrenador" }, { value: "player", label: "jugador" }];
const user = (role: string) => ({
  id: role, full_name: `Persona ${role}`, email: `${role}@example.com`, role, role_display: role, is_active: true, initial: "P", photo: null,
});
const open = (...userRoles: string[]) => {
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data: url === "/users/" ? userRoles.map(user) : url === "/users/roles/" ? roles : [],
  }));
  render(<UsersPanel />);
};

beforeEach(() => { vi.clearAllMocks(); });

it("no muestra a los jugadores ni ofrece ese rol", async () => {
  open("admin", "player", "coach");
  expect(await screen.findByText("Persona coach")).toBeInTheDocument();
  expect(screen.getByText("Persona admin")).toBeInTheDocument();
  expect(screen.queryByText("Persona player")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Todos 2" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /jugador/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "jugador" })).not.toBeInTheDocument();
});

it("si solo hay jugadores, la lista está vacía", async () => {
  open("player");
  expect(await screen.findByText("Todavía no hay usuarios registrados.")).toBeInTheDocument();
});
