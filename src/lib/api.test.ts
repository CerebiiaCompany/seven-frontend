import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api, { TOKEN_KEYS } from "@/lib/api";

type Reply = { status: number; data?: unknown } | "network" | "timeout";

/** Responde como el servidor: `refresh` es la renovación y el resto depende del token enviado. */
let refresh: (sent: string) => Reply | Promise<Reply>;
let requests: string[];
const location = { href: "/players" };

const adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
  const renewing = config.url?.includes("/auth/token/refresh/");
  requests.push(renewing ? "refresh" : String(config.url));
  const reply: Reply = renewing
    ? await refresh(JSON.parse(config.data).refresh)
    : { status: config.headers.Authorization === "Bearer nuevo" ? 200 : 401, data: { ok: true } };
  if (reply === "network") throw new AxiosError("Network Error", "ERR_NETWORK", config);
  if (reply === "timeout") throw new AxiosError("timeout", "ECONNABORTED", config);
  const response = { ...reply, data: reply.data ?? {}, statusText: "", headers: {}, config } as AxiosResponse;
  if (reply.status >= 400) throw new AxiosError("failed", "ERR", config, null, response);
  return response;
};

const tokens = () => [localStorage.getItem(TOKEN_KEYS.access), localStorage.getItem(TOKEN_KEYS.refresh)];

beforeEach(() => {
  requests = [];
  location.href = "/players";
  localStorage.setItem(TOKEN_KEYS.access, "vencido");
  localStorage.setItem(TOKEN_KEYS.refresh, "r1");
  vi.stubGlobal("location", location);
  api.defaults.adapter = adapter;
  axios.defaults.adapter = adapter;
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("renovación de la sesión", () => {
  it("renueva el token y repite la petición", async () => {
    refresh = () => ({ status: 200, data: { access: "nuevo", refresh: "r2" } });
    await expect(api.get("/a")).resolves.toMatchObject({ status: 200 });
    expect(tokens()).toEqual(["nuevo", "r2"]);
  });

  it.each<[string, Reply]>([
    ["sin red", "network"],
    ["tiempo agotado", "timeout"],
    ["500", { status: 500 }],
    ["503", { status: 503 }],
    ["429", { status: 429 }],
  ])("con %s conserva la sesión y no va al login", async (_, reply) => {
    refresh = () => reply;
    const results = await Promise.allSettled([api.get("/a"), api.get("/b")]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(requests.filter((r) => r === "refresh")).toHaveLength(1);
    expect(tokens()).toEqual(["vencido", "r1"]);
    expect(location.href).toBe("/players");

    // Al volver la señal, la misma sesión sigue sirviendo
    refresh = () => ({ status: 200, data: { access: "nuevo" } });
    await expect(api.get("/a")).resolves.toMatchObject({ status: 200 });
  });

  it.each([400, 401])("si el servidor rechaza la renovación (%i) cierra la sesión", async (status) => {
    refresh = () => ({ status });
    await expect(api.get("/a")).rejects.toMatchObject({ response: { status } });
    expect(tokens()).toEqual([null, null]);
    expect(location.href).toBe("/login");
  });

  it("si otra pestaña ya renovó, usa ese token en vez de cerrar la sesión", async () => {
    refresh = () => {
      localStorage.setItem(TOKEN_KEYS.access, "nuevo");
      localStorage.setItem(TOKEN_KEYS.refresh, "r2");
      return { status: 401 };
    };
    const results = await Promise.all([api.get("/a"), api.get("/b")]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(tokens()).toEqual(["nuevo", "r2"]);
    expect(location.href).toBe("/players");
  });

  it("una renovación que termina después de cerrar sesión no la revive", async () => {
    refresh = () => {
      localStorage.clear();
      return { status: 200, data: { access: "nuevo", refresh: "r2" } };
    };
    await expect(api.get("/a")).rejects.toBeTruthy();
    expect(tokens()).toEqual([null, null]);
  });
});
