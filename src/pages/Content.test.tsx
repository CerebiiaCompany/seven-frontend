import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import { AxiosError, AxiosHeaders, CanceledError, type AxiosRequestConfig } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import Content from "./Content";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
let role = "admin";
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role } }) }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });

const MB = 1024 * 1024;
const FILE_NAME = "partido.mp4";

const asset = (id: string, premium: boolean) => ({
  id, title: `Video ${id}`, description: "", category: "tecnica", video: null, premium,
  views: 0, uploaded_by_name: null, created_at: "2026-12-01T12:00:00Z",
});

let config: AxiosRequestConfig;
let respond: (value: unknown) => void;
let fail: (reason: unknown) => void;

const progress = (loaded: number, total?: number) =>
  act(() => config.onUploadProgress?.({ loaded, total, bytes: 0, lengthComputable: total !== undefined }));

const renderContent = () => render(<BrowserRouter><Content /></BrowserRouter>);

function submitUpload() {
  fireEvent.click(screen.getByRole("button", { name: "Subir Contenido" }));
  const file = new File(["x"], FILE_NAME, { type: "video/mp4" });
  Object.defineProperty(file, "size", { value: 10 * MB });
  fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Final" } });
  fireEvent.change(screen.getByLabelText("Archivo de video"), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("button", { name: "Subir" }));
}

async function startUpload() {
  renderContent();
  await waitFor(() => expect(screen.queryByLabelText("Cargando contenido")).not.toBeInTheDocument());
  submitUpload();
}

beforeEach(() => {
  vi.clearAllMocks();
  role = "admin";
  window.history.replaceState(null, "", "/content");
  vi.mocked(api.get).mockResolvedValue({ data: [] });
  vi.mocked(api.delete).mockResolvedValue({});
  vi.mocked(api.post).mockImplementation((_url, _data, c) => {
    config = c!;
    return new Promise((resolve, reject) => {
      respond = resolve;
      fail = reject;
      c!.signal!.addEventListener!("abort", () => reject(new CanceledError()));
    });
  });
});

