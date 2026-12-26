import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarBrand } from "@/components/AppSidebar";
import { AuthProvider } from "@/contexts/AuthContext";
import api from "@/lib/api";
import SettingsPage from "@/pages/Settings";

vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn() },
  TOKEN_KEYS: { access: "sf_access", refresh: "sf_refresh", user: "sf_user" },
  clearSession: vi.fn(),
}));
// El menú real va dentro de DashboardLayout; aquí basta con su cabecera
vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <><SidebarBrand />{children}</>,
}));

const OLD = "https://api.test/media/club-logo/1/viejo/t/";
const NEW = "https://api.test/media/club-logo/1/nuevo/t/";
const club = {
  logo: null as string | null, name: "Club Prueba", short_name: "CP", nit: "", email: "", phone: "",
  city: "", address: "", description: "", currency: "COP", timezone: "America/Bogota",
};

const setup = async (logo: string | null, role = "admin") => {
  localStorage.setItem("sf_access", "token");
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === "/auth/me/") return { data: { id: "u1", role, full_name: "Persona", club_logo: logo } };
    if (url === "/club/settings/") return { data: { ...club, logo } };
    return { data: { results: [], count: 0 } };
  });
  return render(<AuthProvider><MemoryRouter><SettingsPage /></MemoryRouter></AuthProvider>);
};

const sidebarLogo = () => screen.getByRole("img", { name: "Soccer Future Data" });
const clubLogo = () => screen.findByRole("img", { name: "Escudo del club" });
const choose = (container: HTMLElement, file: File) =>
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
const png = () => new File(["x"], "logo.png", { type: "image/png" });

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:vista-previa");
  URL.revokeObjectURL = vi.fn();
});

describe("logo del club", () => {
  it.each(["admin", "aux_admin", "coach", "psychologist", "player"])("el menú lateral lo muestra al rol %s", async (role) => {
    localStorage.setItem("sf_access", "token");
    vi.mocked(api.get).mockResolvedValue({ data: { id: "u1", role, club_logo: OLD } });
    render(<AuthProvider><SidebarBrand /></AuthProvider>);
    await waitFor(() => expect(sidebarLogo()).toHaveAttribute("src", OLD));
  });

  it("al subirlo cambia en el menú y en la sección Club sin recargar ni perder lo escrito", async () => {
    vi.mocked(api.put).mockResolvedValue({ data: { ...club, logo: NEW } });
    const { container } = await setup(OLD);
    expect(await clubLogo()).toHaveAttribute("src", OLD);
    fireEvent.change(screen.getByDisplayValue("Club Prueba"), { target: { value: "Nombre sin guardar" } });

    choose(container, png());

    await waitFor(() => expect(sidebarLogo()).toHaveAttribute("src", NEW));
    await waitFor(async () => expect(await clubLogo()).toHaveAttribute("src", NEW));
    expect(screen.getByDisplayValue("Nombre sin guardar")).toBeInTheDocument();
    expect(vi.mocked(api.put).mock.calls.map(([url]) => url)).toEqual(["/club/settings/logo/"]);
  });

  it("si el servidor lo rechaza muestra el motivo y vuelve al logo guardado", async () => {
    vi.mocked(api.put).mockRejectedValue(new AxiosError("x", "400", undefined, undefined, {
      status: 400, data: { error: { message: "datos inválidos", details: { logo: ["el archivo no es una imagen válida"] } } },
    } as AxiosResponse));
    const { container } = await setup(OLD);
    await clubLogo();
    choose(container, png());
    expect(await screen.findByRole("alert")).toHaveTextContent("El archivo no es una imagen válida");
    expect(await clubLogo()).toHaveAttribute("src", OLD);
    expect(sidebarLogo()).toHaveAttribute("src", OLD);
  });

  it.each([
    ["SVG", new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }), /Usa PNG, JPG o WEBP/],
    ["más de 5 MB", new File([new Uint8Array(5 * 1024 * 1024 + 1)], "logo.png", { type: "image/png" }), /5 MB/],
  ])("no envía un archivo %s", async (_, file, message) => {
    const { container } = await setup(null);
    await clubLogo();
    choose(container, file);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(api.put).not.toHaveBeenCalled();
  });

  it("sin logo, o si no carga, se ve el icono por defecto", async () => {
    const { unmount } = await setup(null);
    expect(await clubLogo()).toHaveAttribute("src", "/icon.png");
    expect(sidebarLogo()).toHaveAttribute("src", "/icon.png");
    unmount();

    await setup(OLD);
    fireEvent.error(await clubLogo());
    await waitFor(() => expect(sidebarLogo()).toHaveAttribute("src", OLD));
    fireEvent.error(sidebarLogo());
    expect(await clubLogo()).toHaveAttribute("src", "/icon.png");
    expect(sidebarLogo()).toHaveAttribute("src", "/icon.png");
  });

  it("no recorta los logos que no son cuadrados y avisa de que se guarda al elegirlo", async () => {
    await setup(OLD);
    expect(await clubLogo()).toHaveClass("object-contain");
    expect(sidebarLogo()).toHaveClass("object-contain");
    expect(screen.getByText(/se guarda al elegir el archivo/i)).toBeInTheDocument();
  });
});
