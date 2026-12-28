import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import Forms from "./Forms";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));

const form = (n: number) => ({ id: `f${n}`, title: `Prueba ${n}`, description: "", fields: [], is_open: true, submissions_count: 0 });
let forms: ReturnType<typeof form>[] = [];
const seed = (length: number) => { forms = Array.from({ length }, (_, i) => form(i + 1)); };

beforeEach(() => {
  vi.clearAllMocks();
  // Como un backend que entrega 100 por página aunque se pidan más.
  vi.mocked(api.get).mockImplementation(async (url, config) => {
    if (url !== "/forms/") return { data: { results: [], next: null } };
    const { page } = config!.params as { page: number };
    return { data: { results: forms.slice((page - 1) * 100, page * 100), next: page * 100 < forms.length ? "x" : null } };
  });
});

const open = (url = "/forms") => render(<MemoryRouter initialEntries={[url]}><Forms /></MemoryRouter>);
/** Abre la confirmación y devuelve su botón de eliminar. */
const askToDelete = async (title: string) => {
  fireEvent.click(await screen.findByRole("button", { name: `Eliminar ${title}` }));
  return within(await screen.findByRole("alertdialog")).findByRole("button", { name: "Eliminar" });
};
const titles = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);

it("se llega a todos los formularios, con el total y el botón de crear en cada página", async () => {
  seed(105);
  open();
  await screen.findByText("Mostrando 1–12 de 105 formularios");
  expect(screen.getByRole("tab", { name: "Formularios (105)" })).toBeInTheDocument();
  expect(titles()).toEqual(forms.slice(0, 12).map((f) => f.title));
  fireEvent.click(screen.getByRole("button", { name: "Página 9" }));
  expect(titles()).toEqual(forms.slice(96).map((f) => f.title));
  expect(screen.getByRole("button", { name: "Nuevo formulario" })).toBeInTheDocument();
});

it("la actualización automática no cambia de página", async () => {
  seed(30);
  open("/forms?page=2");
  await screen.findByText("Mostrando 13–24 de 30 formularios");
  seed(31);
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  expect(await screen.findByText("Mostrando 13–24 de 31 formularios")).toBeInTheDocument();
});

it("al eliminar el único de la última página muestra la anterior", async () => {
  seed(25);
  vi.mocked(api.delete).mockResolvedValue({});
  open("/forms?page=3");
  await screen.findByText("Mostrando 25–25 de 25 formularios");
  fireEvent.click(await askToDelete("Prueba 25"));
  await screen.findByText("Mostrando 13–24 de 24 formularios");
  expect(api.delete).toHaveBeenCalledWith("/forms/f25/");
});

it("al crear uno desde otra página vuelve a la primera y lo muestra", async () => {
  seed(30);
  vi.mocked(api.post).mockResolvedValue({ data: { ...form(99), title: "Recién creado" } });
  open("/forms?page=3");
  await screen.findByText("Mostrando 25–30 de 30 formularios");
  fireEvent.click(screen.getByRole("button", { name: "Nuevo formulario" }));
  fireEvent.click(screen.getByRole("button", { name: "Crear" }));
  await screen.findByText("Mostrando 1–12 de 31 formularios");
  expect(titles()[0]).toBe("Recién creado");
});

it("antes de eliminar dice cuál es y qué pasa con el enlace y las inscripciones", async () => {
  seed(2);
  open();
  await askToDelete("Prueba 2");
  const dialog = screen.getByRole("alertdialog", { name: '¿Eliminar "Prueba 2"?' });
  expect(dialog).toHaveTextContent("El enlace público dejará de funcionar");
  expect(dialog).toHaveTextContent("Las inscripciones recibidas se conservan");
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(api.delete).not.toHaveBeenCalled();
  expect(titles()).toEqual(["Prueba 1", "Prueba 2"]);
});

it("no elimina dos veces y si falla permite reintentar", async () => {
  seed(2);
  let fail: (reason: unknown) => void = () => {};
  vi.mocked(api.delete).mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  open();
  const confirm = await askToDelete("Prueba 2");
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(api.delete).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole("button", { name: "Eliminando..." })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  await act(async () => fail(new Error()));
  expect(toast).toHaveBeenCalledWith({ title: "No se pudo eliminar el formulario", variant: "destructive" });

  vi.mocked(api.delete).mockResolvedValueOnce({});
  fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
  await waitFor(() => expect(titles()).toEqual(["Prueba 1"]));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

it("los botones de cada fila dicen a qué formulario pertenecen", async () => {
  seed(1);
  open();
  for (const name of ["Copiar link de Prueba 1", "Vista previa de Prueba 1", "Eliminar Prueba 1"])
    expect(await screen.findByRole("button", { name })).toBeInTheDocument();
});
