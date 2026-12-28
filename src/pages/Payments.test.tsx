import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import api from "@/lib/api";
import { downloadExcelReport } from "@/lib/excelReport";
import Payments from "./Payments";

vi.mock("@/lib/notifyChannels", () => ({ EMAIL_AVAILABLE: true }));
vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" } }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/lib/excelReport", () => ({ downloadExcelReport: vi.fn() }));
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
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
// El canal de WhatsApp se prueba en Payments.whatsapp.test.tsx
vi.mock("@/lib/whatsapp", () => ({ fetchWhatsappSummary: () => Promise.reject(new Error("404")) }));

const FEE = 100000;
const now = new Date();
// Paga desde el mes pasado: debe al menos una mensualidad.
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const enrolled = iso(new Date(now.getFullYear(), now.getMonth() - 1, 1));
const YEAR = String(now.getFullYear());

/** Fecha, valores y estado como los calcula el backend; por defecto debe la matrícula de este año */
const billingOf = (first: string, extra: object = {}) => ({
  first_payment_date: first, enrollment_fee: 250000, monthly_fee: FEE, awaiting_first_payment: false,
  next_enrollment: { period: YEAR, due_date: `${YEAR}-01-01`, overdue: false, chargeable: true }, ...extra,
});
const standingOf = (state: string, reason = "") => ({
  paz_y_salvo: state === "al_dia" || state === "pendiente", payment_state: state, reason, overdue_periods: [],
});

const makePlayer = (n: number) => ({
  id: `p${n}`, full_name: `Deportista ${n}`, document_id: String(n), guardian_name: "", guardian_phone: "",
  category: { id: "c", name: "Sub-14" }, status: "confirmed", created_at: `${enrolled}T12:00:00Z`,
  billing: billingOf(enrolled, { next_enrollment: { period: enrolled.slice(0, 4), due_date: enrolled, overdue: false, chargeable: true } }),
  payment_standing: standingOf("atrasado", "En mora"),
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
    render(<Payments />, { wrapper: MemoryRouter });

    await waitFor(() => expect(kpi("Deportistas con deuda")).toHaveTextContent(`${count} / ${count}`), { timeout: 10000 });
    expect(kpi("Matrícula pendiente")).toHaveTextContent(String(count));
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
    render(<Payments />, { wrapper: MemoryRouter });

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudieron cargar todos los datos");
    expect(screen.queryByText("Deportistas con deuda")).not.toBeInTheDocument();
    expect(screen.queryByText("Deportista 1")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registrar pago" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cobro personalizado" })).toBeDisabled();

    failingPage = 0;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(kpi("Deportistas con deuda")).toHaveTextContent("150 / 150"), { timeout: 10000 });
  }, 30000);

  it("si fallan los pagos no marca a todos en mora", async () => {
    total = 5;
    const withPlayers = vi.mocked(api.get).getMockImplementation()!;
    vi.mocked(api.get).mockImplementation(async (url, config) => {
      if (url === "/payments/") throw new Error("500");
      return withPlayers(url, config);
    });
    render(<Payments />, { wrapper: MemoryRouter });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Notificar mensualidades" })).not.toBeInTheDocument();
  });
});

