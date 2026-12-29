import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import Family from "./Family";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role: "player" } }) }));
vi.mock("@/hooks/use-notifications", () => ({
  useNotifications: () => ({ notifications: [], unreadCount: 0, loading: false, error: false, reload: vi.fn(), markRead: vi.fn() }),
}));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));

const profile = { full_name: "Jugador Uno", birth_date: null, status: "confirmed", category: null, group: null, position: "Defensa" };
const clear = {
  state: "al_dia", reason: "", currency: "COP", monthly_fee_in_cents: 5_000_000, amount_due_in_cents: 0, due_window_days: 5,
  due_periods: [] as { period: string; due_date: string; overdue: boolean }[],
  next_due: null, last_payment: null, pending_enrollment: null as object | null, pending_custom: [] as object[],
};
const enrollment = { id: "m1", concept: "Matrícula 2026", period: "2026", amount_in_cents: 20_000_000, status: "pending", in_progress: false };
const custom = { id: "c1", concept: "Uniforme", period: "", amount_in_cents: 8_000_000, status: "pending", in_progress: false };
const month = (period: string, overdue = false) => ({ period, due_date: `${period}-15`, overdue });

const open = async (status: Partial<typeof clear> = {}) => {
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === "/players/me/") return { data: profile };
    if (url === "/player-match-stats/") return { data: [] };
    if (url === "/payments/me/status/") return { data: { ...clear, ...status } };
    throw new Error("sin datos");
  });
  render(<MemoryRouter><Family /></MemoryRouter>);
  await screen.findByText(/Último pago:/);
  return within(screen.getByRole("region", { name: "Estado de pago" }));
};

beforeEach(() => { vi.clearAllMocks(); });

it("el encabezado solo muestra métricas reales, sin un rating de ejemplo", async () => {
  await open();
  expect(await screen.findByText("Jugador Uno")).toBeInTheDocument();
  expect(screen.getByText("Goles temporada")).toBeInTheDocument();
  expect(screen.queryByText("Rating actual")).not.toBeInTheDocument();
  expect(screen.queryByText("8.7")).not.toBeInTheDocument();
});

describe("estado de pago", () => {
  it("sin nada por pagar está al día", async () => {
    const card = await open();
    expect(card.getByText("Al día")).toBeInTheDocument();
    expect(card.getByText("No tienes pagos pendientes.")).toBeInTheDocument();
    expect(card.queryByRole("list")).not.toBeInTheDocument();
  });

  it.each([
    ["una matrícula", { pending_enrollment: enrollment }, "Matrícula 2026", "$200.000"],
    ["un cobro personalizado", { pending_custom: [custom] }, "Uniforme", "$80.000"],
    ["una mensualidad", { state: "pendiente", amount_due_in_cents: 5_000_000, due_periods: [month("2026-12")] }, /diciembre de 2026/, "$50.000"],
  ])("con %s por pagar no está al día", async (_, status, concept, total) => {
    const card = await open(status);
    expect(card.getByText("Pago pendiente")).toBeInTheDocument();
    expect(card.queryByText("Al día")).not.toBeInTheDocument();
    const [item, ...others] = card.getAllByRole("listitem");
    expect(others).toHaveLength(0);
    expect(within(item).getAllByText(concept).length).toBeGreaterThan(0);
    expect(card.getByText("Total por pagar").nextSibling).toHaveTextContent(total);
  });

  it("junta los tres tipos, cada cobro una vez, y suma el total", async () => {
    const card = await open({
      state: "atrasado", reason: "En mora: 2 mensualidades vencidas", amount_due_in_cents: 10_000_000,
      due_periods: [month("2026-10", true), month("2026-11", true)],
      pending_enrollment: enrollment, pending_custom: [custom, { ...custom, id: "c2", concept: "Torneo" }],
    });
    expect(card.getByText("Atrasado")).toBeInTheDocument();
    expect(card.getByText("En mora: 2 mensualidades vencidas")).toBeInTheDocument();
    expect(card.getAllByRole("listitem")).toHaveLength(4);
    expect(card.getByText(/^Venció el 15 de octubre/)).toBeInTheDocument();
    expect(card.getByText("Total por pagar").nextSibling).toHaveTextContent("$460.000");
  });

  it("avisa si Wompi todavía no confirma un cobro", async () => {
    const card = await open({ pending_custom: [{ ...custom, in_progress: true }] });
    expect(card.getByText("Pago pendiente")).toBeInTheDocument();
    expect(card.getByText("En proceso: aún no se ha confirmado")).toBeInTheDocument();
  });

  it("quien está por activar conserva su estado y su motivo", async () => {
    const card = await open({
      state: "por_activar", reason: "Pendiente del primer pago: matrícula", pending_enrollment: { ...enrollment, id: null },
    });
    expect(card.getByText("Por activar")).toBeInTheDocument();
    expect(card.getByText("Pendiente del primer pago: matrícula")).toBeInTheDocument();
    expect(card.getAllByRole("listitem")).toHaveLength(1);
  });

  it("si debe la matrícula y el club no ha fijado su valor, no dice que no debe nada", async () => {
    const card = await open({ state: "atrasado", reason: "En mora: matrícula 2026 vencida" });
    expect(card.queryByText("No tienes pagos pendientes.")).not.toBeInTheDocument();
    expect(card.getByText("El club debe definir el valor a pagar.")).toBeInTheDocument();
  });

  it("cada cobro lleva a su aviso y la mensualidad se paga desde la tarjeta", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    vi.stubGlobal("open", vi.fn(() => ({ location: {}, close: vi.fn() })));
    vi.mocked(api.post).mockResolvedValue({ data: { checkout_url: "https://example.com" } });
    const card = await open({
      state: "pendiente", amount_due_in_cents: 5_000_000, due_periods: [month("2026-12")], pending_custom: [custom],
    });
    fireEvent.click(card.getByRole("button", { name: "Ver cobro: Uniforme" }));
    expect(scroll.mock.contexts[0]).toBe(document.getElementById("cobro-c1"));
    fireEvent.click(card.getByRole("button", { name: "Pagar mensualidad" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/payments/me/checkout/", undefined));
  });
});

it("los objetivos son los del servidor, sin ninguno de ejemplo", async () => {
  await open();
  fireEvent.mouseDown(screen.getByRole("tab", { name: /Progreso/ }));
  expect(await screen.findByText("Objetivos del mes")).toBeInTheDocument();
  expect(await screen.findByText("No se pudieron cargar tus objetivos.")).toBeInTheDocument();
  expect(screen.queryByText("4 / 5")).not.toBeInTheDocument();
  expect(screen.queryByText("Pases completados")).not.toBeInTheDocument();
});