describe("Contenido: subida", () => {
  it("muestra el avance, bloquea el formulario y no se cierra con Esc", async () => {
    await startUpload();
    progress(4.5 * MB, 10 * MB);

    const bar = screen.getByRole("progressbar", { name: `Subiendo ${FILE_NAME}` });
    expect(bar).toHaveAttribute("aria-valuenow", "45");
    expect(screen.getByText("4,5 MB / 10,0 MB")).toBeInTheDocument();
    expect(screen.getByLabelText("Título")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Subiendo..." })).toBeDisabled();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it("usa el tamaño del archivo si el navegador no informa el total", async () => {
    await startUpload();
    progress(5 * MB);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  });

  it("al terminar el envío procesa sin cancelar y solo anuncia el éxito con la respuesta", async () => {
    await startUpload();
    progress(10 * MB, 10 * MB);

    expect(screen.getByRole("status")).toHaveTextContent("Procesando video…");
    expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
    expect(screen.queryByRole("button", { name: "Cancelar subida" })).not.toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();

    // Reintento tras un 401: el progreso vuelve a empezar.
    progress(1 * MB, 10 * MB);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "10");

    await act(async () => respond({ data: asset("1", false) }));
    expect(toast).toHaveBeenCalledWith({ title: "Video subido correctamente" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("cancelar aborta sin error rojo y conserva el formulario", async () => {
    await startUpload();
    progress(3 * MB, 10 * MB);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancelar subida" })));

    expect(config.signal!.aborted).toBe(true);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith({ title: "Subida cancelada" });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Título")).toHaveValue("Final");

    fireEvent.click(screen.getByRole("button", { name: "Subir" }));
    expect(api.post).toHaveBeenCalledTimes(2);
  });

  it("si falla muestra el motivo del servidor, quita la barra y permite reintentar", async () => {
    await startUpload();
    const response = {
      data: { error: { message: "datos inválidos", details: { video: ["el video no puede superar 500 MB"] } } },
      status: 400, statusText: "", headers: {}, config: { headers: new AxiosHeaders() },
    };
    await act(async () => fail(new AxiosError("400", undefined, undefined, undefined, response)));

    expect(toast).toHaveBeenCalledWith({ title: "El video no puede superar 500 MB", variant: "destructive" });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Título")).toHaveValue("Final");
    expect(screen.getByRole("button", { name: "Subir" })).toBeEnabled();
  });
});

describe("Contenido: biblioteca", () => {
  it("pide confirmación antes de eliminar", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [asset("1", false)] });
    renderContent();
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar Video 1" }));
    expect(api.delete).not.toHaveBeenCalled();

    const dialog = screen.getByRole("alertdialog");
    await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar" })));
    expect(api.delete).toHaveBeenCalledWith("/content/videos/1/");
    expect(screen.queryByText("Video 1")).not.toBeInTheDocument();
  });

  it("el reproductor no ofrece descargar el video", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [{ ...asset("1", false), video: "https://api.test/v" }] });
    renderContent();
    fireEvent.click(await screen.findByRole("button", { name: "Video 1" }));

    const video = screen.getByRole("dialog").querySelector("video")!;
    expect(video).toHaveAttribute("controlslist", "nodownload");
    // `false` = el menú contextual quedó bloqueado.
    expect(fireEvent.contextMenu(video)).toBe(false);
  });

  const openPlayer = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Video 1" }));
    return screen.getByRole("dialog").querySelector("video")!;
  };

  it("cuenta una vista del jugador por apertura, y un fallo no muestra error", async () => {
    role = "player";
    vi.mocked(api.get).mockResolvedValue({ data: [{ ...asset("1", false), video: "https://api.test/v" }] });
    vi.mocked(api.post).mockRejectedValue(new Error("sin red"));
    renderContent();

    const video = await openPlayer();
    expect(api.post).not.toHaveBeenCalled();
    await act(async () => { fireEvent.playing(video); fireEvent.pause(video); fireEvent.playing(video); });
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith("/content/videos/1/view/");

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const reopened = await openPlayer();
    await act(async () => { fireEvent.playing(reopened); });
    expect(api.post).toHaveBeenCalledTimes(2);
    expect(toast).not.toHaveBeenCalled();
  });

  it.each(["admin", "aux_admin"])("la reproducción de %s no suma vistas", async (staffRole) => {
    role = staffRole;
    vi.mocked(api.get).mockResolvedValue({ data: [{ ...asset("1", false), video: "https://api.test/v" }] });
    renderContent();
    fireEvent.playing(await openPlayer());
    expect(api.post).not.toHaveBeenCalled();
  });

  it("el jugador solo consulta: sin subir, eliminar ni estadísticas", async () => {
    role = "player";
    vi.mocked(api.get).mockResolvedValue({ data: [asset("1", false)] });
    renderContent();
    expect(await screen.findByRole("button", { name: "Video 1" })).toBeInTheDocument();
    expect(screen.getByLabelText("Buscar contenido")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Subir/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Eliminar/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/vistas/i)).not.toBeInTheDocument();
  });
});

const plan = (id: string, name: string, months: number, total: number, savings: number, ends_on: string) => ({
  id, name, months, total_in_cents: total, monthly_in_cents: total / months, savings_percent: savings, ends_on,
});
const premiumStatus = (over = {}) => ({
  active: false, active_until: null, days_left: null, charge: null,
  plans: [
    plan("mensual", "Mensual", 1, 2990000, 0, "2027-01-23"),
    plan("semestral", "Semestral", 6, 14940000, 17, "2027-06-23"),
    plan("anual", "Anual", 12, 23880000, 33, "2027-12-23"),
  ],
  ...over,
});
const ACTIVE = { active: true, active_until: "2027-06-23", days_left: 180 };

