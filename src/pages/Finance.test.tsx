import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import Finance from "./Finance";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
// Un <select> nativo: abrir el de Radix tarda cerca de un minuto en jsdom
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: React.ReactNode }) => (
    <select value={value} onChange={(e) => onValueChange(e.target.value)}>{children}</select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));
vi.mock("recharts", async (original) => ({
  ...(await original<typeof import("recharts")>()),
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  BarChart: ({ data }: { data: unknown }) => <output data-testid="chart">{JSON.stringify(data)}</output>,
  PieChart: () => null,
}));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

const YEAR = 2025;
const pad = (n: number) => String(n).padStart(2, "0");

/** `n` mayor es más nuevo: reparte los egresos por los 12 meses. */
const makeExpense = (n: number, year = YEAR) => ({
  id: `e${year}-${n}`, date: `${year}-${pad(Math.ceil(n / 10))}-${pad(((n - 1) % 10) + 1)}`,
  category: n % 2 ? "implementos" : "transporte", concept: `Gasto ${n}`, amount: "1000.00",
  payment_method: "efectivo", provider: "", notes: "", created_by: null, created_by_name: "", created_at: "", updated_at: "",
});
const makePayment = (n: number) => ({
  id: `p${n}`, type: "monthly", status: "approved", amount: 200, paid_at: `${YEAR}-${pad((n % 12) + 1)}-05T12:00:00Z`, created_at: "",
});

let expenses: ReturnType<typeof makeExpense>[] = [];
let payments: ReturnType<typeof makePayment>[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  // 120 egresos de $1.000 y 230 pagos de $200: el año cierra en -$74.000
  expenses = [...Array.from({ length: 120 }, (_, i) => makeExpense(i + 1)), ...Array.from({ length: 15 }, (_, i) => makeExpense(i + 1, YEAR - 1))];
  payments = Array.from({ length: 230 }, (_, i) => makePayment(i));
  vi.mocked(api.get).mockImplementation(async (url, config) => {
    const params = config!.params as { date_from: string; date_to: string; page: number };
    if (url === "/finance/expenses/") {
      return { data: expenses.filter((e) => e.date >= params.date_from && e.date <= params.date_to) };
    }
    // Un backend que corta en 100 por respuesta
    return { data: { results: payments.slice((params.page - 1) * 100, params.page * 100), next: params.page * 100 < payments.length ? "x" : null } };
  });
});

// Por texto y etiqueta: con tantas filas, buscar por rol es muy lento en jsdom
const openTab = (name: string) => fireEvent.mouseDown(screen.getByText(name, { selector: "[role=tab]" }), { button: 0 });
const go = (n: number) => fireEvent.click(screen.getByLabelText(`Página ${n}`));
const rows = () => [...document.querySelectorAll<HTMLElement>("tbody tr")];
const range = () => screen.getByText(/^Mostrando/).textContent;
const setMonth = (value: string) => fireEvent.change(screen.getByLabelText("Mes"), { target: { value } });
const card = (label: string) => screen.getByText(label).nextSibling!.textContent;

const show = async (tab: string) => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Finance /></QueryClientProvider>,
    { wrapper: MemoryRouter },
  );
  setMonth(`${YEAR}-12`);
  await waitFor(() => expect(card("Ingresos del mes")).toBe("$3.800"));
  await waitFor(() => expect(card("Egresos del mes")).toBe("$10.000"));
  openTab(tab);
};

