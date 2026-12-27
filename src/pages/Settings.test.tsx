import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import SettingsPage from "./Settings";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1", role: "admin" }, setUser: vi.fn() }) }));
vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const club = {
  logo: null, name: "Club Prueba", short_name: "CP", nit: "", email: "", phone: "",
  city: "", address: "", description: "", currency: "COP", timezone: "America/Bogota",
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.mocked(api.get).mockResolvedValue({ data: club });
  vi.mocked(api.put).mockImplementation(async (_url, data) => ({ data: { ...club, ...(data as object) } }));
});

const renderPage = () => render(<MemoryRouter><SettingsPage /></MemoryRouter>);

it("no muestra la pestaña Alertas y abre en Club", async () => {
  renderPage();
  expect(await screen.findByDisplayValue("Club Prueba")).toBeInTheDocument();
  expect(screen.getAllByRole("tab").map((tab) => tab.textContent?.trim()))
    .toEqual(["Club", "Deportistas", "Categorías", "Sedes", "Usuarios"]);
  expect(screen.getByRole("tab", { name: "Club" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByText(/notificaciones/i)).not.toBeInTheDocument();
});

it("guardar cambios envía los datos del club y no toca las preferencias ya guardadas", async () => {
  const saved = JSON.stringify({ notifications: { attendance: false, payments: false, matches: true, weeklyReport: true } });
  localStorage.setItem("sf_club_settings", saved);
  renderPage();
  fireEvent.change(await screen.findByDisplayValue("Club Prueba"), { target: { value: "Club Nuevo" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

  const { logo: _logo, ...data } = club;
  await waitFor(() => expect(api.put).toHaveBeenCalledWith("/club/settings/", { ...data, name: "Club Nuevo" }));
  expect(await screen.findByRole("button", { name: "Guardar cambios" })).toBeEnabled();
  expect(localStorage.getItem("sf_club_settings")).toBe(saved);
});
