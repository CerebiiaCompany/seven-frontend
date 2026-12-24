import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import MethodologyExercises from "./MethodologyExercises";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
// Un <select> nativo: jsdom tarda decenas de segundos en abrir el de Radix.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, disabled, children }: {
    value: string; onValueChange?: (v: string) => void; disabled?: boolean; children: React.ReactNode;
  }) => (
    <select value={value} disabled={disabled} onChange={(e) => onValueChange?.(e.target.value)}>
      <option value="" />{children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role } }) }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

let role: string;
type Params = Record<string, string | number | undefined>;
const catalog = [
  { id: "c15", name: "Sub-15", groups: [{ id: "g-a", name: "Grupo A" }, { id: "g-b", name: "Grupo B" }] },
  { id: "c17", name: "Sub-17", groups: [] },
  { id: "c19", name: "Sub-19", groups: [] },
];
const player = (n: number, prefix = "Deportista") => ({ id: `${prefix}-${n}`, full_name: `${prefix} ${String(n).padStart(2, "0")}`, photo: null });
const squad = Array.from({ length: 45 }, (_, i) => player(i + 1));
squad[44].full_name = "Zoé Ñáñez";

/** Como la API: 20 por página si no se pide otro tamaño. */
const paged = (rows: unknown[], { page = 1, page_size = 20 }: Params, max = 500) => {
  const size = Math.min(Number(page_size), max);
  const end = Number(page) * size;
  return { data: { results: rows.slice(end - size, end), next: end < rows.length ? "next" : null } };
};

let players: (params: Params) => unknown;
let scores: (url: string) => unknown;

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

beforeEach(() => {
  vi.clearAllMocks();
  role = "coach";
  players = (params) => paged(squad, params);
  scores = () => ({ data: { norms: { mean: 7, sd: 1, count: 45 }, players: {} } });
  vi.mocked(api.get).mockImplementation(async (url, config) => {
    if (url === "/categories/") return { data: catalog };
    if (url === "/coaches/me/categories/") return { data: [{ category_id: "c15", group_id: "g-a" }, { category_id: "c17", group_id: null }] };
    if (url === "/exercises/") return { data: ["Pase", "Remate"].map((name) => ({ id: name, name, description: "", intensity: "media", duration_minutes: 10, players: "10" })) };
    if (url === "/players/") return players(config?.params as Params);
    return scores(url);
  });
  vi.mocked(api.post).mockResolvedValue({ data: [] });
});

const choose = (index: number, option: string) => {
  const select = screen.getAllByRole<HTMLSelectElement>("combobox")[index];
  const options = [...select.options].filter((o) => o.value);
  fireEvent.change(select, { target: { value: options.find((o) => o.text === option)?.value } });
  return options.map((o) => o.text);
};
const enter = (category = "Sub-17", group?: string) => {
  choose(0, category);
  if (group) choose(1, group);
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
};
const start = async (methodology = "tecnica") => {
  render(
    <MemoryRouter initialEntries={[`/coaches/methodologies/${methodology}`]}>
      <Routes><Route path="/coaches/methodologies/:category" element={<MethodologyExercises />} /></Routes>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.getAllByRole("combobox")[0]).toBeEnabled());
};
const rate = async (index = 0) => {
  fireEvent.click((await screen.findAllByRole("button", { name: "Calificar" }))[index]);
  return screen.findByRole("dialog");
};
const openDialog = async () => {
  await start();
  enter();
  await rate();
  await screen.findByText("Deportista 01");
};
const scoreInputs = () => document.querySelectorAll('input[type="number"]');
const score = (name: string) => screen.getByText(name, { selector: "p" }).closest(".border")?.querySelector("input") as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(score(name), { target: { value } });
const search = (value: string) => fireEvent.change(screen.getByLabelText("Buscar deportista"), { target: { value } });
const save = () => fireEvent.click(screen.getByText("Guardar calificaciones"));
const sent = () => (vi.mocked(api.post).mock.calls[0][1] as { entries: unknown[] }).entries;

it("muestra a los 45 deportistas y guarda la nota del último", async () => {
  await openDialog();
  expect(scoreInputs()).toHaveLength(45);
  type("Zoé Ñáñez", "9");
  save();
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/exercises/Pase/rate/", {
    category_id: "c17", group_id: null, entries: [{ player_id: "Deportista-45", score: 9 }],
  }));
});

it("sigue avanzando si el servidor entrega páginas más cortas", async () => {
  players = (params) => paged(squad, params, 20);
  await openDialog();
  expect(scoreInputs()).toHaveLength(45);
});

