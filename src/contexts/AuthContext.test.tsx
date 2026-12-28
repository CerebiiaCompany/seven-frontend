import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AuthProvider } from "@/contexts/AuthContext";
import api, { TOKEN_KEYS } from "@/lib/api";

const user = { id: "u1", role: "admin", full_name: "Ana", must_change_password: false };
const offline = Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
const failure = (status: number) => Object.assign(new Error(), { response: { status } });
const get = vi.spyOn(api, "get");
const post = vi.spyOn(api, "post");

const open = () =>
  render(
    <MemoryRouter initialEntries={["/players"]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<p>Pantalla de ingreso</p>} />
          <Route path="/players" element={<ProtectedRoute><p>Deportistas</p></ProtectedRoute>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
const token = () => localStorage.getItem(TOKEN_KEYS.access);

beforeEach(() => {
  get.mockReset();
  post.mockReset().mockResolvedValue({ data: {} });
  localStorage.setItem(TOKEN_KEYS.access, "a");
  localStorage.setItem(TOKEN_KEYS.refresh, "r");
  localStorage.setItem(TOKEN_KEYS.user, JSON.stringify(user));
});
afterEach(() => localStorage.clear());

it("sin red al abrir conserva la sesión, no muestra la pantalla protegida y permite reintentar", async () => {
  get.mockRejectedValueOnce(offline);
  open();
  expect(await screen.findByRole("heading", { name: "Sin conexión" })).toBeInTheDocument();
  expect(screen.queryByText("Deportistas")).not.toBeInTheDocument();
  expect(screen.queryByText("Pantalla de ingreso")).not.toBeInTheDocument();
  expect(token()).toBe("a");

  get.mockResolvedValue({ data: user });
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByText("Deportistas")).toBeInTheDocument();
});

it.each([500, 503, 429])("con %i dice que el servidor no responde y conserva la sesión", async (status) => {
  get.mockRejectedValue(failure(status));
  open();
  expect(await screen.findByRole("heading", { name: "El servidor no responde" })).toBeInTheDocument();
  expect(token()).toBe("a");
});

it("reintenta sola al volver la conexión, una vez a la vez", async () => {
  get.mockRejectedValueOnce(offline);
  open();
  await screen.findByRole("heading", { name: "Sin conexión" });
  let answer: (value: unknown) => void = () => {};
  get.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  act(() => { window.dispatchEvent(new Event("online")); });
  act(() => { window.dispatchEvent(new Event("online")); });
  expect(screen.getByRole("button", { name: "Reintentando..." })).toBeDisabled();
  expect(get).toHaveBeenCalledTimes(2);
  await act(async () => answer({ data: user }));
  expect(screen.getByText("Deportistas")).toBeInTheDocument();

  // Con la sesión ya confirmada, ese aviso no vuelve a consultar
  act(() => { window.dispatchEvent(new Event("online")); });
  expect(get).toHaveBeenCalledTimes(2);
});

it("si el servidor rechaza la sesión va al login", async () => {
  get.mockRejectedValue(failure(401));
  open();
  expect(await screen.findByText("Pantalla de ingreso")).toBeInTheDocument();
  expect(token()).toBeNull();
});

it("si la renovación ya borró la sesión va al login", async () => {
  get.mockImplementation(async () => {
    localStorage.clear();
    throw failure(400);
  });
  open();
  expect(await screen.findByText("Pantalla de ingreso")).toBeInTheDocument();
});

it("permite cerrar sesión sin conexión, y un reintento tardío no la revive", async () => {
  get.mockRejectedValueOnce(offline);
  post.mockRejectedValue(offline);
  open();
  await screen.findByRole("heading", { name: "Sin conexión" });
  let answer: (value: unknown) => void = () => {};
  get.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  expect(await screen.findByText("Pantalla de ingreso")).toBeInTheDocument();
  expect(token()).toBeNull();
  await act(async () => answer({ data: user }));
  await waitFor(() => expect(localStorage.getItem(TOKEN_KEYS.user)).toBeNull());
  expect(screen.getByText("Pantalla de ingreso")).toBeInTheDocument();
});
