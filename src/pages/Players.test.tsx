import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import Players from "./Players";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), patch: vi.fn() } }));
const auth = vi.hoisted(() => ({ role: "admin" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: auth }) }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));

// El Select de Radix no se abre en jsdom.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, disabled, children }: { value: string; onValueChange: (v: string) => void; disabled?: boolean; children: React.ReactNode }) => (
    <select value={value} disabled={disabled} onChange={(e) => onValueChange(e.target.value)}><option value="" />{children}</select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));

// La lista desplegable real tarda casi un minuto en jsdom.
vi.mock("@/components/CheckboxFilter", () => ({
  CheckboxFilter: ({ options, selected, onChange }: { options: { value: string; label: string }[]; selected: string[]; onChange: (v: string[]) => void }) =>
    options.map((o) => <input key={o.value} type="checkbox" aria-label={o.label} checked={selected.includes(o.value)} onChange={() => onChange([...selected, o.value])} />),
}));

/** Topes del backend: 100 en el anterior, 500 en el actual. */
let apiPageSize = 100;
let players: ReturnType<typeof player>[] = [];
const player = (n: number) => ({
  id: `p${n}`, slug: `jugador-${n}`, full_name: `Jugador ${n}`, email: `j${n}@example.com`, photo: null, phone_number: "",
  birth_date: "2012-01-01", guardian_name: "", city: "", status: "confirmed", group: null, position: "Defensa",
  category: { id: "c", name: n % 2 ? "Sub-15" : "Sub-13" } as { id: string; name: string } | null, created_at: new Date(2026, 0, 1, 0, -n).toISOString(),
  payment_standing: { paz_y_salvo: n % 10 !== 0, reason: "" },
});

beforeEach(() => {
  localStorage.clear();
  auth.role = "admin";
  vi.mocked(api.patch).mockReset();
  players = Array.from({ length: 130 }, (_, i) => player(i + 1));
  vi.mocked(api.get).mockReset().mockImplementation(async (url, config) => {
    if (url === "/players/categories/") return { data: ["Sub-13", "Sub-15"] };
    if (url === "/categories/") {
      return { data: [{ id: "c1", name: "Sub-17", groups: [{ id: "g1", name: "A" }] }, { id: "c2", name: "Libre", groups: [] }] };
    }
    const { page, page_size, category } = config!.params as { page: number; page_size: number; category?: string };
    const size = Math.min(page_size, apiPageSize);
    const rows = players.filter((p) => !category || p.category?.name === category);
    return { data: { results: rows.slice((page - 1) * size, page * size), next: page * size < rows.length ? "x" : null } };
  });
});

function Profile() {
  const navigate = useNavigate();
  const { state } = useLocation();
  return <button onClick={() => navigate(state.backTo)}>Volver</button>;
}
const Url = () => <output data-testid="url">{useLocation().search}</output>;
const open = (url = "/players") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes><Route path="/players" element={<Players />} /><Route path="/players/:id" element={<Profile />} /></Routes>
      <Url />
    </MemoryRouter>,
  );

const names = () => within(screen.getByRole("table")).queryAllByText(/^Jugador \d+$/).map((e) => Number(e.textContent!.split(" ")[1]));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByLabelText("Buscar jugador"), { target: { value } });
const filter = (option: string) => fireEvent.click(screen.getByRole("checkbox", { name: option }));

it.each([100, 500])("se llega a los 130 deportistas con una API que entrega %i por página", async (size) => {
  apiPageSize = size;
  open();
  await screen.findByText("Mostrando 1–12 de 130 deportistas");
  const seen = names();
  for (let page = 2; page <= 11; page++) {
    click("Página siguiente");
    seen.push(...names());
  }
  expect(seen).toEqual(players.map((_, i) => i + 1));
  expect(screen.getByText("Mostrando 121–130 de 130 deportistas")).toBeInTheDocument();
});

it("busca entre todos y vuelve a la página 1", async () => {
  open("/players?page=3");
  await screen.findByText("Mostrando 25–36 de 130 deportistas");
  search("jugador 12");
  expect(names()).toEqual([12, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129]);
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(screen.getByTestId("url")).toBeEmptyDOMElement();
});

it("los filtros actúan sobre todos y vuelven a la página 1", async () => {
  open("/players?page=5");
  await screen.findByText("Mostrando 49–60 de 130 deportistas");
  filter("Inactivos");
  await screen.findByText("Mostrando 1–12 de 13 deportistas");
  expect(names()[11]).toBe(120);
  click("Página 2");
  expect(names()).toEqual([130]);
  filter("Sub-13");
  await waitFor(() => expect(names()).toHaveLength(12));
  expect(vi.mocked(api.get).mock.lastCall![1]!.params).toMatchObject({ status: "confirmed", category: "Sub-13" });
});

it("ajusta la página si ahora hay menos deportistas y tolera valores inválidos", async () => {
  players = players.slice(0, 30);
  const first = open("/players?page=9");
  await screen.findByText("Mostrando 25–30 de 30 deportistas");
  first.unmount();
  open("/players?page=abc");
  await screen.findByText("Mostrando 1–12 de 30 deportistas");
});

it("al volver del perfil conserva la página", async () => {
  open();
  await screen.findByText("Mostrando 1–12 de 130 deportistas");
  click("Página 3");
  click("Ver Jugador 30");
  click("Volver");
  await waitFor(() => expect(names()[0]).toBe(25));
});

const ADD = "Añadir a categoría a Jugador 2";
const openWithoutCategory = async () => {
  players = [player(1), { ...player(2), category: null }];
  open();
  await screen.findByText("Sin categoría");
};

it("añade a una categoría a quien no tiene y actualiza la fila sin abrir la ficha", async () => {
  await openWithoutCategory();
  expect(screen.getAllByRole("button", { name: /^Añadir a categoría/ })).toHaveLength(1);
  click(ADD);
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByRole("option", { name: "Sub-17" });
  const [category] = within(dialog).getAllByRole("combobox");
  const save = within(dialog).getByRole("button", { name: "Guardar" });
  expect(save).toBeDisabled();
  fireEvent.change(category, { target: { value: "c1" } });
  expect(save).toBeDisabled(); // falta el grupo
  fireEvent.change(within(dialog).getAllByRole("combobox")[1], { target: { value: "g1" } });

  vi.mocked(api.patch).mockResolvedValue({
    data: { ...player(2), category: { id: "c1", name: "Sub-17" }, group: { id: "g1", name: "A" } },
  });
  fireEvent.click(save);

  expect(await screen.findByText("Sub-17 A")).toBeInTheDocument();
  expect(api.patch).toHaveBeenCalledWith("/players/p2/category/", { category_id: "c1", group_id: "g1" });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.queryByRole("button", { name: ADD })).not.toBeInTheDocument();
  expect(names()).toEqual([1, 2]);
});

it("una categoría sin grupos no lo exige y un error deja el diálogo abierto", async () => {
  await openWithoutCategory();
  click(ADD);
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByRole("option", { name: "Libre" });
  fireEvent.change(within(dialog).getAllByRole("combobox")[0], { target: { value: "c2" } });
  vi.mocked(api.patch).mockRejectedValue(new Error("x"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "No se pudo asignar la categoría", variant: "destructive" }));
  expect(api.patch).toHaveBeenCalledWith("/players/p2/category/", { category_id: "c2", group_id: null });
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

it.each([["coach", 1], ["psychologist", 0]])("el rol %s ve %i botones", async (role, count) => {
  auth.role = role;
  await openWithoutCategory();
  expect(screen.queryAllByRole("button", { name: /^Añadir a categoría/ })).toHaveLength(count);
});
