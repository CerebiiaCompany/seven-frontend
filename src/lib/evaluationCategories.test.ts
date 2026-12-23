import { describe, expect, it } from "vitest";
import { categoriesInCharge, isPlayerInCharge } from "@/lib/evaluationCategories";

const A = { id: "a", name: "A" };
const B = { id: "b", name: "B" };
const sub15 = { id: "15", name: "Sub-15", groups: [A, B] };
const sub9 = { id: "9", name: "Sub-9", groups: [] };
const catalog = [sub15, sub9];

describe("categoriesInCharge", () => {
  it("sin asignaciones no devuelve categorías", () => {
    expect(categoriesInCharge([], catalog)).toEqual([]);
  });
  it("limita a los grupos asignados", () => {
    expect(categoriesInCharge([{ category_id: "15", group_id: "a" }], catalog)).toEqual([{ ...sub15, groups: [A], whole: false }]);
  });
  it("categoría completa o todos sus grupos dan lo mismo", () => {
    const whole = [{ ...sub15, whole: true }];
    expect(categoriesInCharge([{ category_id: "15", group_id: null }], catalog)).toEqual(whole);
    expect(categoriesInCharge([{ category_id: "15", group_id: "a" }, { category_id: "15", group_id: "b" }], catalog)).toEqual(whole);
  });
});

describe("isPlayerInCharge", () => {
  const own = categoriesInCharge([{ category_id: "15", group_id: "a" }, { category_id: "9", group_id: null }], catalog);
  it("acepta su grupo y su categoría sin grupos", () => {
    expect(isPlayerInCharge({ category: sub15, group: A }, own)).toBe(true);
    expect(isPlayerInCharge({ category: sub9, group: null }, own)).toBe(true);
  });
  it("rechaza otro grupo, sin grupo y sin categoría", () => {
    expect(isPlayerInCharge({ category: sub15, group: B }, own)).toBe(false);
    expect(isPlayerInCharge({ category: sub15, group: null }, own)).toBe(false);
    expect(isPlayerInCharge({ category: null, group: null }, own)).toBe(false);
  });
});
