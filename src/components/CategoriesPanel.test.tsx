import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import { CategoriesPanel } from "./CategoriesPanel";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));

const row = (name: string) => ({ id: name, name, age_range: "", fee: 0, groups: [] });
const rejected = () => {
  const config = { headers: new AxiosHeaders() };
  const message = "ya existe una categoría con este nombre";
  const data = { error: { code: "validation_error", message, details: { name: message } } };
  return new AxiosError("x", "ERR", config, null, { data, status: 400, statusText: "", headers: {}, config });
};
const open = async (...names: string[]) => {
  vi.mocked(api.get).mockResolvedValue({ data: names.map(row) });
  render(<CategoriesPanel />);
  await waitFor(() => expect(screen.queryByText("Cargando categorías...")).not.toBeInTheDocument());
};
const add = () => fireEvent.click(screen.getByRole("button", { name: "Añadir categoría" }));

beforeEach(() => { vi.clearAllMocks(); });

it.each([
  [[], "Nueva categoría"],
  [["Nueva categoría"], "Nueva categoría 2"],
  [["nueva categoría", "Nueva categoría 2"], "Nueva categoría 3"],
])("con %j propone «%s»", async (names, expected) => {
  vi.mocked(api.post).mockResolvedValue({ data: row(expected) });
  await open(...names);
  add();
  expect(await screen.findByDisplayValue(expected)).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith("/categories/", { name: expected, age_range: "", fee: 0, groups: [] });
});

it("muestra el motivo del backend al crear y al guardar", async () => {
  const shown = { title: "Ya existe una categoría con este nombre", variant: "destructive" };
  vi.mocked(api.post).mockRejectedValue(rejected());
  vi.mocked(api.put).mockRejectedValue(rejected());
  await open("Sub-15");
  add();
  await waitFor(() => expect(toast).toHaveBeenCalledWith(shown));

  vi.mocked(toast).mockClear();
  fireEvent.blur(screen.getByDisplayValue("Sub-15"));
  await waitFor(() => expect(toast).toHaveBeenCalledWith(shown));
});
