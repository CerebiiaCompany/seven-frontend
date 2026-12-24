import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { describeEvent, type HistoryEvent } from "@/lib/playerHistory";
import { PlayerHistory } from "./PlayerHistory";
import { PlayerPerformanceCharts } from "./PlayerPerformanceCharts";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn() } }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const event = (fields: Partial<HistoryEvent>): HistoryEvent => ({
  id: "1", kind: "evaluation", occurred_at: "2026-12-01T15:00:00Z", actor_name: "Carla", previous: "", new: "", is_initial: false,
  exercise_name: "Pase", measure: "rating", unit: "", previous_value: null, new_value: null, ...fields,
});

describe("Trazabilidad", () => {
  it.each([
    [{ kind: "registration", new: "Pendiente" }, "Se registró en la plataforma", ""],
    [{ kind: "registration", previous: "Pendiente", new: "Confirmado" }, "Inscripción confirmada", ""],
    [{ kind: "registration", previous: "Confirmado", new: "Pendiente" }, "Cambio de estado", "Confirmado → Pendiente"],
    [{ kind: "position", new: "Delantero" }, "Posición", "Sin posición → Delantero"],
    [{ kind: "category", previous: "Sub-15 · Grupo A" }, "Categoría y grupo", "Sub-15 · Grupo A → Sin categoría"],
    [{ previous_value: "6.00", new_value: "8.00" }, "Pase", "6/10 → 8/10"],
    [{ new_value: "8.00", is_initial: true }, "Pase", "Valor inicial: 8/10"],
    [{ measure: "physical", unit: "cm", new_value: "45.50" }, "Pase", "Registro: 45,5 cm"],
    [{ measure: "physical", unit: "cm", previous_value: "45.50" }, "Pase", "Resultado eliminado (era 45,5 cm)"],
  ] as [Partial<HistoryEvent>, string, string][])("describe %o", (fields, title, detail) => {
    expect(describeEvent(event(fields))).toEqual({ title, detail });
  });

  it("muestra los eventos y la situación actual", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { count: 1, next: null, results: [event({ previous_value: "6", new_value: "8" })] } });
    render(<PlayerHistory playerId="p1" current="Sub-15 A — Volante" />);
    await screen.findByText("6/10 → 8/10");
    expect(screen.getByText("Hoy: Sub-15 A — Volante")).toBeInTheDocument();
    expect(screen.getByText(/· Carla/)).toBeInTheDocument();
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