it("buscar no pierde lo escrito y también guarda las filas ocultas", async () => {
  await openDialog();
  type("Deportista 01", "6");
  search("zoe nanez");
  expect(scoreInputs()).toHaveLength(1);
  type("Zoé Ñáñez", "9");
  save();
  await waitFor(() => expect(api.post).toHaveBeenCalled());
  expect(sent()).toEqual([{ player_id: "Deportista-1", score: 6 }, { player_id: "Deportista-45", score: 9 }]);
});

it("una nota inválida oculta por la búsqueda se señala, no se envía y se muestra", async () => {
  await openDialog();
  type("Deportista 01", "11");
  search("zoe");
  type("Zoé Ñáñez", "9");
  expect(screen.getByRole("alert")).toHaveTextContent("Deportista 01");
  save();
  expect(api.post).not.toHaveBeenCalled();
  expect(score("Deportista 01")).toHaveFocus();
  expect(score("Zoé Ñáñez").value).toBe("9");
});

it("no envía notas de quien ya no está en la lista", async () => {
  scores = () => ({ data: { norms: null, players: { "Deportista-2": { score: 7 }, retirado: { score: 5 } } } });
  await openDialog();
  save();
  await waitFor(() => expect(api.post).toHaveBeenCalled());
  expect(sent()).toEqual([{ player_id: "Deportista-2", score: 7 }]);
});

it("el entrenador sigue limitado a sus categorías y grupos", async () => {
  await start();
  expect(choose(0, "Sub-15")).toEqual(["Sub-15", "Sub-17"]);
  expect(choose(1, "Grupo A")).toEqual(["Grupo A"]);
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  await rate();
  const calls = vi.mocked(api.get).mock.calls.filter(([url]) => url === "/players/");
  expect(calls).toHaveLength(1);
  expect(calls[0][1]?.params).toMatchObject({ status: "confirmed", category: "Sub-15", group: "g-a" });
});

it("si falla una página avisa, no muestra una lista a medias y permite reintentar", async () => {
  players = (params) => {
    if (params.page === 2) throw new Error("500");
    return paged(squad, params, 20);
  };
  await start();
  enter();
  expect(await screen.findByRole("alert")).toHaveTextContent("No se pudieron cargar");
  expect(screen.queryByRole("button", { name: "Calificar" })).toBeNull();
  players = (params) => paged(squad, params);
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await rate();
  expect(await screen.findByText("Zoé Ñáñez")).toBeInTheDocument();
});

it("una respuesta tardía de otra categoría no reemplaza la lista actual", async () => {
  let late: () => void = () => {};
  players = (params) => params.category === "Sub-15"
    ? new Promise((resolve) => { late = () => resolve(paged([player(1, "Ajeno")], params)); })
    : paged(squad, params);
  await start();
  enter("Sub-15", "Grupo A");
  fireEvent.click(screen.getByRole("button", { name: "Cambiar" }));
  enter("Sub-17");
  await rate();
  await screen.findByText("Deportista 01");
  await act(async () => late());
  expect(screen.queryByText("Ajeno 01")).toBeNull();
  expect(screen.getByText("Deportista 01")).toBeInTheDocument();
});

it("las notas tardías de otro ejercicio no reemplazan las actuales", async () => {
  let late: () => void = () => {};
  const withScore = (value: number) => ({ data: { norms: null, players: { "Deportista-1": { score: value } } } });
  scores = (url) => url.includes("Pase") ? new Promise((resolve) => { late = () => resolve(withScore(2)); }) : withScore(8);
  await start();
  enter();
  fireEvent.keyDown(await rate(0), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await rate(1);
  await screen.findByText("Deportista 01");
  await act(async () => late());
  expect(score("Deportista 01").value).toBe("8");
});

it("si fallan las notas existentes lo dice en vez de mostrar el formulario vacío", async () => {
  scores = () => Promise.reject(new Error("500"));
  await start();
  enter();
  const dialog = await rate();
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("No se pudieron cargar las calificaciones existentes");
  expect(scoreInputs()).toHaveLength(0);
});

it("el psicólogo puede elegir a los 45 deportistas", async () => {
  role = "psychologist";
  scores = (url) => ({ data: url === "/psychological-tests/" ? { total: 0, players: {} } : { player: { id: "x" }, tests: [] } });
  await start("psicologico");
  enter();
  const options = (await screen.findByText("Zoé Ñáñez")).closest("select")?.options;
  expect([...(options ?? [])].filter((o) => o.value)).toHaveLength(45);
});
