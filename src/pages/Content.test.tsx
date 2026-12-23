import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

async function startUpload() {
  render(<Content />);
  fireEvent.click(await screen.findByRole("button", { name: "Subir Contenido" }));
  const file = new File(["x"], FILE_NAME, { type: "video/mp4" });
  Object.defineProperty(file, "size", { value: 10 * MB });
  fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Final" } });
  fireEvent.change(screen.getByLabelText("Archivo de video"), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("button", { name: "Subir" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  role = "admin";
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
    render(<Content />);
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar Video 1" }));
    expect(api.delete).not.toHaveBeenCalled();

    const dialog = screen.getByRole("alertdialog");
    await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar" })));
    expect(api.delete).toHaveBeenCalledWith("/content/videos/1/");
    expect(screen.queryByText("Video 1")).not.toBeInTheDocument();
  });

  it("el reproductor no ofrece descargar el video", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [{ ...asset("1", false), video: "https://api.test/v" }] });
    render(<Content />);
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
    render(<Content />);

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
    render(<Content />);
    fireEvent.playing(await openPlayer());
    expect(api.post).not.toHaveBeenCalled();
  });

  it("el jugador solo consulta: sin subir, eliminar ni estadísticas", async () => {
    role = "player";
    vi.mocked(api.get).mockResolvedValue({ data: [asset("1", false)] });
    render(<Content />);
    expect(await screen.findByRole("button", { name: "Video 1" })).toBeInTheDocument();
    expect(screen.getByLabelText("Buscar contenido")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Subir/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Eliminar/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/vistas/i)).not.toBeInTheDocument();
  });

  it("un premium abre los planes con Semestral elegido y deja cambiar de plan", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [asset("1", true)] });
    render(<Content />);
    fireEvent.click(await screen.findByRole("button", { name: "Video 1" }));

    expect(screen.getByRole("radio", { name: /Semestral/ })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /Anual/ }));
    expect(screen.getByRole("radio", { name: /Anual/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Semestral/ })).not.toBeChecked();
  });
});
