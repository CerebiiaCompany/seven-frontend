import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AxiosRequestConfig } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { PlayerVideos } from "./PlayerVideos";

vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
// Las tarjetas cuentan como visibles desde el principio.
vi.stubGlobal("IntersectionObserver", class {
  constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() { this.callback([{ isIntersecting: true }]); }
  disconnect() {}
});

const URL_LIST = "/players/p1/videos/";
const video = (fields = {}) => ({
  id: "v1", title: "prueba", video: "https://api.test/v1", uploaded_by_name: "Carla", can_delete: true, created_at: "2026-12-01T15:00:00Z", ...fields,
});
const file = (name = "prueba.mp4", size = 10) => {
  const f = new File(["x"], name, { type: "video/mp4" });
  Object.defineProperty(f, "size", { value: size });
  return f;
};
const choose = (...files: File[]) => fireEvent.change(screen.getByLabelText("Archivos de video"), { target: { files } });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.mocked(api.get).mockResolvedValue({ data: [] });
  vi.mocked(api.post).mockResolvedValue({});
});

describe("Galería de videos del perfil", () => {
  it("envía el archivo al servidor y muestra lo que este guardó, no una copia del navegador", async () => {
    render(<PlayerVideos playerId="p1" />);
    await screen.findByText("Arrastra videos aquí o haz clic");
    vi.mocked(api.get).mockResolvedValue({ data: [video()] });
    choose(file());

    const play = await screen.findByRole("button", { name: "Reproducir prueba" });
    const [url, body, config] = vi.mocked(api.post).mock.calls[0];
    expect(url).toBe(URL_LIST);
    expect((body as FormData).get("video")).toBeInstanceOf(File);
    expect(config).toMatchObject({ timeout: 0 });
    expect(localStorage).toHaveLength(0);
    expect(play.closest("li")!.querySelector("video")!.getAttribute("src")).toMatch(/^https:/);
  });

  it("muestra el avance y permite cancelar", async () => {
    let config: AxiosRequestConfig;
    vi.mocked(api.post).mockImplementation((_u, _d, c) => {
      config = c!;
      return new Promise((_, reject) => c!.signal!.addEventListener!("abort", () => reject(new Error("abort"))));
    });
    render(<PlayerVideos playerId="p1" />);
    await screen.findByText("Arrastra videos aquí o haz clic");
    choose(file("a.mp4", 100), file("b.mp4", 100));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    act(() => config.onUploadProgress!({ loaded: 40, total: 100, bytes: 0, lengthComputable: true }));
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
    expect(screen.getByRole("button", { name: "Subir videos" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar subida" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Subida cancelada" }));
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it.each([
    [file("nota.pdf"), /solo se permiten/],
    [file("vacio.mp4", 0), /vacío/],
    [file("enorme.mp4", 501 * 1024 * 1024), /500 MB/],
  ])("rechaza archivos no válidos sin enviarlos", async (invalid, reason) => {
    render(<PlayerVideos playerId="p1" />);
    await screen.findByText("Arrastra videos aquí o haz clic");
    choose(invalid);
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(reason), variant: "destructive" })));
    expect(api.post).not.toHaveBeenCalled();
  });

  it("si la subida falla lo dice y no agrega ninguna tarjeta", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("red"));
    render(<PlayerVideos playerId="p1" />);
    await screen.findByText("Arrastra videos aquí o haz clic");
    choose(file());
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/No se subió prueba.mp4/) })));
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("si no se puede leer la miniatura queda el ícono", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [video()] });
    render(<PlayerVideos playerId="p1" />);
    const card = (await screen.findByRole("button", { name: "Reproducir prueba" })).closest("li")!;
    fireEvent.error(card.querySelector("video")!);
    expect(card.querySelector("video")).toBeNull();
    expect(card.querySelector(".lucide-file-video")).toBeInTheDocument();
    expect(card.querySelector(".lucide-play")).toBeInTheDocument();
  });

  it("si el video no carga muestra un error y Reintentar pide una URL nueva", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [video()] });
    render(<PlayerVideos playerId="p1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Reproducir prueba" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Cargando video…")).toBeInTheDocument();
    expect(dialog.querySelector("video")).toHaveAttribute("controlslist", "nodownload");

    fireEvent.error(dialog.querySelector("video")!);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("No se pudo reproducir el video");
    vi.mocked(api.get).mockResolvedValue({ data: [video({ video: "https://api.test/v2" })] });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(dialog.querySelector("video")).toHaveAttribute("src", "https://api.test/v2"));
  });

  it("solo quien puede eliminar ve el botón", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [video({ can_delete: false })] });
    render(<PlayerVideos playerId="p1" />);
    await screen.findByRole("button", { name: "Reproducir prueba" });
    expect(screen.queryByRole("button", { name: "Eliminar prueba" })).not.toBeInTheDocument();
  });
});
