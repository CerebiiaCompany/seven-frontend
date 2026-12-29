import { cloneElement, type ReactElement } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import type { TeamPerformance } from "@/lib/teamPerformance";
import Performance from "./Performance";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn() } }));
// jsdom no mide ni anima: tamaño fijo y sin animación para que recharts dibuje todo de una vez.
vi.mock("recharts", async (original) => {
  const recharts = await original<typeof import("recharts")>();
  Object.assign(recharts.Area.defaultProps, { isAnimationActive: false });
  Object.assign(recharts.Bar.defaultProps, { isAnimationActive: false });
  return {
    ...recharts,
    ResponsiveContainer: ({ children, height }: { children: ReactElement; height: number }) =>
      cloneElement(children, { width: 600, height }),
  };
});

const none = { tecnica: null, tactica: null, fisica: null };
const DATES = ["2026-10-15", "2026-10-22", "2026-10-29", "2026-11-05", "2026-11-12", "2026-11-19", "2026-11-26", "2026-12-03"];

const empty: TeamPerformance = {
  scope: { type: "club", categories: [] },
  score: { scale_max: 10, average: null, change: null, ratings_count: 0 },
  attendance: { average_rate: null, change: null, sessions_recorded: 0 },
  physical_tests: { players_tested: 0, players_confirmed: 0 },
  pillars: { current: none, previous: none },
  evolution: DATES.map((date) => ({ date, ...none })),
  top_players: [],
  matches: { total: 0, items: [] },
};

const full: TeamPerformance = {
  scope: { type: "assigned", categories: ["Sub-12"] },
  score: { scale_max: 10, average: 7.5, change: 0.5, ratings_count: 12 },
  attendance: { average_rate: 80, change: -5, sessions_recorded: 4 },
  physical_tests: { players_tested: 3, players_confirmed: 9 },
  pillars: { current: { ...none, tecnica: 8, tactica: 7 }, previous: { ...none, tecnica: 7 } },
  evolution: DATES.map((date, i) => ({ date, ...none, tecnica: i < 6 ? null : i + 1 })),
  top_players: [
    { player_id: "1", slug: "deportista-uno", full_name: "Deportista Uno", position: "Defensa", category: "Sub-12", group: "A", average: 8.5, change: -1, ratings_count: 1 },
    { player_id: "2", slug: "deportista-dos", full_name: "Deportista Dos", position: "", category: "Sub-12", group: null, average: 6, change: null, ratings_count: 3 },
  ],
  matches: {
    total: 25,
    items: [
      { id: "a", title: "Amistoso", scheduled_at: "2026-12-01T10:00:00-05:00", category: "Sub-12", group: "A", called_up: 11, attended: 9, attendance_rate: 82 },
      { id: "b", title: "Final", scheduled_at: "2026-11-20T10:00:00-05:00", category: null, group: null, called_up: null, attended: null, attendance_rate: null },
    ],
  },
};

const respond = (data: TeamPerformance) => vi.mocked(api.get).mockResolvedValue({ data });
const show = () => render(<MemoryRouter><Performance /></MemoryRouter>);
const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
const period = (value: string) => ["/dashboard/performance/", { params: { period: value } }];

beforeEach(() => vi.clearAllMocks());

