import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import Players from "./Players";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn() } }));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));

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
  category: { id: "c", name: n % 2 ? "Sub-15" : "Sub-13" }, created_at: new Date(2026, 0, 1, 0, -n).toISOString(),
  payment_standing: { paz_y_salvo: n % 10 !== 0, reason: "" },
});

beforeEach(() => {
  localStorage.clear();
  players = Array.from({ length: 130 }, (_, i) => player(i + 1));
  vi.mocked(api.get).mockReset().mockImplementation(async (url, config) => {
    if (url === "/players/categories/") return { data: ["Sub-13", "Sub-15"] };
    const { page, page_size, category } = config!.params as { page: number; page_size: number; category?: string };
    const size = Math.min(page_size, apiPageSize);
    const rows = players.filter((p) => !category || p.category.name === category);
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