describe("Contenido: Premium", () => {
  let status: ReturnType<typeof premiumStatus>;
  let videos: unknown[];
  const calls = (url: string) => vi.mocked(api.get).mock.calls.filter(([called]) => called === url).length;

  beforeEach(() => {
    role = "player";
    status = premiumStatus();
    videos = [asset("1", true)];
    vi.mocked(api.get).mockImplementation(async (url) => ({
      data: url === "/payments/me/premium/" ? status : videos,
    }));
    window.history.replaceState(null, "", "/content");
  });

  it("muestra el total y la vigencia del plan elegido, y al pagar solo envía el plan", async () => {
    const tab = { location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    vi.mocked(api.post).mockResolvedValue({ data: { checkout_url: "https://pago.test/x" } });
    renderContent();
    await screen.findByRole("button", { name: "Ver planes Premium" });
    fireEvent.click(screen.getByRole("button", { name: "Video 1" }));

    const dialog = screen.getByRole("dialog");
    expect(screen.getByRole("radio", { name: /Semestral/ })).toBeChecked();
    expect(within(dialog).getByText("Total a pagar").nextSibling).toHaveTextContent("$149.400");
    fireEvent.click(screen.getByRole("radio", { name: /Anual/ }));
    expect(within(dialog).getByText("Total a pagar").nextSibling).toHaveTextContent("$238.800");
    expect(within(dialog).getByText("Premium hasta").nextSibling).toHaveTextContent("23 de dic de 2027");
    expect(dialog).toHaveTextContent("Pago único, sin renovación automática");
    expect(dialog).not.toHaveTextContent(/wompi|cancela|soporte/i);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Pagar" })));
    expect(api.post).toHaveBeenCalledWith("/payments/me/premium-checkout/", { plan: "anual" });
    expect(tab.location.href).toBe("https://pago.test/x");
  });

  it("al volver con el pago aprobado desbloquea los videos sin volver a entrar", async () => {
    window.history.replaceState(null, "", "/content?id=txn-1");
    vi.mocked(api.post).mockImplementation(async () => {
      status = premiumStatus(ACTIVE);
      videos = [{ ...asset("1", true), video: "https://api.test/v" }];
      return { data: { status: "approved" } };
    });
    renderContent();
    expect(await screen.findByText("Premium hasta 23 de jun de 2027")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith("/payments/me/verify/", { transaction_id: "txn-1" });
    expect(window.location.search).toBe("");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Renovar" })).not.toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "Video 1" }));
    await waitFor(() => expect(document.querySelector("[role=dialog] video")).toHaveAttribute("src", "https://api.test/v"));
  });

  it.each([
    ["pending", "Tu pago está en verificación"],
    ["declined", "El pago no fue aprobado"],
  ])("al volver con el pago %s lo dice y no desbloquea", async (result, text) => {
    window.history.replaceState(null, "", "/content?id=txn-1");
    vi.mocked(api.post).mockImplementation(async () => {
      status = premiumStatus({ charge: { plan: "anual", status: result, processing: result === "pending" } });
      return { data: { status: result } };
    });
    renderContent();
    await waitFor(() => expect(screen.getByText(new RegExp(text))).toBeInTheDocument());
    fireEvent.click(await screen.findByRole("button", { name: "Video 1" }));
    const pay = screen.getByRole("button", { name: "Pagar" });
    if (result === "pending") expect(pay).toBeDisabled();
    else expect(pay).toBeEnabled();
  });

  it("ofrece renovar cerca del vencimiento", async () => {
    status = premiumStatus({ ...ACTIVE, days_left: 7 });
    renderContent();
    fireEvent.click(await screen.findByRole("button", { name: "Renovar" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("se suma desde esa fecha");
  });

  it("si vence con la página abierta, vuelve a bloquear", async () => {
    status = premiumStatus(ACTIVE);
    renderContent();
    await screen.findByText(/Premium hasta/);
    const before = calls("/content/videos/");
    status = premiumStatus();
    await act(async () => { fireEvent.focus(window); });
    expect(calls("/content/videos/")).toBe(before + 1);
    expect(screen.queryByText(/Premium hasta/)).not.toBeInTheDocument();
  });

  it.each(["admin", "aux_admin"])("%s reproduce el premium sin ver planes", async (staffRole) => {
    role = staffRole;
    videos = [{ ...asset("1", true), video: "https://api.test/v" }];
    renderContent();
    fireEvent.click(await screen.findByRole("button", { name: "Video 1" }));
    expect(screen.getByRole("dialog").querySelector("video")).toHaveAttribute("src", "https://api.test/v");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(calls("/payments/me/premium/")).toBe(0);
  });
});

describe("Contenido: paginación", () => {
  /** Más videos que una página de la API (100). Los múltiplos de 4 son premium y los pares, de táctica. */
  const library = (length: number) =>
    Array.from({ length }, (_, i) => ({
      ...asset(String(i + 1), i % 4 === 3),
      title: `Video ${String(i + 1).padStart(3, "0")}`,
      category: i % 2 ? "tactica" : "tecnica",
    }));
  const titles = () => Array.from(document.querySelectorAll("li h2"), (h) => h.textContent);
  const go = (page: number) => fireEvent.click(screen.getByRole("button", { name: `Página ${page}` }));
  const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }));

  const renderLibrary = async (length: number) => {
    vi.mocked(api.get).mockResolvedValue({ data: library(length) });
    renderContent();
    await screen.findByRole("button", { name: "Video 001" });
  };

  it.each(["admin", "player"])("como %s se llega a todos los videos, de 12 en 12", async (viewer) => {
    role = viewer;
    await renderLibrary(125);
    const seen = titles();
    expect(seen).toHaveLength(12);
    const next = screen.getByRole("button", { name: "Página siguiente" });
    for (let page = 2; page <= 11; page++) {
      fireEvent.click(next);
      seen.push(...titles());
    }
    expect(seen).toEqual(library(125).map((v) => v.title));
    expect(screen.getByText("Mostrando 121–125 de 125 videos")).toBeInTheDocument();
  });

  it("con una sola página no hay controles", async () => {
    await renderLibrary(12);
    expect(titles()).toHaveLength(12);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("los contadores y la búsqueda cubren todos los videos, y buscar vuelve a la página 1", async () => {
    await renderLibrary(125);
    expect(screen.getByText("Videos").nextSibling).toHaveTextContent("125");
    go(3);
    fireEvent.change(screen.getByLabelText("Buscar contenido"), { target: { value: "video 12" } });
    expect(titles()).toEqual([120, 121, 122, 123, 124, 125].map((n) => `Video ${n}`));
    fireEvent.change(screen.getByLabelText("Buscar contenido"), { target: { value: "" } });
    expect(titles()[0]).toBe("Video 001");
  });

  it("cada pestaña recuerda su página y cambiar de categoría las reinicia", async () => {
    await renderLibrary(125);
    go(3);
    tab("Premium");
    expect(titles()[0]).toBe("Video 004");
    go(2);
    expect(screen.getByText("Mostrando 13–24 de 31 videos")).toBeInTheDocument();
    tab("Todos");
    expect(titles()[0]).toBe("Video 025");
    tab("Premium");
    expect(titles()[0]).toBe("Video 052");

    fireEvent.click(screen.getByRole("button", { name: "Táctica" }));
    expect(titles()[0]).toBe("Video 004");
    tab("Todos");
    expect(titles()[0]).toBe("Video 002");
    expect(window.location.search).toBe("");
  });

  it("al borrar el único video de la última página pasa a la anterior", async () => {
    await renderLibrary(25);
    go(3);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar Video 025" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Eliminar" })));
    expect(titles()[0]).toBe("Video 013");
    expect(titles()).toHaveLength(12);
  });

  it("la subida sigue al cambiar de página, y al terminar se ve el video nuevo", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: library(125) });
    await startUpload();
    progress(3 * MB, 10 * MB);
    // El diálogo deja el resto inerte: `hidden` alcanza los controles de detrás.
    fireEvent.click(screen.getByRole("button", { name: "Página 2", hidden: true }));
    expect(window.location.search).toBe("?todos=2");
    expect(config.signal!.aborted).toBe(false);
    progress(5 * MB, 10 * MB);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");

    const uploaded = { ...asset("nuevo", false), title: "Final" };
    vi.mocked(api.get).mockResolvedValue({ data: [uploaded, ...library(125)] });
    await act(async () => respond({ data: uploaded }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(titles()[0]).toBe("Final");
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it("al subir con filtros que ocultarían el video nuevo, los quita", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: library(30) });
    renderContent();
    await screen.findByRole("button", { name: "Video 001" });
    tab("Premium");
    fireEvent.change(screen.getByLabelText("Buscar contenido"), { target: { value: "video 0" } });
    submitUpload();
    const uploaded = { ...asset("nuevo", false), title: "Final" };
    vi.mocked(api.get).mockResolvedValue({ data: [uploaded, ...library(30)] });
    await act(async () => respond({ data: uploaded }));
    expect(await screen.findByText("Final")).toBeInTheDocument();
  });

  it("solo monta las miniaturas de la página visible", async () => {
    await renderLibrary(125);
    expect(document.querySelectorAll("li canvas")).toHaveLength(12);
  });

  it("al volver del pago conserva la página y no repite la transacción en la URL", async () => {
    role = "player";
    window.history.replaceState(null, "", "/content?todos=2&id=txn-1");
    vi.mocked(api.get).mockImplementation(async (url) => ({ data: url === "/content/videos/" ? library(40) : null }));
    vi.mocked(api.post).mockResolvedValue({ data: { status: "pending" } });
    renderContent();
    await screen.findByRole("button", { name: "Video 013" });
    expect(window.location.search).toBe("?todos=2");
    go(3);
    expect(window.location.search).toBe("?todos=3");
  });
});