describe("Aviso de deuda por tipo", () => {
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
    const notDueYet = iso(new Date(Date.now() + 2 * 86400000));
    vi.mocked(api.get).mockImplementation(async (url) => ({
      data: {
        next: null,
        results: url === "/players/"
          ? Array.from({ length: count }, (_, i) => (i < debtors ? makePlayer(i + 1) : {
            ...makePlayer(i + 1), payment_standing: standingOf("al_dia"),
            billing: billingOf(notDueYet, { next_enrollment: { period: notDueYet.slice(0, 4), due_date: notDueYet, overdue: false, chargeable: true } }),
          }))
          : [...charges].reverse(),
      },
    }));
    render(<Payments />, { wrapper: MemoryRouter });
    await screen.findByText("Deportistas con deuda");
  };

  const notice = () => screen.queryByRole("region", { name: "Deuda por pagar" });
  const blocks = () => within(notice()!).getAllByRole("listitem").map((li) => li.textContent);

  it("sin deuda no hay aviso", async () => {
    await show(0, [
      charge(1, "enrollment", "approved", 250000), charge(2, "enrollment", "voided", 250000),
      charge(3, "custom", "approved", 80000), charge(3, "custom", "voided", 80000),
      charge(4, "premium", "pending", 29900), charge(4, "premium", "declined", 29900),
    ]);
    expect(notice()).toBeNull();
    expect(kpi("Saldo por pagar")).toHaveTextContent("$0");
    expect(kpi("Deportistas con deuda")).toHaveTextContent("0 / 4");
  });

  it("solo mensualidades, en singular", async () => {
    await show(1, []);
    expect(blocks()).toEqual([expect.stringMatching(/^Mensualidades1 deportista · \$/)]);
    expect(notice()).toHaveTextContent("1 deportista con deuda");
  });

  it("solo matrículas: sin cobro enviado ni vencer no hay monto", async () => {
    await show(0, [charge(1, "enrollment", "pending", 250000), charge(2, "enrollment", "declined", 200000)]);
    expect(blocks()).toEqual(["Matrículas2 deportistas · $450.000Notificar"]);
    expect(kpi("Matrícula pendiente")).toHaveTextContent("4");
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
    expect(notice()).toHaveTextContent("2 deportistas con deuda");
    expect(kpi("Deportistas con deuda")).toHaveTextContent("2 / 4");
    const total = kpi("Saldo por pagar")!.textContent!;
    expect(notice()).toHaveTextContent(`Total: ${total}`);
    const monthly = Number(blocks()[0]!.match(/\$([\d.]+)/)![1].replace(/\./g, ""));
    expect(Number(total.replace(/\D/g, ""))).toBe(monthly + 380000);
    // El estado de Membresías es el del backend: un cobro sin vencer no pone en mora
    expect(screen.getAllByText("En mora", { selector: ".inline-flex" })).toHaveLength(1);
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

describe("Estado de cada deportista", () => {
  const inDays = (days: number) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  /** Lejos de cualquier vencimiento: la próxima mensualidad es dentro de 20 días */
  const upToDate = (extra: object = {}) =>
    billingOf(inDays(20), { next_enrollment: { period: YEAR, due_date: inDays(200), overdue: false, chargeable: false }, ...extra });
  let seq = 0;
  const player = (id: string, state: string, billing: object, reason = "") =>
    ({ ...makePlayer(1), id, full_name: `Deportista ${id}`, billing, payment_standing: standingOf(state, reason) });
  const charge = (playerId: string, type: string, status = "pending", extra = {}) => ({
    id: `e${++seq}`, player: { id: playerId, full_name: `Deportista ${playerId}` }, type, status, concept: type, period: type === "enrollment" ? YEAR : "",
    amount: 1000, amount_in_cents: 100000, reference: `E${seq}`, wompi_id: "", status_display: status, notes: "", months: [],
    method: "wompi", paid_at: null, recorded_by: null, created_at: new Date(2020, 0, 1, 0, seq).toISOString(), ...extra,
  });
  const show = async (players: object[], charges: object[] = []) => {
    vi.mocked(api.get).mockImplementation(async (url) => ({ data: { next: null, results: url === "/players/" ? players : charges } }));
    render(<Payments />, { wrapper: MemoryRouter });
    await screen.findByText("Deportista A");
  };
  /** Texto de la celda Estado */
  const stateOf = (id: string) => screen.getByText(`Deportista ${id}`).closest("tr")!.children[5].textContent;
  const mora = "En mora: 1 mensualidad vencida";
  const awaiting = "Pendiente del primer pago: matrícula y mensualidad";

  it.each([
    ["nada", "al_dia", upToDate(), "", [], "Al día"],
    ["un personalizado", "al_dia", upToDate(), "", [["custom"]], "Pago pendienteDebe: personalizado"],
    ["un personalizado rechazado", "al_dia", upToDate(), "", [["custom", "declined"]], "Pago pendienteDebe: personalizado"],
    ["un personalizado en proceso", "al_dia", upToDate(), "", [["custom", "pending", { wompi_id: "t" }]], "Pago pendienteDebe: personalizado"],
    ["solo cobros pagados, anulados o Premium", "al_dia", upToDate(), "", [["custom", "approved"], ["custom", "voided"], ["premium"]], "Al día"],
    ["la matrícula enviada", "al_dia", upToDate(), "", [["enrollment"]], "Pago pendienteDebe: matrícula"],
    ["una mensualidad por vencer", "pendiente", billingOf(inDays(3), { next_enrollment: null }), "", [], "Pago pendienteDebe: mensualidad"],
    ["una renovación por vencer sin cobro enviado", "pendiente", upToDate({ next_enrollment: { period: YEAR, due_date: inDays(5), overdue: false, chargeable: true } }), "", [], "Pago pendienteDebe: matrícula"],
    ["los tres, sin repetir", "pendiente", billingOf(inDays(3), { next_enrollment: null }), "", [["enrollment"], ["custom"], ["custom"]], "Pago pendienteDebe: matrícula, mensualidad y personalizado"],
    ["mora y un personalizado", "atrasado", billingOf(enrolled, { next_enrollment: null }), mora, [["custom"]], `En mora${mora}También debe: personalizado`],
    ["solo mora", "atrasado", billingOf(enrolled, { next_enrollment: null }), mora, [], `En mora${mora}`],
    ["el primer pago y un personalizado", "por_activar", billingOf(inDays(2)), awaiting, [["enrollment"], ["custom"]], `Por activar${awaiting}También debe: personalizado`],
  ] as [string, string, object, string, [string, string?, object?][], string][])("debe %s", async (_, state, billing, reason, charges, expected) => {
    await show([player("A", state, billing, reason)], charges.map(([type, status, extra]) => charge("A", type, status, extra)));
    expect(stateOf("A")).toBe(expected);
  });

  it("filtro y Excel usan los mismos estados, y el aviso de mora no llega a quien solo tiene pagos sin vencer", async () => {
    await show([
      player("A", "al_dia", upToDate()), player("B", "al_dia", upToDate()),
      player("C", "atrasado", billingOf(enrolled, { next_enrollment: null }), mora), player("D", "por_activar", billingOf(inDays(2)), awaiting),
    ], [charge("B", "custom"), charge("C", "custom")]);
    const filter = screen.getAllByRole("combobox")[1];
    const labels = { al_dia: ["A", "Al día"], pendiente: ["B", "Pago pendiente"], mora: ["C", "En mora"], por_activar: ["D", "Por activar"] };
    for (const [value, [id, label]] of Object.entries(labels)) {
      fireEvent.change(filter, { target: { value } });
      expect(within(filter).getByRole("option", { name: label })).toHaveValue(value);
      expect(screen.getAllByText(/^Deportista [A-D]$/).map((el) => el.textContent)).toEqual([`Deportista ${id}`]);
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Exportar" })));
      const { rows, filters } = vi.mocked(downloadExcelReport).mock.lastCall![0];
      expect(rows.map((row) => [row[0], row[7]])).toEqual([[`Deportista ${id}`, label]]);
      expect(filters).toEqual([label]);
    }

    vi.mocked(api.post).mockResolvedValue({ data: { total: 1, queued: 1, skipped: 0, failed: 0 } });
    fireEvent.click(screen.getByRole("button", { name: "Notificar mensualidades" }));
    await act(async () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Enviar/ })));
    const [, body] = vi.mocked(api.post).mock.calls[0] as [string, { recipients: { player_id: string }[] }];
    expect(body.recipients.map((r) => r.player_id)).toEqual(["C"]);
  });
});

