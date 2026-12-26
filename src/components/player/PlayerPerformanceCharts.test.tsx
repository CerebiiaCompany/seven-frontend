import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { MyEvolution } from "./MyEvolution";
import { PlayerPerformanceCharts } from "./PlayerPerformanceCharts";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn() } }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

// El Select de Radix no se abre en jsdom.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: React.ReactNode }) => (
    <select aria-label="Prueba" value={value} onChange={(e) => onValueChange(e.target.value)}>{children}</select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));

const evolution = [
  { id: "a", name: "Agilidad", measure: "physical", unit: "s", higher_is_better: false, points: [{ at: "2026-12-09T15:00:00Z", value: 18 }] },
  { id: "p", name: "Pase", measure: "rating", unit: "", higher_is_better: true, points: [{ at: "2026-12-10T15:00:00Z", value: 7 }] },
];
const EMPTY = "Gráfica vacía: el deportista aún no tiene evaluaciones";

beforeEach(() => { vi.clearAllMocks(); });

it("el jugador sin evaluaciones lee el motivo", async () => {
  vi.mocked(api.get).mockResolvedValue({ data: { evolution: [] } });
  render(<MyEvolution />);
  expect(await screen.findByText("Aún no tienes evaluaciones registradas.")).toBeInTheDocument();
});

describe.each([
  ["Portal del jugador", <MyEvolution />, "/players/me/performance/", "Evolución de rendimiento"],
  ["Ficha del deportista", <PlayerPerformanceCharts playerId="p1" />, "/players/p1/performance/", "Evolución"],
])("%s", (_, element, endpoint, title) => {
  it("muestra las pruebas reales y deja elegir cuál ver", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { skills: [], evolution } });
    render(element);
    expect(await screen.findByText("Valor en s · menos es mejor")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith(endpoint);
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Agilidad (s)", "Pase"]);
    fireEvent.change(screen.getByLabelText("Prueba"), { target: { value: "p" } });
    expect(screen.getByText("Calificación de 1 a 10")).toBeInTheDocument();
  });

  it("sin evaluaciones no inventa datos", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { skills: [], evolution: [] } });
    render(element);
    expect((await screen.findAllByRole("img", { name: EMPTY })).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("Prueba")).not.toBeInTheDocument();
  });

  it("avisa si no se pudo cargar", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("x"));
    render(element);
    expect((await screen.findAllByText("No se pudo cargar esta gráfica")).length).toBeGreaterThan(0);
  });
});