describe("Egresos", { timeout: 20000 }, () => {
  it("se recorren por páginas hasta el más antiguo del año", async () => {
    await show("Egresos");
    expect(rows()).toHaveLength(10);
    expect(rows()[0]).toHaveTextContent("Gasto 120");
    expect(range()).toBe("Mostrando 1–10 de 120 egresos");
    go(12);
    expect(rows()[9]).toHaveTextContent("Gasto 1");
    expect(range()).toBe("Mostrando 111–120 de 120 egresos");
  });

  it("no hay controles si todo cabe en una página", async () => {
    await show("Egresos");
    fireEvent.change(screen.getByPlaceholderText(/Buscar concepto/), { target: { value: "Gasto 11" } });
    // 11 y 110–119
    expect(range()).toBe("Mostrando 1–10 de 11 egresos");
    fireEvent.change(screen.getByPlaceholderText(/Buscar concepto/), { target: { value: "Gasto 111" } });
    expect(rows()).toHaveLength(1);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("cambiar la búsqueda, la categoría o el periodo vuelve a la primera página", async () => {
    await show("Egresos");
    go(5);
    fireEvent.change(screen.getByPlaceholderText(/Buscar concepto/), { target: { value: "Gasto" } });
    expect(range()).toBe("Mostrando 1–10 de 120 egresos");
    go(5);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "transporte" } });
    expect(range()).toBe("Mostrando 1–10 de 60 egresos");
    go(2);
    setMonth(`${YEAR - 1}-12`);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "all" } });
    await waitFor(() => expect(range()).toBe("Mostrando 1–10 de 15 egresos"));
  });

  it("conserva la página al cambiar de pestaña", async () => {
    await show("Egresos");
    go(3);
    openTab("Balance general");
    openTab("Egresos");
    expect(range()).toBe("Mostrando 21–30 de 120 egresos");
  });

  it("editar conserva la página y eliminar el último de la página muestra la anterior", async () => {
    expenses = expenses.filter((e) => Number(e.concept.split(" ")[1]) >= 110 || e.date < `${YEAR}`);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Finance /></QueryClientProvider>,
      { wrapper: MemoryRouter },
    );
    setMonth(`${YEAR}-12`);
    openTab("Egresos");
    await waitFor(() => expect(range()).toBe("Mostrando 1–10 de 11 egresos"));
    go(2);

    const last = expenses.find((e) => e.concept === "Gasto 110")!;
    vi.mocked(api.put).mockImplementation(async () => {
      last.provider = "Proveedor Ejemplo";
      return { data: last };
    });
    fireEvent.click(screen.getByRole("button", { name: "Editar egreso" }));
    await act(async () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Guardar|Actualizar/ })));
    await waitFor(() => expect(rows()[0]).toHaveTextContent("Proveedor Ejemplo"));
    expect(range()).toBe("Mostrando 11–11 de 11 egresos");

    vi.mocked(api.delete).mockImplementation(async () => {
      expenses = expenses.filter((e) => e !== last);
      return { data: null };
    });
    fireEvent.click(screen.getByRole("button", { name: "Eliminar egreso" }));
    await act(async () => fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Eliminar" })));
    await waitFor(() => expect(rows()).toHaveLength(10));
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("exporta todos los egresos filtrados, no solo la página", async () => {
    let csv: Blob | undefined;
    URL.createObjectURL = vi.fn((blob: Blob) => { csv = blob; return "blob:x"; });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await show("Egresos");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "transporte" } });
    go(4);
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(csv!);
    });
    expect(text.split("\n")).toHaveLength(61);
  });
});

describe("Balance general", { timeout: 20000 }, () => {
  it("tarjetas, gráfica y tabla cubren el año completo aunque Egresos esté en otra página", async () => {
    await show("Egresos");
    go(12);
    openTab("Balance general");
    expect(card(`Ingresos ${YEAR}`)).toBe("$46.000");
    expect(card(`Egresos ${YEAR}`)).toBe("$120.000");
    expect(card(`Pérdida ${YEAR}`)).toBe("-$74.000");
    // Un año son 12 filas como mucho: la tabla no necesita páginas
    expect(rows()).toHaveLength(12);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    const chart = JSON.parse(screen.getByTestId("chart").textContent!) as { Egresos: number }[];
    expect(chart.reduce((sum, month) => sum + month.Egresos, 0)).toBe(120000);
  });
});
