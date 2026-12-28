import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { toast } from "sonner";
import api from "@/lib/api";
import Payments from "./Payments";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
const auth = vi.hoisted(() => ({ role: "aux_admin" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: auth }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), info: vi.fn() }) }));
vi.mock("@/lib/excelReport", () => ({ downloadExcelReport: vi.fn() }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: React.ReactNode }) => (
    <select value={value} onChange={(e) => onValueChange(e.target.value)}>{children}</select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));
const mail = vi.hoisted(() => ({ available: false }));
vi.mock("@/lib/notifyChannels", () => ({ get EMAIL_AVAILABLE() { return mail.available; } }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));

const iso = (days: number) => {
  const d = new Date(Date.now() + days * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const player = (id: string, first: string) => ({
  id, full_name: `Deportista ${id}`, document_id: id, guardian_name: "Marta", guardian_phone: "300 123 4567", category: null,
  status: "confirmed", created_at: "2026-01-01T12:00:00Z",
  billing: { first_payment_date: first, enrollment_fee: 0, monthly_fee: 100000, awaiting_first_payment: false, next_enrollment: null },
  payment_standing: { paz_y_salvo: true, payment_state: first < iso(0) ? "atrasado" : "al_dia", reason: "", overdue_periods: [] },
});
// Solo la primera está vencida; a la segunda le vence en 2 días y al tercero no le vence hasta dentro de 20 días
const players = [player("a", iso(-3)), player("b", iso(2)), player("c", iso(20))];
const summary = {
  configured: true, unit_cost: 55, template: "Hola {{1}}, {{2}} debe {{3}}.",
  total_messages: 30, total_cost: 1650, paid_cost: 1000, balance: 650, month_messages: 2, month_cost: 110, in_progress: 1, sent: 29, error: 4,
};
const reminder = (id: string, extra: object) => ({
  id, created_at: "2026-12-01T15:00:00Z", player_name: `Jugador ${id}`, guardian_name: "Marta", phone: "+573001234567",
  periods: ["2026-11", "2026-12"], amount_due: 200000, message: "Hola", status_display: "entregado", group: "sent",
  error_message: "", cost: 55, sent_at: null, delivered_at: null, read_at: null, requested_by_name: "Ana", ...extra,
});
const rows = [
  reminder("1", {}),
  reminder("2", { group: "error", status_display: "error", error_message: "El número no tiene WhatsApp", cost: 0, phone: "+573110000000" }),
  reminder("3", { group: "in_progress", status_display: "en cola", cost: 0 }),
];

const settlement = (id: string, extra: object) => ({
  id, amount: 500, paid_on: "2026-12-01", reference: "TRF-9", recorded_by_name: "Ana", voided_at: null, voided_by_name: "", ...extra,
});
let settlements: object[];
let current: object;
beforeEach(() => {
  vi.clearAllMocks();
  auth.role = "aux_admin";
  mail.available = false;
  current = summary;
  settlements = [settlement("s1", {}), settlement("s2", { amount: 70, reference: "", voided_at: "2026-12-02T10:00:00Z" })];
  vi.mocked(api.get).mockImplementation(async (url) => {
    if (url === "/whatsapp/reminders/summary/") return { data: current };
    if (url === "/whatsapp/reminders/") return { data: { count: rows.length, results: rows } };
    if (url === "/whatsapp/settlements/") return { data: { results: settlements, next: null } };
    return { data: { results: url === "/players/" ? players : [], next: null } };
  });
});

const result = (extra = {}) => ({ data: { total: 3, queued: 1, failed: 0, skipped_not_due: 2, skipped_recent: 0, ...extra } });
const usage = () => screen.findByRole("region", { name: "Consumo de WhatsApp" });
const openDialog = async () => {
  render(<Payments />, { wrapper: MemoryRouter });
  await usage();
  fireEvent.click(screen.getByRole("button", { name: "Notificar" }));
  return within(screen.getByRole("dialog"));
};
const everyone = (dialog: ReturnType<typeof within>) => fireEvent.click(dialog.getByRole("button", { name: "Todos (3)" }));
const check = (dialog: ReturnType<typeof within>, name: string) => fireEvent.click(dialog.getByRole("checkbox", { name }));
const send = (dialog: ReturnType<typeof within>) => act(async () => { fireEvent.click(dialog.getByRole("button", { name: /^Enviar/ })); });
const posts = () => vi.mocked(api.post).mock.calls.map(([url]) => url);
const listCalls = () => vi.mocked(api.get).mock.calls.filter(([url]) => url === "/whatsapp/reminders/").map(([, c]) => c?.params);

it("muestra en pesos lo que se debe, el consumo, lo pagado y los estados", async () => {
  render(<Payments />, { wrapper: MemoryRouter });
  const bar = await usage();
  expect(bar).toHaveTextContent("por pagar a Cerebiia$650");
  expect(bar).toHaveTextContent(/Consumo total: \$1[.,]?650 \(30 mensajes, \$55 c\/u\) · Pagado: \$1[.,]?000/);
  expect(bar).toHaveTextContent("Este mes: $110 (2 mensajes)");
  expect(bar).toHaveTextContent("Enviados: 29");
  expect(bar).toHaveTextContent("En proceso: 1");
  expect(bar).toHaveTextContent("Con error: 4");
});

it("envía solo por WhatsApp, avisa el costo antes y actualiza el consumo", async () => {
  vi.mocked(api.post).mockResolvedValue(result());
  const dialog = await openDialog();
  everyone(dialog);
  expect(dialog.getByText("Hola {acudiente}, {deportista} debe {saldo}.")).toBeInTheDocument();
  expect(dialog.getByText("1 mensaje(s) · hasta $55")).toBeInTheDocument();
  current = { ...summary, total_messages: 31, total_cost: 1705 };
  await send(dialog);
  expect(api.post).toHaveBeenCalledExactlyOnceWith("/whatsapp/reminders/", { player_ids: ["a", "b", "c"] });
  expect(toast.success).toHaveBeenCalledWith("Recordatorios en camino", {
    description: "1 WhatsApp en proceso de envío · 2 sin mensualidades vencidas",
  });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await waitFor(async () => expect(await usage()).toHaveTextContent("31 mensajes"));
});

it("muestra cuánto y hace cuánto debe cada acudiente, y deja elegir a quién avisar", async () => {
  vi.mocked(api.post).mockResolvedValue(result({ total: 1, queued: 1, skipped_not_due: 0 }));
  players.push(player("d", iso(-100)));
  try {
    const dialog = await openDialog();
    const rows = dialog.getAllByRole("listitem");
    // De mayor a menor atraso; solo vienen marcados los que están en mora
    expect(rows.map((r) => r.textContent?.match(/Deportista \w/)?.[0])).toEqual(["Deportista d", "Deportista a", "Deportista b", "Deportista c"]);
    expect(rows[0]).toHaveTextContent(/Debe 4 mensualidades · 100 días de atraso.*\$400[.,]?000/);
    expect(rows[1]).toHaveTextContent("Debe 1 mensualidad · 3 días de atraso");
    expect(rows[2]).toHaveTextContent("Al día · la próxima vence en 2 días");
    expect(rows[3]).toHaveTextContent("No debe mensualidades");
    expect(rows.map((r) => (within(r).getByRole("checkbox") as HTMLInputElement).checked)).toEqual([true, true, false, false]);

    fireEvent.click(dialog.getByRole("button", { name: "Ninguno" }));
    expect(dialog.getByRole("button", { name: "Enviar" })).toBeDisabled();
    fireEvent.click(dialog.getByRole("button", { name: "Más de 60 días (1)" }));
    expect(dialog.getByText("1 de 4 seleccionado(s)")).toBeInTheDocument();
    fireEvent.click(within(rows[1]).getByRole("checkbox"));
    fireEvent.click(within(rows[0]).getByRole("checkbox"));
    expect(dialog.getByRole("button", { name: "Enviar 1 WhatsApp · $55" })).toBeEnabled();
    await send(dialog);
    expect(api.post).toHaveBeenCalledExactlyOnceWith("/whatsapp/reminders/", { player_ids: ["a"] });
  } finally {
    players.pop();
  }
});

it("muestra a qué número llega y avisa si no sirve para WhatsApp", async () => {
  players.push({ ...player("d", iso(-10)), guardian_phone: "602 555 1234" });
  try {
    const dialog = await openDialog();
    const [invalid, valid] = dialog.getAllByRole("listitem");
    expect(invalid).toHaveTextContent("Sin celular válido");
    expect(valid).toHaveTextContent("Marta");
    expect(valid).toHaveTextContent("+57 300 123 4567");
    // Los dos están en mora, pero solo a uno se le puede escribir
    expect(dialog.getByText("1 mensaje(s) · hasta $55")).toBeInTheDocument();
  } finally {
    players.pop();
  }
});

it("a los que están en mora se les avisa por WhatsApp en dos clics", async () => {
  vi.mocked(api.post).mockResolvedValue(result({ total: 1, skipped_not_due: 0 }));
  render(<Payments />, { wrapper: MemoryRouter });
  await usage();
  fireEvent.click(screen.getByRole("button", { name: "Notificar mensualidades" }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enviar 1 WhatsApp · $55" })); });
  expect(api.post).toHaveBeenCalledExactlyOnceWith("/whatsapp/reminders/", { player_ids: ["a"] });
});

it("el admin corrige el celular sin salir de la ventana", async () => {
  auth.role = "admin";
  players.push({ ...player("d", iso(-10)), guardian_phone: "" });
  try {
    const dialog = await openDialog();
    expect(dialog.getByRole("button", { name: "Enviar 1 WhatsApp · $55" })).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Corregir celular del acudiente de Deportista d" }));
    fireEvent.change(dialog.getByLabelText("Celular del acudiente"), { target: { value: "3110000000" } });
    vi.mocked(api.patch).mockRejectedValueOnce(new Error("500")).mockResolvedValueOnce({ data: { phone: "+573110000000" } });
    const save = () => act(async () => { fireEvent.click(dialog.getByRole("button", { name: "Guardar" })); });
    await save();
    expect(toast.error).toHaveBeenCalledWith("No se pudo guardar el celular", expect.anything());
    expect(dialog.getByLabelText("Celular del acudiente")).toHaveValue("3110000000");
    await save();
    expect(api.patch).toHaveBeenLastCalledWith("/whatsapp/guardian-phone/d/", { phone: "3110000000" });
    expect(dialog.getAllByRole("listitem")[0]).toHaveTextContent("+57 311 000 0000");
    expect(dialog.getByRole("button", { name: "Enviar 2 WhatsApp · $110" })).toBeInTheDocument();
  } finally {
    players.pop();
  }
});

it("no deja enviar con un celular a medio corregir", async () => {
  auth.role = "admin";
  const dialog = await openDialog();
  const edit = () => {
    fireEvent.click(dialog.getByRole("button", { name: "Corregir celular del acudiente de Deportista a" }));
    fireEvent.change(dialog.getByLabelText("Celular del acudiente"), { target: { value: "3110000000" } });
  };
  const sendButton = () => dialog.getByRole("button", { name: "Enviar 1 WhatsApp · $55" });
  edit();
  expect(sendButton()).toBeDisabled();
  expect(dialog.getByRole("alert")).toHaveTextContent("Guarda o cancela el cambio de celular antes de enviar.");
  fireEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
  expect(sendButton()).toBeEnabled();
  edit();
  vi.mocked(api.patch).mockResolvedValueOnce({ data: { phone: "+573110000000" } });
  await act(async () => { fireEvent.click(dialog.getByRole("button", { name: "Guardar" })); });
  expect(sendButton()).toBeEnabled();
  expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
});

it("el auxiliar no puede corregir celulares", async () => {
  const dialog = await openDialog();
  expect(dialog.queryByRole("button", { name: /Corregir/ })).not.toBeInTheDocument();
});

const recentNotice = (id: string, phone: string, minutesAgo: number) => {
  const sent = Date.now() - minutesAgo * 60000;
  return { player_id: id, phone, created_at: new Date(sent).toISOString(), available_at: new Date(sent + 3600000).toISOString() };
};

it("a quien ya se le avisó hace poco lo explica y no lo cuenta", async () => {
  current = { ...summary, recent: [recentNotice("a", "+573001234567", 20)] };
  const dialog = await openDialog();
  expect(dialog.getAllByRole("listitem")[0]).toHaveTextContent(/Ya se le avisó a las? .+ Podrás enviarle otro desde las? /);
  expect(dialog.getByRole("status")).toHaveTextContent("A 1 acudiente ya se le avisó hace poco");
  expect(dialog.getByRole("button", { name: "Enviar" })).toBeDisabled();
});

it("el aviso viejo o a otro número no bloquea", async () => {
  current = { ...summary, recent: [recentNotice("a", "+573001234567", 61), recentNotice("a", "+573110000000", 5)] };
  const dialog = await openDialog();
  expect(dialog.queryByText(/Ya se le avisó/)).not.toBeInTheDocument();
  expect(dialog.getByRole("button", { name: "Enviar 1 WhatsApp · $55" })).toBeEnabled();
});

it("si otra persona avisó justo antes, no lo muestra como error", async () => {
  vi.mocked(api.post).mockResolvedValue(result({ total: 1, queued: 0, skipped_not_due: 0, skipped_recent: 1 }));
  await send(await openDialog());
  expect(toast.info).toHaveBeenCalledWith("No hacía falta enviar otro WhatsApp", {
    description: "1 sin repetir: ya se le(s) avisó hace poco. No se cobró nada.",
  });
  expect(toast.error).not.toHaveBeenCalled();
});

it("selecciona de una vez a todos los que cumplen el filtro, en todas las páginas", async () => {
  const extra = Array.from({ length: 30 }, (_, i) => player(`x${i}`, iso(-3)));
  players.push(...extra);
  try {
    render(<Payments />, { wrapper: MemoryRouter });
    await usage();
    const all = () => screen.getByRole("checkbox", { name: "Seleccionar todos" });
    fireEvent.click(all());
    expect(screen.getByRole("button", { name: "Notificar (33)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Deportista a" }));
    expect(all()).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Notificar (32)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar selección" }));

    // Con un filtro, solo marca y desmarca a los que se ven en el resultado
    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Deportista a" }));
    fireEvent.change(screen.getByPlaceholderText("Buscar deportista o acudiente..."), { target: { value: "Deportista x1" } });
    fireEvent.click(all());
    expect(screen.getByRole("button", { name: "Notificar (12)" })).toBeInTheDocument();
    fireEvent.click(all());
    expect(screen.getByRole("button", { name: "Notificar (1)" })).toBeInTheDocument();
  } finally {
    players.splice(-extra.length);
  }
});

it("el correo se ve deshabilitado y nunca se envía", async () => {
  vi.mocked(api.post).mockResolvedValue(result({ total: 1, skipped_not_due: 0 }));
  const dialog = await openDialog();
  const email = dialog.getByRole("checkbox", { name: "Correo" });
  expect(email).toBeDisabled();
  expect(email).not.toBeChecked();
  expect(dialog.getByText("Correo (no disponible)")).toBeInTheDocument();
  fireEvent.click(email);
  await send(dialog);
  expect(posts()).toEqual(["/whatsapp/reminders/"]);
});

it("sin WhatsApp configurado no hay por dónde enviar", async () => {
  current = { ...summary, configured: false };
  const dialog = await openDialog();
  expect(dialog.getByRole("checkbox", { name: "Correo" })).toBeDisabled();
  expect(dialog.getByRole("checkbox", { name: "WhatsApp" })).toBeDisabled();
  expect(dialog.getByRole("button", { name: "Enviar" })).toBeDisabled();
});

it("se puede enviar solo por correo, y sin canales no deja enviar", async () => {
  mail.available = true;
  vi.mocked(api.post).mockResolvedValue({ data: { total: 3, queued: 3, skipped: 0, failed: 0 } });
  const dialog = await openDialog();
  check(dialog, "WhatsApp");
  expect(dialog.getByRole("button", { name: "Enviar" })).toBeDisabled();
  check(dialog, "Correo");
  await send(dialog);
  expect(posts()).toEqual(["/payments/notify/"]);
});

it("si falla WhatsApp, reintentar no repite el correo", async () => {
  mail.available = true;
  vi.mocked(api.post).mockImplementation(async (url) => {
    if (url === "/payments/notify/") return { data: { total: 3, queued: 3, skipped: 0, failed: 0 } };
    throw new Error("500");
  });
  const dialog = await openDialog();
  check(dialog, "Correo");
  await send(dialog);
  expect(toast.error).toHaveBeenCalledWith("No se pudieron enviar los WhatsApp", expect.anything());
  expect(dialog.getByRole("checkbox", { name: "Correo" })).not.toBeChecked();
  await send(dialog);
  expect(posts()).toEqual(["/payments/notify/", "/whatsapp/reminders/", "/whatsapp/reminders/"]);
});

it("sin configurar en el servidor, WhatsApp queda deshabilitado", async () => {
  current = { ...summary, configured: false };
  const dialog = await openDialog();
  expect(dialog.getByRole("checkbox", { name: "WhatsApp" })).toBeDisabled();
  expect(dialog.getByText(/falta configurarlo en el servidor/)).toBeInTheDocument();
});

it("la auditoría dice a qué número, en qué quedó y cuánto costó, y filtra en el servidor", async () => {
  render(<Payments />, { wrapper: MemoryRouter });
  await usage();
  fireEvent.click(screen.getByRole("button", { name: "Ver mensajes" }));
  const row = async (name: string) => (await screen.findByText(name)).closest("tr")!;
  expect(await row("Jugador 1")).toHaveTextContent(/\+573001234567.*Enviado.*entregado.*\$55/);
  expect(await row("Jugador 2")).toHaveTextContent(/\+573110000000.*Error.*El número no tiene WhatsApp.*\$0/);
  expect(await row("Jugador 3")).toHaveTextContent(/En proceso.*en cola/);

  await act(async () => { fireEvent.change(screen.getByRole("combobox"), { target: { value: "error" } }); });
  expect(listCalls().at(-1)).toEqual({ page: 1, page_size: 10, group: "error" });
  fireEvent.change(screen.getByPlaceholderText("Buscar por nombre o número..."), { target: { value: " 311 " } });
  await waitFor(() => expect(listCalls().at(-1)).toEqual({ page: 1, page_size: 10, group: "error", search: "311" }));

  vi.mocked(api.post).mockResolvedValue({ data: null });
  const before = listCalls().length;
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Actualizar estados" })); });
  expect(posts()).toEqual(["/whatsapp/reminders/sync/"]);
  expect(listCalls().length).toBeGreaterThan(before);
});

const openSettlements = async () => {
  render(<Payments />, { wrapper: MemoryRouter });
  await usage();
  fireEvent.click(screen.getByRole("button", { name: "Pagos a Cerebiia" }));
  const dialog = within(screen.getByRole("dialog"));
  await dialog.findByText("$500");
  return dialog;
};

it.each(["admin", "aux_admin"])("%s solo ve el historial de pagos a Cerebiia", async (role) => {
  auth.role = role;
  const dialog = await openSettlements();
  expect(dialog.getByText("Ref. TRF-9")).toBeInTheDocument();
  expect(dialog.getByText(/Saldo por pagar: \$650\. Los pagos los registra Cerebiia/)).toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: "Guardar pago" })).not.toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: "Anular" })).not.toBeInTheDocument();
});

it("muestra el saldo a favor si se pagó de más", async () => {
  current = { ...summary, paid_cost: 1705, balance: -55 };
  render(<Payments />, { wrapper: MemoryRouter });
  expect(await usage()).toHaveTextContent("saldo a favor con Cerebiia$55");
});
