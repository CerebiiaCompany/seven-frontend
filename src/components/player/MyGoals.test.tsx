import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { MyGoals } from "./MyGoals";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));

type Goal = { id: string; label: string; current: number; total: number };
const URL = "/players/me/goals/";
const goal: Goal = { id: "g1", label: "Tiros al arco", current: 2, total: 10 };
/** Lo que tiene guardado el servidor. */
let saved: Goal[];
const failure = (status?: number, message?: string) =>
  Object.assign(new Error(), { isAxiosError: true, response: status ? { status, data: { error: { message, details: {} } } } : undefined });

const row = () => screen.getByRole("listitem");
const add = () => screen.getByRole("button", { name: "Registrar objetivo" });
const field = (name: string) => screen.getByLabelText(name);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const lastToast = () => vi.mocked(toast).mock.lastCall?.[0];
const deferred = () => {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  saved = [];
  vi.mocked(api.get).mockImplementation(async () => ({ data: [...saved] }));
  vi.mocked(api.post).mockImplementation(async (_url, body) => {
    const created = { id: `g${saved.length + 1}`, ...(body as Omit<Goal, "id">) };
    saved.push(created);
    return { data: created };
  });
  vi.mocked(api.patch).mockImplementation(async (url, body) => {
    const target = saved.find((g) => url === `${URL}${g.id}/`)!;
    Object.assign(target, body);
    return { data: { ...target } };
  });
  vi.mocked(api.delete).mockImplementation(async (url) => {
    saved = saved.filter((g) => url !== `${URL}${g.id}/`);
    return { data: null };
  });
});

it("sin objetivos invita a añadir el primero, sin datos de ejemplo", async () => {
  render(<MyGoals />);
  expect(await screen.findByText("Aún no tienes objetivos. Registra el primero.")).toBeInTheDocument();
  expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  expect(screen.getByText("Solo tú los ves.")).toBeInTheDocument();
});

it("lo que añade se guarda en el servidor y sigue ahí al recargar", async () => {
  const { unmount } = render(<MyGoals />);
  await waitFor(() => expect(add()).toBeEnabled());
  fireEvent.click(add());
  type("Objetivo", "  Tiros al arco ");
  type("Actual", "2");
  type("Meta", "10");
  press("Guardar objetivo");
  expect(await screen.findByText("2 / 10")).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith(URL, { label: "Tiros al arco", current: 2, total: 10 });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  unmount();
  render(<MyGoals />);
  expect(await screen.findByText("Tiros al arco")).toBeInTheDocument();
  expect({ ...localStorage }).toEqual({});
});

it.each([
  ["sin nombre", "  ", "0", "5"],
  ["sin meta", "Goles", "0", ""],
  ["meta en cero", "Goles", "0", "0"],
  ["meta con decimales", "Goles", "0", "2.5"],
  ["avance negativo", "Goles", "-1", "5"],
])("no envía un objetivo %s", async (_, label, current, total) => {
  render(<MyGoals />);
  await waitFor(() => expect(add()).toBeEnabled());
  fireEvent.click(add());
  type("Objetivo", label);
  type("Actual", current);
  type("Meta", total);
  press("Guardar objetivo");
  expect(screen.getByRole("alert")).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

it("actualiza el avance", async () => {
  saved = [{ ...goal }];
  render(<MyGoals />);
  fireEvent.click(await screen.findByRole("button", { name: "Actualizar avance de Tiros al arco" }));
  expect(field("Avance (meta: 10)")).toHaveValue(2);
  type("Avance (meta: 10)", "7");
  press("Guardar avance");
  expect(await screen.findByText("7 / 10")).toBeInTheDocument();
  expect(api.patch).toHaveBeenCalledWith(`${URL}g1/`, { current: 7 });
});

it("elimina con un botón siempre visible y con nombre", async () => {
  saved = [{ ...goal }];
  render(<MyGoals />);
  const button = await screen.findByRole("button", { name: "Eliminar Tiros al arco" });
  expect(button.className).not.toMatch(/opacity-0/);
  fireEvent.click(button);
  expect(await screen.findByText(/Aún no tienes objetivos/)).toBeInTheDocument();
  expect(saved).toEqual([]);
});

describe("cuando algo falla", () => {
  it.each([["sin red", undefined], ["un servidor sin esta función", 404], ["500", 500]])(
    "con %s no parece que no haya objetivos y permite reintentar", async (_, status) => {
      vi.mocked(api.get).mockRejectedValueOnce(failure(status));
      saved = [{ ...goal }];
      render(<MyGoals />);
      expect(await screen.findByText("No se pudieron cargar tus objetivos.")).toBeInTheDocument();
      expect(screen.queryByText(/Aún no tienes objetivos/)).not.toBeInTheDocument();
      expect(add()).toBeDisabled();
      press("Reintentar");
      expect(await screen.findByText("Tiros al arco")).toBeInTheDocument();
    });

  it("al añadir muestra el motivo, conserva lo escrito y no dice que se guardó", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(failure(422, "puedes tener hasta 20 objetivos"));
    render(<MyGoals />);
    await waitFor(() => expect(add()).toBeEnabled());
    fireEvent.click(add());
    type("Objetivo", "Goles");
    type("Meta", "5");
    press("Guardar objetivo");
    expect(await screen.findByRole("alert")).toHaveTextContent("Puedes tener hasta 20 objetivos");
    expect(field("Objetivo")).toHaveValue("Goles");
    expect(toast).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Guardar objetivo" })).toBeEnabled();
  });

  it("al eliminar, el objetivo sigue en la lista", async () => {
    saved = [{ ...goal }];
    vi.mocked(api.delete).mockRejectedValueOnce(failure());
    render(<MyGoals />);
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar Tiros al arco" }));
    await waitFor(() => expect(lastToast()).toMatchObject({ title: "No se pudo eliminar el objetivo", variant: "destructive" }));
    expect(within(row()).getByText("Tiros al arco")).toBeInTheDocument();
  });

  it("si ya se había eliminado desde otro dispositivo, sale de la lista", async () => {
    saved = [{ ...goal }];
    vi.mocked(api.delete).mockRejectedValueOnce(failure(404));
    render(<MyGoals />);
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar Tiros al arco" }));
    expect(await screen.findByText(/Aún no tienes objetivos/)).toBeInTheDocument();
  });
});

it("mientras guarda, los botones están desactivados y no se envía dos veces", async () => {
  saved = [{ ...goal }];
  const { promise, resolve } = deferred();
  vi.mocked(api.post).mockReturnValueOnce(promise);
  render(<MyGoals />);
  await waitFor(() => expect(add()).toBeEnabled());
  fireEvent.click(add());
  type("Objetivo", "Goles");
  type("Meta", "5");
  press("Guardar objetivo");
  press("Guardando...");
  expect(screen.getByRole("button", { name: "Guardando..." })).toBeDisabled();
  expect(api.post).toHaveBeenCalledTimes(1);
  await act(async () => resolve({ data: { id: "g2", label: "Goles", current: 0, total: 5 } }));
  expect(await screen.findByText("0 / 5")).toBeInTheDocument();

  const removal = deferred();
  vi.mocked(api.delete).mockReturnValueOnce(removal.promise);
  press("Eliminar Goles");
  expect(screen.getByRole("button", { name: "Eliminar Goles" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Eliminar Tiros al arco" })).toBeDisabled();
  await act(async () => removal.resolve({ data: null }));
  expect(screen.queryByText("Goles")).not.toBeInTheDocument();
});
