import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { outOfRange, outOfRangeDetail, type OutOfRangePlayer } from "@/lib/categoryAge";
import { clearPlayerData, playerCacheWriter } from "@/lib/playerCache";
import Payments from "@/pages/Payments";
import PlayerProfile from "@/pages/PlayerProfile";
import Players, { type Player } from "@/pages/Players";
import { CategoryAgeNotice } from "./CategoryAgeNotice";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), patch: vi.fn(), put: vi.fn() } }));
const auth = vi.hoisted(() => ({ role: "admin" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: auth }) }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/player/PlayerPerformanceCharts", () => ({ PlayerPerformanceCharts: () => null }));
vi.mock("@/components/PlayerMethodologyResults", () => ({ PlayerMethodologyResults: () => null }));
vi.mock("@/components/player/PlayerObservations", () => ({ PlayerObservations: () => null }));
vi.mock("@/components/player/PlayerHistory", () => ({ PlayerHistory: () => null }));
vi.mock("@/components/player/PlayerVideos", () => ({ PlayerVideos: () => null }));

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
vi.mock("@/components/CheckboxFilter", () => ({
  CheckboxFilter: ({ options, onChange }: { options: { value: string; label: string }[]; onChange: (v: string[]) => void }) =>
    options.map((o) => <button key={o.value} onClick={() => onChange([o.value])}>{`Filtrar ${o.label}`}</button>),
}));

const categories = [
  { id: "c15", name: "Sub-15", age_range: "14 15", groups: [{ id: "g15", name: "A" }] },
  { id: "c17", name: "Sub-17", age_range: "16 17", groups: [{ id: "g17", name: "A" }, { id: "g17b", name: "B" }] },
  { id: "c20", name: "Sub-20", age_range: "18-20", groups: [] },
];
const row = (n: number, alert: object | null = null) => ({
  id: `p${n}`, slug: `jugador-${n}`, full_name: `Jugador ${n}`, email: "", photo: null, phone_number: "", document_id: String(n),
  birth_date: "2012-01-01", guardian_name: "", guardian_phone: "", city: "", status: "confirmed", position: "Defensa",
  category: { id: "c15", name: "Sub-15" }, group: { id: "g15", name: "A" }, created_at: "2026-01-01T00:00:00Z",
  payment_standing: { paz_y_salvo: true, payment_state: "al_dia", reason: "", overdue_periods: [] }, billing: null,
  category_age_alert: alert as { age: number; range_label: string; suggested_category_id: string | null } | null,
});
const alert = { age: 17, range_label: "14 a 15 años", suggested_category_id: "c17" };
let rows: ReturnType<typeof row>[];
/** El backend responde lo que acaba de guardar. */
const moved = (n: number) => ({ ...row(n), category: { id: "c17", name: "Sub-17" }, group: { id: "g17b", name: "B" } });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  clearPlayerData();
  auth.role = "admin";
  rows = [row(1), row(2, alert)];
  vi.mocked(api.get).mockImplementation(async (url, config) => {
    if (url === "/whatsapp/reminders/summary/") throw new Error("sin WhatsApp");
    if (url === "/categories/") return { data: categories };
    if (url === "/players/categories/") return { data: ["Sub-15", "Sub-17"] };
    const detail = rows.find((r) => url === `/players/${r.slug}/`);
    if (detail) return { data: detail };
    if (url !== "/players/") return { data: { results: [], next: null } };
    const { category } = config!.params as { category?: string };
    return { data: { results: rows.filter((r) => !category || r.category.name === category), next: null } };
  });
  vi.mocked(api.put).mockImplementation(async () => {
    rows[1] = moved(2);
    return { data: rows[1] };
  });
});

const notice = () => screen.queryByRole("region", { name: "Edad fuera de rango" });
const openPage = (page: React.ReactNode, url = "/players") =>
  render(<MemoryRouter initialEntries={[url]}><Routes><Route path="/players/:id" element={page} /><Route path="*" element={page} /></Routes></MemoryRouter>);

