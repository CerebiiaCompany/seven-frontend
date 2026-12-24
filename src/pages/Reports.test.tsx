import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { downloadExcelReport } from "@/lib/excelReport";
import { bogotaToday, presetRange } from "@/lib/reports";
import Reports from "./Reports";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
// Los menús de Radix son lentísimos en jsdom: aquí basta con los controles nativos equivalentes
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: React.ReactNode }) => (
    <select aria-label="Periodo" value={value} onChange={(e) => onValueChange(e.target.value)}>{children}</select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));
vi.mock("@/components/CheckboxFilter", () => ({
  CheckboxFilter: ({ options, selected, onChange }: { options: { value: string; label: string }[]; selected: string[]; onChange: (v: string[]) => void }) => (
    <>{options.map((o) => (
      <input key={o.value} type="checkbox" aria-label={o.label} checked={selected.includes(o.value)} onChange={() => onChange([...selected, o.value])} />
    ))}</>
  ),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/lib/excelReport", () => ({ downloadExcelReport: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn() } }));

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

const counts = { present: 2, late: 1, absent: 1, excused: 0, attended: 3, recorded: 4, rate: 75 };
const none = { present: 0, late: 0, absent: 0, excused: 0, attended: 0, recorded: 0, rate: null };
const attendance = {
  totals: { ...counts, sessions: 4 },
  by_month: [{ month: "2026-12", ...counts, sessions: 4 }],
  by_category: [{ name: "Sub-12", ...counts, sessions: 4 }],
  by_player: [{ id: "1", name: "Ana Prueba", category: "Sub-12", ...counts }, { id: "2", name: "Beto Prueba", category: "Sub-12", ...none }],
};
const cell = { expected: 300000, collected: 100000, overdue: 150000, upcoming: 50000, rate: 33 };
const collections = {
  totals: { ...cell, overdue_players: 2 }, by_month: [{ month: "2026-12", ...cell }],
  by_category: [{ name: "Sub-12", fee: 50000, overdue_players: 2, ...cell }],
  rows: [{ month: "2026-12", name: "Sub-12", fee: 50000, ...cell }], without_month: { count: 1, amount: 70000 },
};
const people = { total: 3, pending: 1, confirmed: 2, rejected: 0 };
const registrations = {
  totals: people, by_month: [{ month: "2026-12", ...people }], by_category: [{ name: "Sub-12", ...people }],
  by_city: [{ name: "Cali", ...people }], by_age: [{ name: "9 a 11", ...people }],
};

let responses: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  responses = {
    "/categories/": [{ id: "c12", name: "Sub-12" }, { id: "c15", name: "Sub-15" }],
    "/reports/attendance/": attendance, "/reports/collections/": collections, "/reports/registrations/": registrations,
  };
  vi.mocked(api.get).mockImplementation(async (url) => {
    const data = responses[url];
    if (data instanceof Error) throw data;
    return { data };
  });
});

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Reports /></QueryClientProvider>,
  );
const kpi = (label: string) => screen.getByText(label, { selector: "p" }).parentElement;
const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }));
const lastParams = (url: string) => vi.mocked(api.get).mock.calls.filter(([u]) => u === url).at(-1)?.[1]?.params;

