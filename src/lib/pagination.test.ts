import { expect, it, vi } from "vitest";
import api from "@/lib/api";
import { fetchAllPages } from "./pagination";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn() } }));

it("junta todas las páginas sin pedir más de lo que admite el backend", async () => {
  vi.mocked(api.get)
    .mockResolvedValueOnce({ data: { results: [1, 2], next: "https://api.test/?page=2" } })
    .mockResolvedValueOnce({ data: { results: [3], next: null } });

  expect(await fetchAllPages("/payments/", { status: "approved" })).toEqual([1, 2, 3]);
  expect(vi.mocked(api.get).mock.calls.map(([, config]) => config?.params)).toEqual([
    { status: "approved", page: 1, page_size: 100 },
    { status: "approved", page: 2, page_size: 100 },
  ]);
});
