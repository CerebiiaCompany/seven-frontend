import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import Gamification from "./Gamification";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), delete: vi.fn() } }));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));

const board = (type: string, n: number) => ({
  id: `${type}${n}`, slug: `${type}-${n}`, name: `${type} ${n}`, board_type: type, category: null, group: null,
  training_session: null, thumbnail: null, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
});

beforeEach(() => {
  vi.mocked(api.delete).mockResolvedValue({});
  // Como la API: 20 por página si no se pide otra cosa.
  vi.mocked(api.get).mockReset().mockImplementation(async (_url, config) => {
    const { board_type, page = 1, page_size = 20 } = config!.params as { board_type: string; page?: number; page_size?: number };
    const all = Array.from({ length: board_type === "game" ? 25 : 14 }, (_, i) => board(board_type, i + 1));
    return { data: { results: all.slice((page - 1) * page_size, page * page_size), next: page * page_size < all.length ? "x" : null } };
  });
});

function Editor() {
  const navigate = useNavigate();
  const { state } = useLocation();
  return <button onClick={() => navigate(state.backTo)}>Volver</button>;
}
const Url = () => <output data-testid="url">{useLocation().search}</output>;
const open = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes><Route path="/gamification" element={<Gamification />} /><Route path="/gamification/:id" element={<Editor />} /></Routes>
      <Url />
    </MemoryRouter>,
  );
const names = () => screen.queryAllByRole("button", { name: /^Abrir / }).map((b) => b.getAttribute("aria-label")!.slice(6));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("se llega a todos los juegos, con el total y el botón de crear en cada página", async () => {
  open("/gamification");
  await screen.findByText("Mostrando 1–12 de 25 juegos");
  const seen = names();
  for (const page of [2, 3]) {
    click(`Página ${page}`);
    seen.push(...names());
    expect(screen.getByRole("button", { name: "Crear" })).toBeInTheDocument();
  }
  expect(seen).toEqual(Array.from({ length: 25 }, (_, i) => `game ${i + 1}`));
  expect(screen.getByText("25 juego(s) guardado(s)")).toBeInTheDocument();
});

it("cambiar de pestaña abre la página 1 y volver del editor conserva pestaña y página", async () => {
  open("/gamification?page=3");
  await screen.findByText("Mostrando 25–25 de 25 juegos");
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Entrenamiento" }), { button: 0 });
  await screen.findByText("Mostrando 1–12 de 14 sesiones");
  expect(screen.getByTestId("url")).toHaveTextContent("?tab=training");

  click("Página 2");
  click("Abrir training 13");
  click("Volver");
  await screen.findByText("Mostrando 13–14 de 14 sesiones");
  expect(names()).toEqual(["training 13", "training 14"]);
});

it("al eliminar el único de la última página muestra la anterior", async () => {
  open("/gamification?page=3");
  await screen.findByText("Mostrando 25–25 de 25 juegos");
  click("Eliminar game 25");
  fireEvent.click(await screen.findByRole("button", { name: "Eliminar" }));
  await screen.findByText("Mostrando 13–24 de 24 juegos");
  await waitFor(() => expect(names()).toHaveLength(12));
  expect(api.delete).toHaveBeenCalledWith("/boards/game25/");
});
