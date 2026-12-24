import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { PlayerHistory } from "./PlayerHistory";
import { PlayerPerformanceCharts } from "./PlayerPerformanceCharts";

vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), patch: vi.fn() } }));

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const change = (id: string, previous: string, next: string) => ({
  id, occurred_at: "2026-12-01T15:00:00Z", actor_name: "Carla", previous, new: next,
});
const page = (...results: unknown[]) => ({ data: { count: results.length, next: null, results } });

/** Como el perfil: guarda la posición de hoy. */
function Card({ canChange = true }: { canChange?: boolean }) {
  const [position, setPosition] = useState("Mediocampista");
  return <PlayerHistory playerId="p1" current={position} canChange={canChange} onPositionChanged={setPosition} />;
}

async function choose(position: string) {
  fireEvent.click(await screen.findByRole("button", { name: "Cambiar posición" }));
  // El <select> nativo que Radix mantiene en el formulario: abrir la lista dentro de un diálogo tarda casi un minuto en jsdom.
  fireEvent.change(screen.getByRole("dialog").querySelector("select")!, { target: { value: position } });
}

describe("Trazabilidad de posiciones", () => {
  beforeEach(() => vi.clearAllMocks());

  it("pide y muestra solo los cambios de posición", async () => {
    vi.mocked(api.get).mockResolvedValue(page(change("2", "Mediocampista", "Defensa"), change("1", "", "Mediocampista")));
    render(<Card />);
    await screen.findByText("Mediocampista → Defensa");
    expect(screen.getByText("Posición inicial: Mediocampista")).toBeInTheDocument();
    expect(screen.getAllByText(/2026 · Carla/)).toHaveLength(2);
    expect(vi.mocked(api.get).mock.calls).toEqual([["/players/p1/history/?page=1&kind=position"]]);
    expect(screen.queryByRole("button", { name: /Filtrar/ })).not.toBeInTheDocument();
  });

  it("cambia la posición y actualiza la de hoy y la lista", async () => {
    vi.mocked(api.get).mockResolvedValueOnce(page()).mockResolvedValue(page(change("1", "Mediocampista", "Defensa")));
    vi.mocked(api.patch).mockResolvedValue({ data: { position: "Defensa" } });
    render(<Card />);
    await screen.findByText("Aún no ha cambiado de posición.");
    fireEvent.click(screen.getByRole("button", { name: "Cambiar posición" }));
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    await choose("Defensa");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await screen.findByText("Mediocampista → Defensa");
    expect(api.patch).toHaveBeenCalledWith("/players/p1/position/", { position: "Defensa" });
    expect(screen.getByText("Hoy: Defensa")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("si falla al guardar avisa, conserva el diálogo y no cambia nada", async () => {
    vi.mocked(api.get).mockResolvedValue(page());
    vi.mocked(api.patch).mockRejectedValue(new Error("red"));
    render(<Card />);
    await choose("Defensa");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "No se pudo cambiar la posición", variant: "destructive" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Hoy: Mediocampista")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("no ofrece cambiarla si no está confirmado o no se tiene acceso", async () => {
    vi.mocked(api.get).mockResolvedValue(page());
    const { unmount } = render(<Card canChange={false} />);
    await screen.findByText("Aún no ha cambiado de posición.");
    expect(screen.queryByRole("button", { name: "Cambiar posición" })).not.toBeInTheDocument();
    unmount();

    vi.mocked(api.get).mockRejectedValue(new Error("403"));
    render(<Card />);
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Cambiar posición" })).not.toBeInTheDocument();
  });
});

describe("Gráficas del perfil", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sin evaluaciones dibuja los ejes vacíos, sin texto ni selector", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { skills: [{ label: "Técnica", value: null }], evolution: [] } });
    render(<PlayerPerformanceCharts playerId="p1" />);
    expect(await screen.findAllByRole("img", { name: /Gráfica vacía/ })).toHaveLength(2);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByText(/aún no tiene evaluaciones/)).not.toBeInTheDocument();
  });

  it("con evaluaciones permite elegir la prueba", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        skills: [{ label: "Técnica", value: 80 }],
        evolution: [{ id: "a", name: "Sprint", measure: "physical", unit: "s", higher_is_better: false, points: [{ at: "2026-12-01T15:00:00Z", value: 5 }] }],
      },
    });
    render(<PlayerPerformanceCharts playerId="p1" />);
    expect(await screen.findByRole("combobox", { name: "Prueba" })).toHaveTextContent("Sprint (s)");
    expect(screen.getByText("Valor en s · menos es mejor")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Gráfica vacía/ })).not.toBeInTheDocument();
  });
});
