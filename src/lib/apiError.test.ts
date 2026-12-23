import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import { apiErrorMessage } from "@/lib/apiError";

const failure = (data: unknown) => {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("x", "ERR", config, null, { data, status: 400, statusText: "", headers: {}, config });
};

describe("apiErrorMessage", () => {
  it("lee el texto suelto de un 403 y la lista de un 400", () => {
    const forbidden = { error: { message: "no tienes esta categoría", details: { detail: "no tienes esta categoría" } } };
    expect(apiErrorMessage(failure(forbidden), "f")).toBe("No tienes esta categoría");
    expect(apiErrorMessage(failure({ error: { details: { entries: ["no pertenecen"] } } }), "f")).toBe("No pertenecen");
  });
  it("usa el texto por defecto si no hay un mensaje legible", () => {
    expect(apiErrorMessage(new Error("x"), "f")).toBe("f");
    expect(apiErrorMessage(failure({ error: { details: { entries: ["{'score': ['x']}"] } } }), "f")).toBe("f");
  });
});
