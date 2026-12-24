import { cloneElement, type ReactElement } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import Dashboard from "./Index";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" } }) }));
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

const MONTHS = ["Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const EMPTY = /^Gráfica vacía/;

const summary = (scores: (number | null)[], rates: (number | null)[]) => ({
  scope: { type: "club", categories: [] },
  players: { confirmed: 0, pending: 0, new_this_month: 0, upcoming_birthdays: [] },
  performance: {
    scale_max: 10, average_score: null, ratings_count: 0,
    monthly: MONTHS.map((label, i) => ({ month: label, label, tecnica: scores[i] ?? null, fisica: null, tactica: null })),
  },
  attendance: {
    average_rate: null, sessions_recorded: 0,
    weekly: DAYS.map((day, i) => ({ day, date: day, rate: rates[i] ?? null, sessions: rates[i] == null ? 0 : 1 })),
  },
  finance: null, events: null, evaluations: null, activity: [],
});

const respond = (data: unknown) => vi.mocked(api.get).mockResolvedValue({ data });
const dots = (root: HTMLElement) => root.querySelectorAll(".recharts-area-dot").length;
const bars = (root: HTMLElement) => root.querySelectorAll(".recharts-bar-rectangle path").length;

beforeEach(() => vi.clearAllMocks());

describe("Gráficas del Dashboard", () => {
  it("sin datos dibuja ejes y leyenda, sin series, tooltip ni texto visible", async () => {
    respond(summary([], []));
    const { container } = render(<Dashboard />);
    expect(await screen.findAllByRole("img", { name: EMPTY })).toHaveLength(2);
    [...MONTHS, ...DAYS, "10", "100", "Técnica", "Física", "Táctica"].forEach((label) =>
      expect(screen.getAllByText(label).length).toBeGreaterThan(0));
    expect(dots(container)).toBe(0);
    expect(bars(container)).toBe(0);
    expect(container.querySelector(".recharts-tooltip-wrapper")).toBeNull();
    expect(screen.queryByText(/Sin datos —|Gráfica vacía/)).not.toBeInTheDocument();
  });

  it("si el rol no recibe las secciones conserva las etiquetas de los ejes", async () => {
    respond({ ...summary([], []), performance: null, attendance: null });
    const { container } = render(<Dashboard />);
    await screen.findAllByRole("img", { name: EMPTY });
    DAYS.forEach((day) => expect(screen.getByText(day)).toBeInTheDocument());
    const current = new Date().getMonth();
    const all = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
    const ticks = [...container.querySelectorAll(".recharts-area, .recharts-xAxis")].map((n) => n.textContent).join("");
    expect(ticks).toContain([5, 4, 3, 2, 1, 0].map((back) => all[(current - back + 12) % 12]).join(""));
  });

  it("con datos parciales solo dibuja los días y meses con registros", async () => {
    respond(summary([null, 7, null, 8], [80, null, 0]));
    const { container } = render(<Dashboard />);
    await waitFor(() => expect(dots(container)).toBe(2));
    expect(bars(container)).toBe(1); // 80 %; el 0 % no tiene alto y los días sin registro no se dibujan
    expect(screen.queryByRole("img", { name: EMPTY })).not.toBeInTheDocument();
    expect(container.querySelectorAll(".recharts-tooltip-wrapper")).toHaveLength(2);
    DAYS.forEach((day) => expect(screen.getByText(day)).toBeInTheDocument());
  });

  it("con todos los datos dibuja todos los puntos", async () => {
    respond(summary([5, 6, 7, 8, 9, 10], [80, 90, 70, 60, 50, 100, 40]));
    const { container } = render(<Dashboard />);
    await waitFor(() => expect(dots(container)).toBe(6));
    expect(bars(container)).toBe(7);
    expect(screen.queryByRole("img", { name: EMPTY })).not.toBeInTheDocument();
  });

  it("si falla muestra el error, no una gráfica vacía, y permite reintentar", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error("500"));
    const { container } = render(<Dashboard />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el resumen");
    expect(screen.getAllByText("No se pudo cargar esta gráfica")).toHaveLength(2);
    expect(container.querySelector(".recharts-wrapper")).toBeNull();

    respond(summary([5], [80]));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(dots(container)).toBe(1));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