describe("Exportar", () => {
  const exported = () => vi.mocked(downloadExcelReport).mock.calls[0][0];

  it("exporta las filas filtradas con las columnas de siempre y avisa mientras genera", async () => {
    total = 12;
    let finish = () => {};
    vi.mocked(downloadExcelReport).mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    render(<Payments />, { wrapper: MemoryRouter });
    await screen.findByText("Deportistas con deuda");
    fireEvent.change(screen.getByPlaceholderText("Buscar deportista o acudiente..."), { target: { value: "Deportista 12" } });
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    expect(screen.getByRole("button", { name: "Exportar" })).toBeDisabled();

    const { columns, rows, filters } = exported();
    expect(columns.map((c) => c.header)).toEqual([
      "Deportista", "Documento", "Categoría", "Acudiente", "Teléfono", "Mensualidad",
      "Matrícula", "Estado", "Meses mora", "Saldo",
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
    render(<Payments />, { wrapper: MemoryRouter });
    await screen.findByText("Deportistas con deuda");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Exportar" })));
    expect(toast.error).toHaveBeenCalledWith("No se pudo exportar el archivo", expect.anything());
    expect(screen.getByRole("button", { name: "Exportar" })).toBeEnabled();
  });
});

describe("Paginación", { timeout: 20000 }, () => {
  const TABS = ["Membresías", "Matrículas", "Personalizados", "Premium", "Historial"];
  type Charge = ReturnType<typeof charge>;
  /** `n` mayor es más nuevo */
  const charge = (type: string, n: number, player = 1, status = "pending", paidAt: string | null = null) => ({
    id: `${type}-${n}`, player: makePlayer(player), type, status, concept: `${type} ${n}`, period: type === "enrollment" ? YEAR : "",
    amount: 1000, amount_in_cents: 100000, reference: `${type}-${n}`, wompi_id: "", status_display: status,
    notes: "", months: [], method: "wompi", paid_at: paidAt, recorded_by: null,
    created_at: new Date(2020, 0, 1, 0, n).toISOString(),
  });
  const many = (type: string, count: number) => Array.from({ length: count }, (_, i) => charge(type, i + 1));

  let players: ReturnType<typeof makePlayer>[] = [];
  let charges: Charge[] = [];

  /** Como el backend: lo más nuevo primero y nunca más de `cap` por respuesta. */
  const show = async () => {
    vi.mocked(api.get).mockImplementation(async (url, config) => {
      const all = url === "/players/" ? players : [...charges].sort((a, b) => b.created_at.localeCompare(a.created_at));
      const { page, page_size } = config!.params as { page: number; page_size: number };
      const size = Math.min(page_size, cap);
      return { data: { results: all.slice((page - 1) * size, page * size), next: page * size < all.length ? "x" : null } };
    });
    render(<Payments />, { wrapper: MemoryRouter });
    await screen.findByText("Deportistas con deuda");
  };

  // Por texto y etiqueta: con tantas filas, buscar por rol es muy lento en jsdom
  const openTab = (name: string) => fireEvent.mouseDown(screen.getByText(name, { selector: "[role=tab]" }), { button: 0 });
  const go = (n: number) => fireEvent.click(screen.getByLabelText(`Página ${n}`));
  const rows = () => [...document.querySelectorAll<HTMLElement>("tbody tr")];
  const range = () => screen.getByText(/^Mostrando/).textContent;
  const search = (value: string) =>
    fireEvent.change(screen.getByPlaceholderText("Buscar deportista o acudiente..."), { target: { value } });

  beforeEach(() => {
    players = Array.from({ length: 25 }, (_, i) => makePlayer(i + 1));
    charges = [...many("custom", 25), ...many("premium", 25)];
  });

  it.each([
    ["Membresías", "Deportista 1", "Deportista 21", "1–10 de 25 deportistas", "21–25 de 25 deportistas"],
    ["Matrículas", "Deportista 1", "Deportista 21", "1–10 de 25 deportistas", "21–25 de 25 deportistas"],
    ["Personalizados", "custom 25", "custom 5", "1–10 de 25 cobros", "21–25 de 25 cobros"],
    ["Premium", "premium 25", "premium 5", "1–10 de 25 cobros", "21–25 de 25 cobros"],
  ])("%s se recorre por páginas", async (tab, first, firstOfLast, start, end) => {
    await show();
    openTab(tab);
    expect(rows()).toHaveLength(10);
    expect(rows()[0]).toHaveTextContent(first);
    expect(range()).toBe(`Mostrando ${start}`);
    go(3);
    expect(rows()).toHaveLength(5);
    expect(rows()[0]).toHaveTextContent(firstOfLast);
    expect(range()).toBe(`Mostrando ${end}`);
  });

  it("Historial llega al cobro más antiguo aunque la API lo entregue en varias respuestas", async () => {
    cap = 100;
    players = [makePlayer(1)];
    charges = many("custom", 230);
    await show();
    openTab("Historial");
    expect(rows()[0]).toHaveTextContent("custom-230");
    go(23);
    expect(range()).toBe("Mostrando 221–230 de 230 cobros");
    expect(rows()[9]).toHaveTextContent("custom-1");
    expect(vi.mocked(api.get).mock.calls.filter(([url]) => url === "/payments/")).toHaveLength(3);
  });

  it("no hay controles si todo cabe en una página", async () => {
    players = players.slice(0, 10);
    charges = [...many("custom", 5), ...many("premium", 5)];
    await show();
    for (const tab of TABS) {
      openTab(tab);
      expect(screen.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
      expect(rows().length).toBeGreaterThan(0);
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    }
  });

  it("cada pestaña recuerda su propia página", async () => {
    await show();
    TABS.forEach((tab, i) => { openTab(tab); go((i % 3) + 1); });
    TABS.forEach((tab, i) => {
      openTab(tab);
      expect(screen.getByLabelText(`Página ${(i % 3) + 1}`)).toHaveAttribute("aria-current", "page");
    });
  });

  it("la búsqueda encuentra a quien está en otra página y vuelve a la primera, sin mover los cobros", async () => {
    await show();
    openTab("Historial");
    go(2);
    openTab("Matrículas");
    go(2);
    openTab("Membresías");
    go(3);
    search("Deportista 1");
    // 1 y 10–19
    expect(range()).toBe("Mostrando 1–10 de 11 deportistas");
    search("Deportista 18");
    expect(rows()).toHaveLength(1);
    search("");
    expect(range()).toBe("Mostrando 1–10 de 25 deportistas");
    openTab("Matrículas");
    expect(range()).toBe("Mostrando 1–10 de 25 deportistas");
    openTab("Historial");
    expect(range()).toBe("Mostrando 11–20 de 50 cobros");
  });

  it("los filtros de estado y categoría vuelven a la primera página", async () => {
    await show();
    const [category, status] = screen.getAllByRole("combobox");
    for (const [select, value] of [[status, "mora"], [category, "Sub-14"]] as const) {
      go(3);
      expect(range()).toBe("Mostrando 21–25 de 25 deportistas");
      fireEvent.change(select, { target: { value } });
      expect(range()).toBe("Mostrando 1–10 de 25 deportistas");
    }
  });

  it("tarjetas, avisos y Excel cubren todos los registros desde cualquier página", async () => {
    await show();
    const summary = () => [
      kpi("Saldo por pagar"), kpi("Deportistas con deuda"), kpi("Matrícula pendiente"), kpi("Ingresos del mes"),
      screen.getByRole("region", { name: "Deuda por pagar" }),
    ].map((el) => el!.textContent);
    const before = summary();
    expect(before[1]).toBe("25 / 25");
    expect(before[4]).toContain("Personalizados1 deportista · $25.000");

    go(3);
    expect(summary()).toEqual(before);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Exportar" })));
    openTab("Historial");
    go(5);
    expect(summary()).toEqual(before);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Exportar" })));

    const [[byPlayer], [history]] = vi.mocked(downloadExcelReport).mock.calls;
    expect(byPlayer.rows.map((row) => row[0])).toEqual(players.map((p) => p.full_name));
    expect(new Set(history.rows.map((row) => row[0])).size).toBe(50);
  });

  it("notificar desde una página avisa a todos los filtrados", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { total: 25, queued: 25, skipped: 0, failed: 0 } });
    await show();
    go(2);
    fireEvent.click(screen.getByRole("button", { name: "Notificar" }));
    await act(async () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Enviar/ })));
    const [, body] = vi.mocked(api.post).mock.calls[0];
    expect((body as { recipients: unknown[] }).recipients).toHaveLength(25);
  });

  /** Registra el pago del primer cobro visible; `after` son los cobros que devuelve la recarga */
  const payFirst = async (after: Charge[]) => {
    vi.mocked(api.post).mockImplementation(async () => {
      charges = after;
      return { data: { ...charge("custom", 1), method: "cash" } };
    });
    fireEvent.click(within(rows()[0]).getByRole("button", { name: "Registrar pago" }));
    await act(async () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Marcar como pagado" })));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  };

  it("registrar un pago conserva la página", async () => {
    await show();
    openTab("Personalizados");
    go(2);
    await payFirst(charges.map((c) => (c.id === "custom-15" ? { ...c, status: "approved", status_display: "Aprobado" } : c)));
    expect(range()).toBe("Mostrando 11–20 de 25 cobros");
    expect(rows()[0]).toHaveTextContent("Aprobado");
  });

  it("si al recargar la lista es más corta, muestra la última página que existe", async () => {
    await show();
    openTab("Personalizados");
    go(3);
    await payFirst(many("custom", 12));
    expect(range()).toBe("Mostrando 11–12 de 12 cobros");
  });
});

