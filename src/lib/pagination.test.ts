import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { fetchAllPages } from "./pagination";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn() } }));

beforeEach(() => { vi.mocked(api.get).mockReset(); });

const rows = (...ids: number[]) => ids.map((id) => ({ id: String(id) }));

it("junta todas las páginas mientras haya `next`", async () => {
  vi.mocked(api.get)
    .mockResolvedValueOnce({ data: { results: rows(1, 2), next: "https://api.test/?page=2" } })
    .mockResolvedValueOnce({ data: { results: rows(3), next: null } });

  expect(await fetchAllPages("/payments/", { status: "approved" })).toEqual(rows(1, 2, 3));
  expect(vi.mocked(api.get).mock.calls.map(([, config]) => config?.params)).toEqual([
    { status: "approved", page: 1, page_size: 500 },
    { status: "approved", page: 2, page_size: 500 },
  ]);
});

it.each([
  [100, 24], // backend anterior: recorta a 100 aunque se pidan 500
  [500, 5],
])("trae los 2350 registros con un backend que entrega hasta %i por página", async (cap, requests) => {
  const all = rows(...Array.from({ length: 2350 }, (_, i) => i));
  vi.mocked(api.get).mockImplementation(async (_url, config) => {
    const { page, page_size } = config!.params as { page: number; page_size: number };
    const size = Math.min(page_size, cap);
    return { data: { results: all.slice((page - 1) * size, page * size), next: page * size < all.length ? "x" : null } };
  });
  expect(await fetchAllPages("/payments/")).toEqual(all);
  expect(api.get).toHaveBeenCalledTimes(requests);
});

it("no repite un registro que se corrió de página mientras se recorría", async () => {
  vi.mocked(api.get)
    .mockResolvedValueOnce({ data: { results: rows(3, 2), next: "x" } })
    .mockResolvedValueOnce({ data: { results: rows(2, 1), next: null } });
  expect(await fetchAllPages("/payments/")).toEqual(rows(3, 2, 1));
});

it("si falla una página intermedia no devuelve una lista a medias", async () => {
  vi.mocked(api.get)
    .mockResolvedValueOnce({ data: { results: rows(1), next: "x" } })
    .mockRejectedValueOnce(new Error("500"));
  await expect(fetchAllPages("/players/")).rejects.toThrow("500");
});
