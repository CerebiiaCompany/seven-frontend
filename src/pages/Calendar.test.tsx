import { AxiosError, type AxiosResponse } from "axios";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import CalendarPage from "./Calendar";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "c1", role: "coach" } }) }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), delete: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

const event = {
  id: "e1", title: "Técnica", event_type: "training", scheduled_at: new Date().toISOString(), location: "Cancha",
  category: "Sub-15", group: null, coach_name: "Otro Entrenador", status: "scheduled", notes: "",
};

/** Abre el detalle del evento por su enlace. */
const open = async (permissions: { can_delete?: boolean; can_take_attendance?: boolean }) => {
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data: url === "/training-sessions/e1/" ? { ...event, ...permissions } : { results: [], next: null },
  }));
  render(<MemoryRouter initialEntries={["/calendar?event=e1"]}><CalendarPage /></MemoryRouter>);
  return screen.findByRole("dialog");
};

beforeEach(() => { vi.clearAllMocks(); });

it("no ofrece eliminar ni pasar asistencia a quien no puede", async () => {
  const dialog = await open({ can_delete: false, can_take_attendance: false });
  expect(within(dialog).getByText("Técnica")).toBeInTheDocument();
  expect(within(dialog).queryByRole("button", { name: "Eliminar" })).toBeNull();
  expect(within(dialog).queryByRole("link", { name: "Pasar asistencia" })).toBeNull();
});

it("a cargo de la categoría: pasa asistencia pero no elimina", async () => {
  const dialog = await open({ can_delete: false, can_take_attendance: true });
  expect(within(dialog).getByRole("link", { name: "Pasar asistencia" })).toHaveAttribute("href", "/attendance?session=e1");
  expect(within(dialog).queryByRole("button", { name: "Eliminar" })).toBeNull();
});

it("si el servidor no informa los permisos, los botones siguen y se muestra su mensaje al rechazar", async () => {
  const response = { status: 403, data: { error: { message: "solo el entrenador responsable puede eliminarlo", details: {} } } };
  vi.mocked(api.delete).mockRejectedValue(new AxiosError("403", undefined, undefined, undefined, response as AxiosResponse));
  const dialog = await open({});
  expect(within(dialog).getByRole("link", { name: "Pasar asistencia" })).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));
  fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Eliminar" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("solo el entrenador responsable puede eliminarlo"));
});