describe("Fecha y valores por deportista", () => {
  type TestPlayer = Omit<ReturnType<typeof makePlayer>, "billing"> & { billing: object };
  const today = iso(now);
  const unset = { first_payment_date: null, enrollment_fee: null, monthly_fee: null, awaiting_first_payment: true, next_enrollment: null };
  const first = { period: YEAR, due_date: today, overdue: false, chargeable: true };
  const player = (billing: object, state: string, reason = ""): TestPlayer =>
    ({ ...makePlayer(1), billing, payment_standing: standingOf(state, reason) });

  const show = async (initial: TestPlayer, charges: object[] = []) => {
    const server = { player: initial };
    vi.mocked(api.get).mockImplementation(async (url) => ({
      data: { next: null, results: url === "/players/" ? [server.player] : charges },
    }));
    render(<Payments />, { wrapper: MemoryRouter });
    await screen.findByText("Deportistas con deuda");
    return server;
  };
  const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("recién confirmado: se le asigna la fecha y los valores, y sigue por activar", async () => {
    const server = await show(player(unset, "por_activar", "Sin fecha de pago asignada"));
    expect(screen.getByText("Sin fecha de pago asignada")).toBeInTheDocument();
    expect(screen.getByText("Sin definir")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Notificar mensualidades" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Asignar fecha" }));
    const save = screen.getByRole("button", { name: "Guardar" });
    type("Primera fecha de pago", today);
    type("Matrícula (COP)", "$250.000");
    expect(save).toBeDisabled(); // falta la mensualidad: 0 se escribe, no se supone
    type("Mensualidad (COP)", "0180000");

    vi.mocked(api.put).mockImplementation(async () => {
      const reason = "Pendiente del primer pago: matrícula y mensualidad";
      server.player = player(billingOf(today, { monthly_fee: 180000, awaiting_first_payment: true, next_enrollment: first }), "por_activar", reason);
      return { data: {} };
    });
    await act(async () => fireEvent.click(save));
    expect(api.put).toHaveBeenCalledWith("/payments/billing/p1/", {
      first_payment_date: today, enrollment_fee: "250000", monthly_fee: "180000",
    });
    expect(await screen.findByText("Pendiente del primer pago: matrícula y mensualidad")).toBeInTheDocument();
    expect(screen.getByText("$180.000")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fecha y valores de Deportista 1" })).toBeInTheDocument();
  });

  it("avisa de los meses que quedarían en mora con la fecha elegida", async () => {
    await show(player({ ...unset, monthly_fee: 100000, enrollment_fee: 0 }, "por_activar"));
    fireEvent.click(screen.getByRole("button", { name: "Asignar fecha" }));
    type("Primera fecha de pago", iso(new Date(now.getFullYear(), now.getMonth() - 2, 1)));
    expect(screen.getByRole("status")).toHaveTextContent(/^Quedará en mora: [23] mensualidades vencidas por \$[23]00\.000/);
    type("Primera fecha de pago", today); // la que vence hoy no está en mora
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("registra la matrícula sin cobro previo y la cobra sin poder escribir otro valor", async () => {
    await show(player(billingOf(today, { next_enrollment: first }), "por_activar"));
    vi.mocked(api.post).mockResolvedValue({ data: { amount_in_cents: 25000000, method: "cash", notified: true, player: { full_name: "x" }, amount: 250000 } });
    openTab("Matrículas");
    fireEvent.click(screen.getAllByRole("button", { name: "Registrar pago" }).at(-1)!);
    expect(screen.getByRole("dialog")).toHaveTextContent("$250.000");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Marcar como pagado" })));
    expect(api.post).toHaveBeenLastCalledWith("/payments/manual/", expect.objectContaining({ player_id: "p1", enrollment: true }));

    fireEvent.click(await screen.findByRole("button", { name: "Cobrar matrícula" }));
    expect(within(screen.getByRole("dialog")).queryByRole("textbox")).not.toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Enviar notificación" })));
    expect(api.post).toHaveBeenLastCalledWith("/payments/enrollment/", { player_id: "p1" });
  });

  it("una matrícula sin valor se puede completar pero nunca cobrar", async () => {
    await show(player(billingOf(today, { enrollment_fee: null, next_enrollment: first }), "al_dia"));
    openTab("Matrículas");
    expect(screen.queryByRole("button", { name: "Cobrar matrícula" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Asignar valor" }));
    expect(screen.getByLabelText("Matrícula (COP)")).toHaveValue("");
  });

  it("la renovación vencida sin cobro enviado cuenta como deuda", async () => {
    await show(player(billingOf(today, { next_enrollment: { ...first, overdue: true } }), "atrasado", "En mora: matrícula vencida"));
    expect(screen.getByRole("region", { name: "Deuda por pagar" })).toHaveTextContent("Matrículas1 deportista · $250.000");
    expect(kpi("Saldo por pagar")).toHaveTextContent("$250.000");
  });
});
