import { describe, expect, it } from "vitest";
import type { AuthUser } from "@/contexts/AuthContext";
import { navSections } from "@/components/AppSidebar";
import { canAccessPath, filterNavSections, homePathFor } from "./access";

const user = (role: AuthUser["role"]) => ({ role }) as AuthUser;
const menuFor = (role: AuthUser["role"]) =>
  filterNavSections(navSections, user(role)).flatMap((s) => s.items.map((i) => i.path));

describe("acceso del jugador", () => {
  it("ve solo Contenido y Portal Futbolista, y entra por el portal", () => {
    expect(menuFor("player")).toEqual(["/family", "/content"]);
    expect(homePathFor(user("player"))).toBe("/family");
  });

  it("no abre ninguna otra ruta", () => {
    const others = navSections.flatMap((s) => s.items.map((i) => i.path))
      .filter((path) => path !== "/content" && path !== "/family");
    expect(others.filter((path) => canAccessPath(user("player"), path))).toEqual([]);
  });
});

it("el backoffice es solo de Cerebiia, y Cerebiia solo entra al backoffice", () => {
  expect(menuFor("super_admin")).toEqual(["/backoffice"]);
  expect(homePathFor(user("super_admin"))).toBe("/backoffice");
  expect(canAccessPath(user("super_admin"), "/settings")).toBe(true);
  for (const role of ["admin", "aux_admin", "coach", "psychologist", "player"] as const) {
    expect(menuFor(role)).not.toContain("/backoffice");
    expect(canAccessPath(user(role), "/backoffice")).toBe(false);
  }
});

it("Contenido sigue cerrado para entrenador y psicólogo", () => {
  expect(canAccessPath(user("coach"), "/content")).toBe(false);
  expect(canAccessPath(user("psychologist"), "/content")).toBe(false);
});
