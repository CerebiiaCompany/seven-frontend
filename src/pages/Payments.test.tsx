import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import api from "@/lib/api";
import { downloadExcelReport } from "@/lib/excelReport";
import Payments from "./Payments";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" } }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/lib/excelReport", () => ({ downloadExcelReport: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const FEE = 100000;
const now = new Date();
// Inscrito el mes pasado: debe al menos una mensualidad.
const enrolled = new Date(now.getFullYear(), now.getMonth() - 1, 1, 12).toISOString();

const makePlayer = (n: number) => ({
  id: `p${n}`, full_name: `Deportista ${n}`, document_id: String(n), guardian_name: "", guardian_phone: "",
  category: { id: "c", name: "Sub-14", fee: FEE }, status: "confirmed", created_at: enrolled,
});

let total = 0;
let failingPage = 0;
let cap = 500;

/** Pagina como el backend: nunca más de `cap` por respuesta. */
const mockApi = () =>
  vi.mocked(api.get).mockImplementation(async (url, config) => {
    if (url !== "/players/") return { data: { results: [], next: null } };
    const { page, page_size } = config!.params as { page: number; page_size: number };
    if (page === failingPage) throw new Error("500");
    const size = Math.min(page_size, cap);
    const all = Array.from({ length: total }, (_, i) => makePlayer(i + 1));
    return { data: { results: all.slice((page - 1) * size, page * size), next: page * size < total ? "x" : null } };
  });

beforeEach(() => {
  vi.clearAllMocks();
  failingPage = 0;
  cap = 500;
  mockApi();
});

const kpi = (label: string) => screen.getByText(label).nextSibling;

describe("Pagos con muchos deportistas", () => {
  it.each([[101, 100], [230, 100], [230, 500]])("cuenta, lista y notifica a los %i con páginas de %i", async (count, pageCap) => {
    total = count;
    cap = pageCap;
    vi.mocked(api.post).mockResolvedValue({ data: { total: count, queued: count, skipped: 0, failed: 0 } });
    render(<Payments />);

    await waitFor(() => expect(kpi("Deportistas en mora")).toHaveTextContent(`${count} / ${count}`), { timeout: 10000 });
    expect(kpi(`Sin matrícula ${now.getFullYear()}`)).toHaveTextContent(String(count));
    const params = vi.mocked(api.get).mock.calls.filter(([url]) => url === "/players/").map(([, c]) => c?.params as { status: string });
    expect(params.every((p) => p.status === "confirmed")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Notificar mensualidades" }));
    const dialog = screen.getByRole("dialog");
    await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: /Enviar/ })));
    const [url, body] = vi.mocked(api.post).mock.calls[0] as [string, { recipients: { player_id: string }[] }];
    expect(url).toBe("/payments/notify/");
    expect(new Set(body.recipients.map((r) => r.player_id)).size).toBe(count);

    // getByText y no por rol: recorrer 230 filas por accesibilidad es muy lento.
    fireEvent.change(screen.getByPlaceholderText("Buscar deportista o acudiente..."), { target: { value: `Deportista ${count}` } });
    expect(screen.getByText(`Deportista ${count}`)).toBeInTheDocument();
    expect(screen.queryByText("Deportista 1")).not.toBeInTheDocument();
  }, 30000);

  it("si falla la segunda página no muestra cifras a medias y permite reintentar", async () => {
    total = 150;
    cap = 100;
    failingPage = 2;
    render(<Payments />);

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudieron cargar todos los datos");
    expect(screen.queryByText("Deportistas en mora")).not.toBeInTheDocument();
    expect(screen.queryByText("Deportista 1")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registrar pago" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cobro personalizado" })).toBeDisabled();

    failingPage = 0;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(kpi("Deportistas en mora")).toHaveTextContent("150 / 150"), { timeout: 10000 });
  }, 30000);

  it("si fallan los pagos no marca a todos en mora", async () => {
    total = 5;
    const withPlayers = vi.mocked(api.get).getMockImplementation()!;
    vi.mocked(api.get).mockImplementation(async (url, config) => {
      if (url === "/payments/") throw new Error("500");
      return withPlayers(url, config);
    });
    render(<Payments />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Notificar mensualidades" })).not.toBeInTheDocument();
  });
});