describe("Rendimiento", () => {
  it("muestra los indicadores y las gráficas con los datos del club", async () => {
    respond(full);
    const { container } = show();
    expect(await screen.findByText("7,5 / 10")).toBeInTheDocument();
    ["+0,5", "12 calificaciones", "80%", "-5 pts", "3 de 9", "25"].forEach((text) =>
      expect(screen.getByText(text)).toBeInTheDocument());
    expect(screen.getByText("Tus categorías: Sub-12 · Últimos 30 días")).toBeInTheDocument();
    expect(container.querySelectorAll(".recharts-area-dot")).toHaveLength(2);
    expect(container.querySelectorAll(".recharts-bar-rectangle path")).toHaveLength(3);
    expect(screen.getByText("Física —")).toBeInTheDocument();
    expect(screen.queryByText(/Aún no hay calificaciones/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Posesión|Tiros|Liga|Goles/)).not.toBeInTheDocument();
  });

  it("lista los deportistas con enlace a su perfil y solo muestra el cambio si existe", async () => {
    respond(full);
    show();
    await screen.findByText("7,5 / 10");
    openTab("Individual");
    const [first, second] = await screen.findAllByRole("link");
    expect(first).toHaveAttribute("href", "/players/deportista-uno");
    expect(first).toHaveTextContent("Defensa · Sub-12 A · 1 calificación");
    expect(first).toHaveTextContent("8,5-1");
    expect(second).toHaveTextContent(/3 calificaciones6$/);
  });

  it("en los partidos distingue lo que no se registró", async () => {
    respond(full);
    show();
    await screen.findByText("7,5 / 10");
    openTab("Partidos");
    expect(await screen.findByText("11 convocados")).toBeInTheDocument();
    expect(screen.getByText("82%")).toBeInTheDocument();
    expect(screen.getByText("Sin convocatoria")).toBeInTheDocument();
    expect(screen.getByText("Sin registrar")).toBeInTheDocument();
    expect(screen.getByText("Se muestran los 2 más recientes de 25")).toBeInTheDocument();
  });

  it("sin datos dibuja las gráficas vacías, sin inventar cifras", async () => {
    respond(empty);
    const { container } = show();
    expect(await screen.findAllByText("Sin datos")).toHaveLength(3);
    expect(screen.getByText("Aún no hay calificaciones registradas")).toBeInTheDocument();
    expect(screen.getByText("Aún no hay calificaciones en estas semanas")).toBeInTheDocument();
    const charts = [...container.querySelectorAll(".recharts-wrapper")];
    expect(charts).toHaveLength(2);
    const ticks = (chart: Element, axis: "xAxis" | "yAxis") =>
      [...chart.querySelectorAll(`.${axis} .recharts-cartesian-axis-tick-value`)].map((tick) => tick.textContent);
    charts.forEach((chart) => {
      expect(ticks(chart, "yAxis")).toEqual(["0", "2", "4", "6", "8", "10"]);
      expect(chart.querySelectorAll(".recharts-cartesian-grid-horizontal line").length).toBeGreaterThanOrEqual(6);
      expect(chart.querySelector(".recharts-tooltip-wrapper")).toBeNull();
    });
    expect(ticks(charts[0], "xAxis")).toEqual(["Técnica", "Táctica", "Física"]);
    expect(ticks(charts[1], "xAxis")).toEqual(
      ["15 oct", "22 oct", "29 oct", "5 nov", "12 nov", "19 nov", "26 nov", "3 dic"]);
    expect([...container.querySelectorAll(".recharts-legend-item-text")].map((item) => item.textContent)).toEqual(
      ["Al inicio del período", "Hoy", "Técnica", "Táctica", "Física"]);
    expect(container.querySelectorAll(".recharts-bar-rectangle path, .recharts-area-dot, .recharts-area path[d]")).toHaveLength(0);
    openTab("Individual");
    expect(await screen.findByText("Aún no hay deportistas calificados")).toBeInTheDocument();
    openTab("Partidos");
    expect(await screen.findByText("No hay partidos en este período")).toBeInTheDocument();
  });

  it("cambia de período y descarta la respuesta anterior si llega tarde", async () => {
    let resolveMonth: (value: unknown) => void = () => {};
    vi.mocked(api.get).mockReturnValueOnce(new Promise((resolve) => { resolveMonth = resolve; }));
    show();
    expect(api.get).toHaveBeenLastCalledWith(...period("month"));

    respond(full);
    fireEvent.click(screen.getByRole("button", { name: "Año" }));
    expect(api.get).toHaveBeenLastCalledWith(...period("year"));
    expect(await screen.findByText("7,5 / 10")).toBeInTheDocument();
    resolveMonth({ data: empty });
    await Promise.resolve();
    expect(screen.getByText("7,5 / 10")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Año" })).toHaveAttribute("aria-pressed", "true");
  });

  it("si falla avisa sin mostrar cifras y permite reintentar", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error("500"));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el rendimiento");
    expect(screen.queryByText("Sin datos")).not.toBeInTheDocument();

    respond(full);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("7,5 / 10")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});
