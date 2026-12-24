import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import PhysicalMethodology from "./PhysicalMethodology";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" } }) }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), put: vi.fn() } }));

const category = { id: "c", name: "Sub-15", groups: [] };
/** Lo que devuelve el servidor por prueba; sin `today`, como un backend anterior. */
type Stored = { value: number; today?: boolean } | null;
let stored: Record<"vertical" | "horizontal", Stored>;

const evaluation = () => ({
  player: { id: "p", full_name: "Ana Demo" },
  groups: [{
    name: "Fuerza", weight: 100, score: 60, level: "medio", counted: true,
    metrics: (["vertical", "horizontal"] as const).map((id) => {
      const s = stored[id];
      return {
        exercise_id: id, name: `Salto ${id}`, unit: "cm", weight: 50, higher_is_better: true,
        value: s?.value ?? null, t_score: s ? 52.5 : null, percentage: s ? 60 : null,
        ...(s?.today !== undefined && { recorded_today: s.today, recorded_on: s.today ? "2026-03-10" : "2026-03-09" }),
      };
    }),
  }],
  overall: { percentage: 60, level: "medio" },
  radar: [],
});

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.get).mockImplementation(async (url) => {
    if (url === "/categories/") return { data: [category] };
    if (url === "/players/") return { data: { results: [{ id: "p", full_name: "Ana Demo", category, group: null }], next: null } };
    if (url === "/physical-tests/") return { data: { total: 2, players: {} } };
    if (url.endsWith("/norms/")) return { data: { samples: { vertical: [40, 50], horizontal: [180, 220] } } };
    return { data: evaluation() };
  });
  vi.mocked(api.put).mockImplementation(async (_url, body) => {
    (body as { entries: { exercise_id: "vertical" | "horizontal"; value: number | null }[] }).entries
      .forEach((e) => { stored[e.exercise_id] = e.value === null ? null : { value: e.value, today: true }; });
    return { data: evaluation() };
  });
});

const open = async () => {
  render(<MemoryRouter><PhysicalMethodology /></MemoryRouter>);
  await screen.findByLabelText("Salto vertical (cm)");
};
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(`Salto ${name} (cm)`);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Guardar evaluación" }));
const sentEntries = () => (vi.mocked(api.put).mock.calls[0][1] as { entries: unknown[] }).entries;

it("lo registrado hoy sale lleno y editable", async () => {
  stored = { vertical: { value: 45, today: true }, horizontal: { value: 200, today: true } };
  await open();
  expect(field("vertical").value).toBe("45");
  expect(screen.getByText("60 %")).toBeInTheDocument();
  expect(screen.queryByText(/Última evaluación/)).toBeNull();
});

it("al día siguiente abre vacío, sin puntaje engañoso y con la fecha de la última evaluación", async () => {
  stored = { vertical: { value: 45, today: false }, horizontal: { value: 200, today: false } };
  await open();
  expect(field("vertical").value).toBe("");
  expect(field("horizontal").value).toBe("");
  expect(screen.queryByText("60 %")).toBeNull();
  expect(screen.queryByText("Bajo")).toBeNull();
  expect(screen.getByText(/Última evaluación:.*0?9/)).toBeInTheDocument();
  save();
  expect(api.put).not.toHaveBeenCalled();
});

it("guardar una parte envía solo lo escrito, aunque sea el mismo número", async () => {
  stored = { vertical: { value: 45, today: false }, horizontal: { value: 200, today: false } };
  await open();
  type("vertical", "45");
  expect(screen.getByText(/conservan su último resultado/)).toBeInTheDocument();
  save();
  await waitFor(() => expect(field("vertical").value).toBe("45"));
  await waitFor(() => expect(screen.queryByText(/Última evaluación/)).toBeNull());
  expect(sentEntries()).toEqual([{ exercise_id: "vertical", value: 45 }]);
  expect(field("horizontal").value).toBe("");
});

it("borrar un valor de hoy lo envía vacío", async () => {
  stored = { vertical: { value: 45, today: true }, horizontal: { value: 200, today: true } };
  await open();
  type("vertical", "");
  save();
  await waitFor(() => expect(api.put).toHaveBeenCalled());
  expect(sentEntries()).toEqual([{ exercise_id: "vertical", value: null }]);
});

it("una página abierta de un día para otro se vacía al volver, sin perder lo escrito", async () => {
  stored = { vertical: { value: 45, today: true }, horizontal: { value: 200, today: true } };
  await open();
  type("horizontal", "210");
  stored = { vertical: { value: 45, today: false }, horizontal: { value: 200, today: false } };
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  await waitFor(() => expect(field("vertical").value).toBe(""));
  expect(field("horizontal").value).toBe("210");
});

it("guardar pasada la medianoche no vuelve a registrar los valores de ayer que siguen en pantalla", async () => {
  stored = { vertical: { value: 45, today: true }, horizontal: { value: 200, today: true } };
  await open();
  stored = { vertical: { value: 45, today: false }, horizontal: { value: 200, today: false } };
  type("horizontal", "210");
  save();
  await waitFor(() => expect(field("vertical").value).toBe(""));
  expect(sentEntries()).toEqual([{ exercise_id: "horizontal", value: 210 }]);
  expect(field("horizontal").value).toBe("210");
});

it("con un backend sin el campo nuevo se comporta como antes y no envía lo que no cambió", async () => {
  stored = { vertical: { value: 45 }, horizontal: null };
  await open();
  expect(field("vertical").value).toBe("45");
  type("horizontal", "200");
  save();
  await waitFor(() => expect(api.put).toHaveBeenCalled());
  expect(sentEntries()).toEqual([{ exercise_id: "horizontal", value: 200 }]);
});
