import { act, render, screen } from "@testing-library/react";
import type { AxiosAdapter } from "axios";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api, { TOKEN_KEYS, clearSession, saveSession } from "@/lib/api";
import { findCachedPlayer, playerCacheWriter } from "@/lib/playerCache";
import { queryClient } from "@/lib/queryClient";
import PlayerProfile from "@/pages/PlayerProfile";
import Players, { type Player } from "@/pages/Players";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" } }) }));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/player/PlayerPerformanceCharts", () => ({ PlayerPerformanceCharts: () => null }));
vi.mock("@/components/PlayerMethodologyResults", () => ({ PlayerMethodologyResults: () => null }));
vi.mock("@/components/player/PlayerObservations", () => ({ PlayerObservations: () => null }));
vi.mock("@/components/player/PlayerHistory", () => ({ PlayerHistory: () => null }));
vi.mock("@/components/player/PlayerVideos", () => ({ PlayerVideos: () => null }));

const row = {
  id: "p1", slug: "leo-prueba", full_name: "Leo Prueba", email: "leo@example.com", photo: null, phone_number: "300",
  birth_date: "2012-01-01", city: "Cali", status: "confirmed", position: "Defensa", category: null, group: null,
  created_at: "2026-01-01T00:00:00Z",
};
const player = { id: "p1", slug: "leo-prueba", name: "Leo Prueba" } as Player;

/** Respuestas del servidor: la ficha queda pendiente hasta que se resuelva a mano. */
let detail: Promise<number>;
let answerDetail: (status: number) => void;
const adapter: AxiosAdapter = async (config) => {
  const ok = (data: unknown) => ({ data, status: 200, statusText: "", headers: {}, config });
  if (config.url === "/players/leo-prueba/") {
    const status = await detail;
    if (status !== 200) throw Object.assign(new Error(), { isAxiosError: true, config, response: { status, data: {} } });
    return ok({ ...row, height_cm: 160 });
  }
  if (config.url === "/players/") return ok({ count: 1, next: null, previous: null, results: [row] });
  return ok([]);
};
const open = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <Link to="/players/leo-prueba">Abrir ficha</Link>
    <Routes>
      <Route path="/players" element={<Players />} />
      <Route path="/players/:id" element={<PlayerProfile />} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  localStorage.clear();
  clearSession();
  detail = new Promise((resolve) => { answerDetail = resolve; });
  api.defaults.adapter = adapter;
});

const endings: [string, () => void][] = [
  ["cerrar sesión", clearSession],
  ["entrar con otra cuenta", () => saveSession("a", "r", { id: "u2" })],
];

describe.each(endings)("al %s", (_, end) => {
  it("se borran los deportistas de la memoria, del navegador y de las consultas", () => {
    localStorage.setItem("sf_players", JSON.stringify([player]));
    playerCacheWriter()([player]);
    queryClient.setQueryData(["finance"], { total: 1 });
    end();
    expect(findCachedPlayer("leo-prueba")).toBeNull();
    expect(localStorage.getItem("sf_players")).toBeNull();
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it("una respuesta que llega tarde no los vuelve a guardar", () => {
    const remember = playerCacheWriter();
    end();
    remember([player]);
    expect(findCachedPlayer("leo-prueba")).toBeNull();
  });
});

it("cerrar sesión conserva las preferencias", () => {
  localStorage.setItem("sf_birthday_seen", "2026-12-28");
  localStorage.setItem(TOKEN_KEYS.access, "a");
  clearSession();
  expect({ ...localStorage }).toEqual({ sf_birthday_seen: "2026-12-28" });
});

it("el listado no deja datos en el navegador y la ficha se abre al instante", async () => {
  open("/players");
  await screen.findAllByText("Leo Prueba");
  expect(JSON.stringify({ ...localStorage })).not.toContain("Leo");
  act(() => screen.getByText("Abrir ficha").click());
  expect(screen.getByRole("heading", { name: "Leo Prueba" })).toBeInTheDocument();
  answerDetail(200);
  expect(await screen.findByText("1,60 m")).toBeInTheDocument();
  expect(JSON.stringify({ ...localStorage })).not.toContain("Leo");
});

it("la ficha no muestra lo que dejó otra sesión antes de que responda el servidor", async () => {
  playerCacheWriter()([player]);
  localStorage.setItem("sf_players", JSON.stringify([player]));
  clearSession();
  localStorage.setItem("sf_players", JSON.stringify([player]));
  open("/players/leo-prueba");
  expect(screen.queryByText("Leo Prueba")).not.toBeInTheDocument();
  answerDetail(403);
  expect(await screen.findByText(/no tienes permiso/)).toBeInTheDocument();
  expect(screen.queryByText("Leo Prueba")).not.toBeInTheDocument();
});

it("si el servidor niega la ficha, se quita la tarjeta guardada", async () => {
  playerCacheWriter()([player]);
  open("/players/leo-prueba");
  expect(screen.getByRole("heading", { name: "Leo Prueba" })).toBeInTheDocument();
  answerDetail(403);
  expect(await screen.findByText(/no tienes permiso/)).toBeInTheDocument();
  expect(screen.queryByText("Leo Prueba")).not.toBeInTheDocument();
  expect(findCachedPlayer("leo-prueba")).toBeNull();
});
