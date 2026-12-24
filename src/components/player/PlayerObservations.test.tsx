import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { todayInBogota } from "@/lib/observations";
import { MyObservations } from "./MyObservations";
import { PlayerObservations } from "./PlayerObservations";

vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const note = (id: string, fields = {}) => ({
  id, text: `Nota ${id}`, kind: "tecnica", observed_on: "2026-12-01", author_name: "Carla", shared_with_player: false, can_edit: true, ...fields,
});
const page = (results: unknown[], next: string | null = null) => ({ data: { count: results.length, next, results } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.get).mockResolvedValue(page([]));
  vi.mocked(api.post).mockResolvedValue({});
  vi.mocked(api.patch).mockResolvedValue({});
  vi.mocked(api.delete).mockResolvedValue({});
});

describe("Observaciones del entrenador", () => {
  it("crea una nota interna por defecto, con la fecha de hoy, y recarga la lista", async () => {
    render(<PlayerObservations playerId="p1" />);
    await screen.findByText("Aún no hay observaciones.");
    fireEvent.click(screen.getByRole("button", { name: "Nueva observación" }));

    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(screen.getByText(/no escribas información médica ni psicológica/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Observación"), { target: { value: "  Buen pase  " } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.post).toHaveBeenCalledWith("/players/p1/observations/", {
      text: "Buen pase", kind: "general", observed_on: todayInBogota(), shared_with_player: false,
    });
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("explica quién la verá al activar el interruptor", async () => {
    render(<PlayerObservations playerId="p1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Nueva observación" }));
    fireEvent.click(screen.getByRole("switch", { name: "Compartir con el deportista y su familia" }));
    expect(screen.getByText(/La verán en su portal/)).toBeInTheDocument();
  });

  it("solo ofrece editar y eliminar las propias, y confirma antes de eliminar", async () => {
    vi.mocked(api.get).mockResolvedValue(page([note("1"), note("2", { can_edit: false })]));
    render(<PlayerObservations playerId="p1" />);
    await screen.findByText("Nota 2");
    expect(screen.getAllByRole("button", { name: "Editar observación" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Eliminar observación" }));
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/players/p1/observations/1/"));
  });

  it("agrega la página siguiente sin repetir", async () => {
    vi.mocked(api.get).mockResolvedValueOnce(page([note("1"), note("2")], "siguiente")).mockResolvedValueOnce(page([note("2"), note("3")]));
    render(<PlayerObservations playerId="p1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver más" }));
    await screen.findByText("Nota 3");
    expect(screen.getAllByText("Nota 2")).toHaveLength(1);
    expect(api.get).toHaveBeenLastCalledWith("/players/p1/observations/?page=2");
  });

  it("sin acceso no ofrece crear", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("403"));
    render(<PlayerObservations playerId="p1" />);
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Nueva observación" })).not.toBeInTheDocument();
  });

  it("el deportista solo las lee", async () => {
    vi.mocked(api.get).mockResolvedValue(page([note("1")]));
    render(<MyObservations />);
    await screen.findByText("Nota 1");
    expect(api.get).toHaveBeenCalledWith("/players/me/observations/?page=1");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
