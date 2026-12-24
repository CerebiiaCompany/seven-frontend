import { describe, expect, it } from "vitest";
import {
  bogotaToday, monthEnd, presetRange, rangeError, rangeLabel, reportParams, toExcel,
  type AttendanceReport, type CollectionsReport, type RegistrationsReport,
} from "./reports";

const TODAY = "2026-02-15";

describe("periodo", () => {
  it("usa el día de Bogotá, no el de UTC", () => {
    expect(bogotaToday(new Date("2026-12-24T02:30:00Z"))).toBe("2026-12-23");
  });

  it("calcula los periodos, también al cruzar de año", () => {
    expect(presetRange("month", TODAY)).toEqual({ from: "2026-02-01", to: TODAY });
    expect(presetRange("last_month", "2026-01-15")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(presetRange("3m", TODAY)).toEqual({ from: "2025-12-01", to: TODAY });
    expect(presetRange("6m", TODAY)).toEqual({ from: "2025-09-01", to: TODAY });
    expect(presetRange("year", TODAY)).toEqual({ from: "2026-01-01", to: TODAY });
    expect(monthEnd("2028-02")).toBe("2028-02-29");
  });

  it("valida el rango", () => {
    expect(rangeError({ from: "", to: TODAY })).toBe("Elige las dos fechas");
    expect(rangeError({ from: "0002-01-01", to: TODAY })).toBe("Elige las dos fechas");
    expect(rangeError({ from: "2026-02-16", to: TODAY })).toBe("La fecha final es anterior a la inicial");
    expect(rangeError({ from: "2024-02-28", to: TODAY })).toBe("Máximo 24 meses");
    expect(rangeError({ from: "2024-03-01", to: TODAY })).toBeNull();
  });

  it("envía fechas, o meses completos en Recaudo", () => {
    const range = { from: "2025-12-05", to: TODAY };
    expect(reportParams("attendance", range, [])).toEqual({ date_from: "2025-12-05", date_to: TODAY });
    expect(reportParams("collections", range, ["a", "none"])).toEqual({ month_from: "2025-12", month_to: "2026-02", categories: "a,none" });
    expect(rangeLabel("attendance", range)).toBe("5 dic 2025 a 15 feb 2026");
    expect(rangeLabel("collections", range)).toBe("Dic 2025 a Feb 2026");
  });
});

describe("filas del Excel", () => {
  const counts = { present: 2, late: 1, absent: 1, excused: 0, attended: 3, recorded: 4, rate: 75 };
  const none = { present: 0, late: 0, absent: 0, excused: 0, attended: 0, recorded: 0, rate: null };

  it("asistencia: sin registros no es 0%", () => {
    const data: AttendanceReport = {
      totals: { ...counts, sessions: 4 }, by_month: [], by_category: [],
      by_player: [{ id: "1", name: "Ana", category: "Sub-12", ...counts }, { id: "2", name: "Beto", category: "Sub-12", ...none }],
    };
    const excel = toExcel({ kind: "attendance", data }, ["Este mes"]);
    expect(excel.rows).toEqual([["Ana", "Sub-12", 2, 1, 1, 0, 4, 75], ["Beto", "Sub-12", 0, 0, 0, 0, 0, "Sin registros"]]);
    expect(excel.count).toBe("2 deportistas · Asistencia 75%");
    expect(excel.filters).toEqual(["Este mes"]);
  });

  it("recaudo: una fila por mes y categoría", () => {
    const cell = { expected: 300, collected: 100, overdue: 150, upcoming: 50, rate: 33 };
    const data: CollectionsReport = {
      totals: { ...cell, overdue_players: 1 }, by_month: [], by_category: [],
      rows: [{ month: "2026-01", name: "Sub-12", fee: 100, ...cell }], without_month: { count: 0, amount: 0 },
    };
    const excel = toExcel({ kind: "collections", data }, []);
    expect(excel.rows).toEqual([["Ene 2026", "Sub-12", 100, 300, 100, 150, 50, 33]]);
    expect(excel.rows[0]).toHaveLength(excel.columns.length);
  });

  it("inscripciones: agrupadas y sin grupos vacíos", () => {
    const one = { total: 1, pending: 0, confirmed: 1, rejected: 0 };
    const zero = { total: 0, pending: 0, confirmed: 0, rejected: 0 };
    const data: RegistrationsReport = {
      totals: one, by_month: [{ month: "2026-01", ...one }, { month: "2026-02", ...zero }],
      by_category: [{ name: "Sub-12", ...one }], by_city: [{ name: "Cali", ...one }], by_age: [{ name: "9 a 11", ...one }, { name: "18 o más", ...zero }],
    };
    const excel = toExcel({ kind: "registrations", data }, []);
    expect(excel.rows.map((r) => r.slice(0, 2))).toEqual([
      ["Total", "Todas"], ["Mes", "Ene 2026"], ["Categoría", "Sub-12"], ["Ciudad", "Cali"], ["Edad al inscribirse", "9 a 11"],
    ]);
    expect(excel.rows[0].slice(2)).toEqual([1, 0, 0, 1]);
  });
});