const openDialog = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Cambiar de categoría a Jugador 2" }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByRole("option", { name: "Sub-17 (16 17)" });
  const [category, group] = within(dialog).getAllByRole("combobox") as HTMLSelectElement[];
  return { dialog, category, group, save: within(dialog).getByRole("button", { name: "Guardar" }) };
};
const changeTo17B = async () => {
  const { category, group, save } = await openDialog();
  await waitFor(() => expect(category.value).toBe("c17")); // la sugerida ya viene elegida
  expect(save).toBeDisabled(); // tiene dos grupos: falta elegir
  fireEvent.change(group, { target: { value: "g17b" } });
  fireEvent.click(save);
  await waitFor(() => expect(notice()).not.toBeInTheDocument());
  expect(api.put).toHaveBeenCalledWith("/players/p2/category/", { category_id: "c17", group_id: "g17b" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(toast).toHaveBeenCalledWith({ title: "Categoría cambiada" });
};

describe("Deportistas", () => {
  it.each(["admin", "coach"])("el rol %s ve quién está fuera de rango y lo cambia", async (role) => {
    auth.role = role;
    openPage(<Players />);
    expect(await screen.findByText("1 deportista fuera del rango de edad de su categoría")).toBeInTheDocument();
    expect(within(notice()!).getByText("17 años · Sub-15 A (14 a 15 años)")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getAllByText("Fuera de rango: 14 a 15 años")).toHaveLength(1);
    await changeTo17B();
    expect(screen.getByText("Sub-17 B")).toBeInTheDocument();
    expect(screen.queryByText(/^Fuera de rango/)).not.toBeInTheDocument();
  });

  it("no hay aviso si el backend no lo envía", async () => {
    rows = [row(1)];
    openPage(<Players />);
    await screen.findByText("Jugador 1");
    expect(notice()).not.toBeInTheDocument();
  });

  it("con un filtro de categoría, quien se cambia a otra sale de la lista", async () => {
    openPage(<Players />);
    fireEvent.click(await screen.findByRole("button", { name: "Filtrar Sub-15" }));
    await waitFor(() => expect(vi.mocked(api.get).mock.lastCall![1]?.params).toMatchObject({ category: "Sub-15" }));
    await changeTo17B();
    expect(within(screen.getByRole("table")).queryByText("Jugador 2")).not.toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("Jugador 1")).toBeInTheDocument();
  });

  it("no guarda a los deportistas en el navegador", async () => {
    openPage(<Players />);
    await screen.findByText(/fuera del rango de edad/);
    expect(JSON.stringify({ ...localStorage })).not.toContain("Jugador");
  });
});

it("la ficha muestra el aviso y se actualiza al cambiar", async () => {
  openPage(<PlayerProfile />, "/players/jugador-2");
  expect(await screen.findByText("Fuera del rango de edad de su categoría")).toBeInTheDocument();
  expect(within(notice()!).getByText("17 años · Sub-15 A (14 a 15 años)")).toBeInTheDocument();
  expect(within(notice()!).queryByText("Jugador 2")).not.toBeInTheDocument();
  await changeTo17B();
  expect(screen.getByText("Sub-17 B — Defensa")).toBeInTheDocument();
});

describe("Pagos", () => {
  it("el auxiliar, que no entra a Deportistas, lo ve y lo cambia allí", async () => {
    auth.role = "aux_admin";
    openPage(<Payments />, "/payments");
    await changeTo17B();
  });

  it("el administrador no lo ve repetido", async () => {
    openPage(<Payments />, "/payments");
    await screen.findAllByText("Jugador 2");
    expect(notice()).not.toBeInTheDocument();
  });
});

describe("Cerrar el aviso", () => {
  const close = async () => fireEvent.click(await screen.findByRole("button", { name: "Cerrar aviso" }));
  const openApp = (url: string) => render(
    <MemoryRouter initialEntries={[url]}>
      <Link to="/otra">Salir</Link><Link to="/players">Entrar</Link><Link to="/players/jugador-1">Ficha 1</Link>
      <Routes>
        <Route path="/players" element={<Players />} />
        <Route path="/players/:id" element={<PlayerProfile />} />
        <Route path="/otra" element={null} />
      </Routes>
    </MemoryRouter>,
  );

  it("no vuelve al filtrar, pero sí al entrar de nuevo", async () => {
    openApp("/players");
    await close();
    expect(notice()).not.toBeInTheDocument();
    expect(screen.getByText("Fuera de rango: 14 a 15 años")).toBeInTheDocument(); // la fila lo sigue indicando
    fireEvent.click(screen.getByRole("button", { name: "Filtrar Sub-15" }));
    await waitFor(() => expect(vi.mocked(api.get).mock.lastCall![1]?.params).toMatchObject({ category: "Sub-15" }));
    await screen.findByText("Jugador 2");
    expect(notice()).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Salir"));
    fireEvent.click(screen.getByText("Entrar"));
    expect(await screen.findByRole("region", { name: "Edad fuera de rango" })).toBeInTheDocument();
  });

  it("sale de nuevo en la ficha de otro deportista", async () => {
    rows = [row(1, alert), row(2, alert)];
    // Con ambos en caché, la ficha no se desmonta al pasar de uno a otro.
    playerCacheWriter()(rows.map((r) => ({ id: r.id, slug: r.slug, name: r.full_name }) as Player));
    openApp("/players/jugador-2");
    await close();
    expect(notice()).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Ficha 1"));
    expect(await screen.findByRole("button", { name: "Cambiar de categoría a Jugador 1" })).toBeInTheDocument();
  });

  it("en el móvil empieza plegado, y filtrar o cambiar a alguien no lo pliega ni despliega", async () => {
    rows = [row(1, alert), row(2, alert)];
    openApp("/players");
    // jsdom no aplica el CSS: plegada, la lista solo se ve desde `sm`.
    const toggle = async () => within(await screen.findByRole("region", { name: "Edad fuera de rango" })).findByRole("button", { name: /fuera del rango/ });
    const list = () => within(notice()!).getByRole("list");
    expect(await toggle()).toHaveAttribute("aria-expanded", "false");
    expect(await toggle()).toHaveAttribute("aria-controls", list().id);
    expect(await toggle()).toHaveTextContent("2 fuera de rango");
    expect(list()).toHaveClass("hidden", "sm:block");

    fireEvent.click(await toggle());
    expect(list()).not.toHaveClass("hidden");
    fireEvent.click(await toggle());
    expect(list()).toHaveClass("hidden");
    fireEvent.click(await toggle());

    fireEvent.click(screen.getByRole("button", { name: "Filtrar Sub-15" }));
    await waitFor(() => expect(vi.mocked(api.get).mock.lastCall![1]?.params).toMatchObject({ category: "Sub-15" }));
    await screen.findByText("Fuera de rango: 14 a 15 años", { selector: "tr:first-child *" });
    expect(list()).not.toHaveClass("hidden");

    const { group, save } = await openDialog();
    fireEvent.change(group, { target: { value: "g17b" } });
    fireEvent.click(save);
    await waitFor(() => expect(within(notice()!).getAllByRole("listitem")).toHaveLength(1));
    expect(list()).not.toHaveClass("hidden");

    fireEvent.click(screen.getByText("Salir"));
    fireEvent.click(screen.getByText("Entrar"));
    expect(await toggle()).toHaveAttribute("aria-expanded", "false");
  });

  it("cancelar el diálogo no lo cierra", async () => {
    openApp("/players");
    const { dialog } = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(notice()).toBeInTheDocument();
  });
});

describe("Diálogo", () => {
  const people = (n: number, extra: object = {}) =>
    Array.from({ length: n }, (_, i) => outOfRange(row(i + 1, { ...alert, ...extra })) as OutOfRangePlayer);

  it("no ofrece la categoría actual y permite elegir otra", async () => {
    render(<CategoryAgeNotice players={people(2)} onChanged={vi.fn()} />);
    const { dialog, category, save } = await openDialog();
    expect(within(dialog).queryByRole("option", { name: /Sub-15/ })).not.toBeInTheDocument();
    fireEvent.change(category, { target: { value: "c20" } });
    fireEvent.click(save); // sin grupos
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/players/p2/category/", { category_id: "c20", group_id: null }));
  });

  it("elige también el grupo si solo hay uno, y no se borra con el aviso vacío de Radix", async () => {
    const other = outOfRange({ ...row(2, { ...alert, suggested_category_id: "c15" }), category: { id: "c20", name: "Sub-20" } })!;
    render(<CategoryAgeNotice players={[other]} onChanged={vi.fn()} />);
    const { category, group, save } = await openDialog();
    await waitFor(() => expect(group.value).toBe("g15"));
    fireEvent.change(group, { target: { value: "" } });
    fireEvent.change(category, { target: { value: "" } });
    fireEvent.click(save);
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/players/p2/category/", { category_id: "c15", group_id: "g15" }));
  });

  it("si ninguna categoría corresponde, lo dice y no elige", async () => {
    render(<CategoryAgeNotice players={people(2, { suggested_category_id: null })} onChanged={vi.fn()} />);
    const { category, save } = await openDialog();
    expect(screen.getByText("Ninguna categoría tiene un rango para su edad.")).toBeInTheDocument();
    expect(category.value).toBe("");
    expect(save).toBeDisabled();
  });

  it("un error deja abierto el diálogo", async () => {
    vi.mocked(api.put).mockRejectedValue(new Error("x"));
    const onChanged = vi.fn();
    render(<CategoryAgeNotice players={people(2, { suggested_category_id: "c20" })} onChanged={onChanged} />);
    const { category, save } = await openDialog();
    await waitFor(() => expect(category.value).toBe("c20"));
    fireEvent.click(save);
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "No se pudo cambiar la categoría", variant: "destructive" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it.each([["coach", 1], ["admin", 0]])("advierte al rol %s que puede dejar de tenerlo a cargo (%i)", async (role, count) => {
    auth.role = role;
    render(<CategoryAgeNotice players={people(2)} onChanged={vi.fn()} />);
    await openDialog();
    expect(screen.queryAllByText(/dejará de estarlo/)).toHaveLength(count);
  });

  it("dice la edad en singular", () => {
    expect(outOfRangeDetail({ ...people(1)[0], alert: { ...alert, age: 1 } })).toBe("1 año · Sub-15 A (14 a 15 años)");
  });
});