describe("Aviso de mora por tipo", () => {
  const YEAR = String(now.getFullYear());
  let seq = 0;
  /** Los cobros más nuevos van después: `seq` ordena `created_at` */
  const charge = (n: number, type: string, status: string, pesos: number, extra = {}) => ({
    id: `c${++seq}`, player: makePlayer(n), type, status, concept: type, period: type === "enrollment" ? YEAR : "",
    amount: pesos, amount_in_cents: pesos * 100, reference: `R${seq}`, wompi_id: "", status_display: status,
    notes: "", months: [], method: "wompi", paid_at: null, recorded_by: null,
    created_at: new Date(2020, 0, 1, 0, seq).toISOString(), ...extra,
  });

  /** `debtors`: cuántos de los primeros deportistas deben mensualidades (a los demás aún no les vence) */
  const show = async (debtors: number, charges: ReturnType<typeof charge>[], count = 4) => {
    // Primera mensualidad aún sin vencer
    const notDueYet = new Date(Date.now() + 2 * 86400000).toISOString();
    vi.mocked(api.get).mockImplementation(async (url) => ({
      data: {
        next: null,
        results: url === "/players/"
          ? Array.from({ length: count }, (_, i) => ({ ...makePlayer(i + 1), created_at: i < debtors ? enrolled : notDueYet }))
          : [...charges].reverse(),
      },
    }));
    render(<Payments />);
    await screen.findByText("Deportistas en mora");
  };

  const notice = () => screen.queryByRole("region", { name: "Deuda en mora" });
  const blocks = () => within(notice()!).getAllByRole("listitem").map((li) => li.textContent);

  it("sin deuda no hay aviso", async () => {
    await show(0, [
      charge(1, "enrollment", "approved", 250000), charge(2, "enrollment", "voided", 250000),
      charge(3, "custom", "approved", 80000), charge(3, "custom", "voided", 80000),
      charge(4, "premium", "pending", 29900), charge(4, "premium", "declined", 29900),
    ]);
    expect(notice()).toBeNull();
    expect(kpi("Saldo en mora")).toHaveTextContent("$0");
    expect(kpi("Deportistas en mora")).toHaveTextContent("0 / 4");
  });

  it("solo mensualidades, en singular", async () => {
    await show(1, []);
    expect(blocks()).toEqual([expect.stringMatching(/^Mensualidades1 deportista · \$/)]);
    expect(notice()).toHaveTextContent("1 deportista en mora");
  });

  it("solo matrículas: sin cobro enviado no hay monto", async () => {
    await show(0, [charge(1, "enrollment", "pending", 250000), charge(2, "enrollment", "declined", 200000)]);
    expect(blocks()).toEqual(["Matrículas2 deportistas · $450.000Notificar"]);
    expect(kpi(`Sin matrícula ${YEAR}`)).toHaveTextContent("4");
  });

  it("solo personalizados: suma cada cobro y cuenta al deportista una vez", async () => {
    await show(0, [charge(1, "custom", "pending", 80000), charge(1, "custom", "error", 20000)]);
    expect(blocks()).toEqual(["Personalizados1 deportista · $100.000Notificar"]);
  });

  it("con los tres tipos, el total y las tarjetas coinciden y nadie se cuenta dos veces", async () => {
    await show(1, [
      charge(1, "enrollment", "pending", 250000), charge(1, "custom", "pending", 80000), charge(2, "custom", "pending", 50000),
    ]);
    expect(blocks()).toHaveLength(3);
    expect(notice()).toHaveTextContent("2 deportistas en mora");
    expect(kpi("Deportistas en mora")).toHaveTextContent("2 / 4");
    const total = kpi("Saldo en mora")!.textContent!;
    expect(notice()).toHaveTextContent(`Total: ${total}`);
    const monthly = Number(blocks()[0]!.match(/\$([\d.]+)/)![1].replace(/\./g, ""));
    expect(Number(total.replace(/\D/g, ""))).toBe(monthly + 380000);
    // El estado de Membresías sigue siendo solo de mensualidades
    expect(screen.getAllByText("En mora")).toHaveLength(1);
  });

  it("un reintento no se cobra dos veces y lo pagado no se debe", async () => {
    await show(0, [
      // rechazado y reemplazado por uno nuevo pendiente
      charge(1, "enrollment", "declined", 250000), charge(1, "enrollment", "pending", 250000),
      // rechazado y luego pagado
      charge(2, "enrollment", "declined", 250000), charge(2, "enrollment", "approved", 250000),
      // el reintento anula el personalizado anterior
      charge(3, "custom", "voided", 80000), charge(3, "custom", "pending", 80000),
      // rechazado y después anulado
      charge(4, "enrollment", "declined", 250000), charge(4, "enrollment", "voided", 250000),
    ]);
    expect(blocks()).toEqual([
      "Matrículas1 deportista · $250.000Notificar", "Personalizados1 deportista · $80.000Notificar",
    ]);
  });

  it("cada tipo abre su pestaña", async () => {
    await show(0, [charge(1, "custom", "pending", 80000)]);
    fireEvent.click(within(notice()!).getByRole("button", { name: /^Personalizados/ }));
    expect(screen.getByRole("heading", { name: "Cobros personalizados" })).toBeInTheDocument();
  });

  it("avisa solo tras confirmar, por cobro existente y sin los que están en proceso", async () => {
    const [ok, busy, failed] = [
      charge(1, "enrollment", "pending", 250000), charge(2, "enrollment", "pending", 250000, { wompi_id: "t" }),
      charge(3, "enrollment", "declined", 250000, { wompi_id: "t" }),
    ];
    await show(0, [ok, busy, failed]);
    vi.mocked(api.post).mockResolvedValue({ data: { notified: true } });
    fireEvent.click(screen.getByRole("button", { name: "Notificar matrículas" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("2 deportistas recibirán");
    expect(dialog).toHaveTextContent("1 cobro tiene un pago en línea en proceso");
    expect(api.post).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Enviar avisos" })));
    expect(vi.mocked(api.post).mock.calls.map(([url]) => url).sort())
      .toEqual([ok, failed].map((c) => `/payments/${c.id}/notify/`).sort());
  });
});

describe("Exportar", () => {
  const exported = () => vi.mocked(downloadExcelReport).mock.calls[0][0];

  it("exporta las filas filtradas con las columnas de siempre y avisa mientras genera", async () => {
    total = 12;
    let finish = () => {};
    vi.mocked(downloadExcelReport).mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    render(<Payments />);
    await screen.findByText("Deportistas en mora");
    fireEvent.change(screen.getByPlaceholderText("Buscar deportista o acudiente..."), { target: { value: "Deportista 12" } });
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    expect(screen.getByRole("button", { name: "Exportar" })).toBeDisabled();

    const { columns, rows, filters } = exported();
    expect(columns.map((c) => c.header)).toEqual([
      "Deportista", "Documento", "Categoría", "Acudiente", "Teléfono", "Mensualidad",
      `Matrícula ${now.getFullYear()}`, "Estado", "Meses mora", "Saldo",
    ]);
    expect(rows).toHaveLength(1);
    const months = rows[0][8] as number;
    expect(months).toBeGreaterThan(0);
    expect(rows[0]).toEqual(["Deportista 12", "12", "Sub-14", "", "", FEE, "Pendiente", "En mora", months, months * FEE]);
    expect(filters).toEqual(["Búsqueda “Deportista 12”"]);

    await act(async () => finish());
    expect(screen.getByRole("button", { name: "Exportar" })).toBeEnabled();
    expect(toast.success).toHaveBeenCalledWith("Archivo exportado");
  });

  it("avisa si falla y deja reintentar", async () => {
    total = 1;
    vi.mocked(downloadExcelReport).mockRejectedValue(new Error("sin red"));
    render(<Payments />);
    await screen.findByText("Deportistas en mora");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Exportar" })));
    expect(toast.error).toHaveBeenCalledWith("No se pudo exportar el archivo", expect.anything());
    expect(screen.getByRole("button", { name: "Exportar" })).toBeEnabled();
  });
});
