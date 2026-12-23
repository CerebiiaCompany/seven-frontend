import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import Payments from "./Payments";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" } }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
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

    fireEvent.click(screen.getByRole("button", { name: "Notificar morosos" }));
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
    expect(screen.queryByRole("button", { name: "Notificar morosos" })).not.toBeInTheDocument();
  });
});
