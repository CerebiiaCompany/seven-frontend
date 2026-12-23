import { describe, expect, it } from "vitest";
import { balanceFor, compactMoney, incomeByType, money } from "./finance";

const payment = (amount: number, paid_at: string, status = "approved", type = "monthly") =>
  ({ amount, paid_at, status, type, created_at: "2026-01-01T00:00:00-05:00" }) as Parameters<typeof balanceFor>[1][number];

describe("formato de dinero", () => {
  it("pone el signo menos antes del símbolo", () => {
    expect(money(-500000)).toBe("-$500.000");
    expect(money(500000)).toBe("$500.000");
    expect(money(0)).toBe("$0");
    expect(money(-0)).toBe("$0");
  });

  it("también en las etiquetas cortas del eje", () => {
    expect(compactMoney(-500000)).toBe("-$500K");
    expect(compactMoney(-1500000)).toBe("-$1.5M");
    expect(compactMoney(1500000)).toBe("$1.5M");
    expect(compactMoney(0)).toBe("$0");
  });
});

describe("balanceFor", () => {
  const payments = [
    payment(200000, "2026-11-10T12:00:00-05:00"),
    payment(900000, "2026-11-11T12:00:00-05:00", "pending"),
  ];
  const expenses = [
    { date: "2026-11-05", amount: 700000 },
    { date: "2026-12-05", amount: 300000 },
  ];

  it("da negativo cuando hay más egresos que ingresos", () => {
    expect(balanceFor("2026-11", payments, expenses)).toEqual({ income: 200000, expenses: 700000, net: -500000 });
    expect(balanceFor("2026", payments, expenses).net).toBe(-800000);
  });

  it("funciona con egresos y sin ningún ingreso", () => {
    expect(balanceFor("2026-12", payments, expenses)).toEqual({ income: 0, expenses: 300000, net: -300000 });
  });
});

describe("ingresos por tipo", () => {
  const payments = [
    payment(100000, "2026-12-01T12:00:00-05:00"),
    payment(200000, "2026-12-02T12:00:00-05:00", "approved", "enrollment"),
    payment(50000, "2026-12-03T12:00:00-05:00", "approved", "custom"),
    // Un anual cuenta entero en el mes en que se pagó.
    payment(238800, "2026-12-23T12:00:00-05:00", "approved", "premium"),
    payment(29900, "2026-11-30T12:00:00-05:00", "approved", "premium"),
    ...["pending", "declined", "error", "voided"].map((status) =>
      payment(149400, "2026-12-23T12:00:00-05:00", status, "premium")),
  ];

  it("da su propia fila al contenido Premium y solo cuenta lo aprobado", () => {
    expect(incomeByType("2026-12", payments).map(({ label, value }) => [label, value])).toEqual([
      ["Mensualidades", 100000],
      ["Matrículas", 200000],
      ["Personalizados", 50000],
      ["Contenido Premium", 238800],
    ]);
  });

  it.each(["2026", "2026-11", "2026-12", "2027-01"])("las filas suman el total en %s", (prefix) => {
    const rows = incomeByType(prefix, payments).reduce((sum, row) => sum + row.value, 0);
    expect(rows).toBe(balanceFor(prefix, payments, []).income);
  });
});