describe("Reportes", () => {
  it("muestra la asistencia y distingue 'Sin registros' de 0%", async () => {
    show();
    await waitFor(() => expect(kpi("Asistencia")).toHaveTextContent("75%3 de 4 registros"));
    expect(kpi("Listas tomadas")).toHaveTextContent("4");
    const row = screen.getByText("Beto Prueba").closest("tr")!;
    expect(row).toHaveTextContent("Sin registros");
    expect(row).not.toHaveTextContent("0%");
    expect(lastParams("/reports/attendance/")).toEqual({
      date_from: presetRange("6m", bogotaToday()).from, date_to: bogotaToday(),
    });
  });

  it("muestra el recaudo, la nota de la mensualidad y los pagos sin mes", async () => {
    show();
    openTab("Recaudo");
    await waitFor(() => expect(kpi("Esperado")).toHaveTextContent("$300.000$50.000 por vencer"));
    expect(kpi("Cobrado")).toHaveTextContent("$100.000");
    expect(kpi("En mora")).toHaveTextContent("$150.0002 deportistas");
    expect(kpi("Recaudo")).toHaveTextContent("33%");
    expect(screen.getByText("Los meses sin pagar usan la mensualidad actual")).toBeInTheDocument();
    expect(screen.getByText(/1 pago aprobado no tiene mes y no se suma: \$70\.000/)).toBeInTheDocument();
    expect(lastParams("/reports/collections/")).toHaveProperty("month_to", bogotaToday().slice(0, 7));
  });

  it("muestra las inscripciones por estado, categoría y ciudad", async () => {
    show();
    openTab("Inscripciones");
    await waitFor(() => expect(kpi("Inscripciones")).toHaveTextContent("3"));
    expect(within(screen.getByText("Cali").closest("tr")!).getAllByRole("cell").map((c) => c.textContent)).toEqual(["Cali", "2", "1", "0", "3"]);
  });

  it("la categoría elegida se conserva entre reportes y sale en el Excel", async () => {
    show();
    fireEvent.click(await screen.findByLabelText("Sub-15"));
    await waitFor(() => expect(lastParams("/reports/attendance/")).toHaveProperty("categories", "c15"));
    openTab("Recaudo");
    await waitFor(() => expect(lastParams("/reports/collections/")).toHaveProperty("categories", "c15"));

    const button = screen.getByRole("button", { name: "Exportar" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(downloadExcelReport).toHaveBeenCalled());
    const report = vi.mocked(downloadExcelReport).mock.calls[0][0];
    expect(report.title).toBe("Reporte de recaudo de mensualidades");
    expect(report.filters?.[1]).toBe("Categoría Sub-15");
    expect(report.rows).toEqual([["Dic 2026", "Sub-12", 50000, 300000, 100000, 150000, 50000, 33]]);
  });

  it("si falla no muestra cifras ni deja exportar, y permite reintentar", async () => {
    responses["/reports/attendance/"] = new Error("500");
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el reporte.");
    expect(screen.queryByText("Listas tomadas")).not.toBeInTheDocument();
    expect(screen.queryByText(/0%/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exportar" })).toBeDisabled();

    responses["/reports/attendance/"] = attendance;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(kpi("Asistencia")).toHaveTextContent("75%"));
  });

  it("mientras carga no muestra cifras", async () => {
    vi.mocked(api.get).mockReturnValue(new Promise(() => {}));
    show();
    expect(screen.getByRole("status", { name: "Cargando reporte" })).toBeInTheDocument();
    expect(screen.queryByText("Listas tomadas")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exportar" })).toBeDisabled();
  });

  it("sin datos lo dice y no exporta", async () => {
    responses["/reports/attendance/"] = { totals: { ...none, sessions: 0 }, by_month: [], by_category: [], by_player: [] };
    show();
    expect(await screen.findByText("Sin registros de asistencia en este periodo")).toBeInTheDocument();
    expect(screen.queryByText("Listas tomadas")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exportar" })).toBeDisabled();
  });

  it("el rango personalizado parte del actual y no consulta si es inválido", async () => {
    show();
    await screen.findByText("Listas tomadas");
    fireEvent.change(screen.getByLabelText("Periodo"), { target: { value: "custom" } });
    expect(await screen.findByLabelText("Hasta")).toHaveValue(bogotaToday());

    const calls = vi.mocked(api.get).mock.calls.length;
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2020-01-01" } });
    expect(screen.getByRole("alert")).toHaveTextContent("La fecha final es anterior a la inicial");
    expect(screen.queryByText("Listas tomadas")).not.toBeInTheDocument();
    expect(vi.mocked(api.get).mock.calls).toHaveLength(calls);

    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2019-12-05" } });
    await waitFor(() => expect(lastParams("/reports/attendance/")).toEqual({ date_from: "2019-12-05", date_to: "2020-01-01" }));
  });
});
