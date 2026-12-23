import { describe, expect, it } from "vitest";
import { groupPillarAverages, physicalGroupScore, physicalTScore } from "@/lib/physicalScore";

const row = (Fuerza: number | null, Velocidad: number | null) => ({
  groups: [
    { name: "Velocidad", score: Velocidad ?? 0, measured_score: Velocidad },
    { name: "Fuerza", score: Fuerza ?? 0, measured_score: Fuerza },
  ],
});

describe("groupPillarAverages", () => {
  it("asocia cada valor a su pilar y no cuenta como 0 a quien no tiene datos", () => {
    expect(groupPillarAverages([row(80, 30), row(60, null)], ["Fuerza", "Velocidad", "Resistencia"])).toEqual([
      { attr: "Fuerza", value: 70, count: 2 },
      { attr: "Velocidad", value: 30, count: 1 },
      { attr: "Resistencia", value: null, count: 0 },
    ]);
  });
});

it("el promedio de una categoría completa contra sí misma es 50, sea rápida o lenta", () => {
  for (const seconds of [[4.0, 4.4, 4.8, 5.2], [7.0, 7.4, 7.8, 8.2]]) {
    const pcts = seconds.map((s) => physicalTScore(s, seconds, false)!.percentage);
    expect(pcts[0]).toBeGreaterThan(pcts[3]); // menos segundos = mejor
    expect(pcts.reduce((a, b) => a + b, 0) / pcts.length).toBeCloseTo(50, 1);
  }
});

describe("physicalGroupScore", () => {
  const seeded = [{ weight: 50, percentage: 80, counts_when_missing: true }, { weight: 50, percentage: null, counts_when_missing: true }];

  it("una prueba sembrada sin puntaje cuenta 0", () => {
    expect(physicalGroupScore(seeded)).toBe(40);
  });

  it("una prueba nueva no cuenta hasta que el deportista tenga puntaje", () => {
    const rescaled = seeded.map((m) => ({ ...m, weight: 40 }));
    expect(physicalGroupScore([...rescaled, { weight: 20, percentage: null, counts_when_missing: false }])).toBe(40);
    expect(physicalGroupScore([...rescaled, { weight: 20, percentage: 100, counts_when_missing: false }])).toBe(52);
  });

  it("sin pruebas que cuenten no hay puntaje", () => {
    expect(physicalGroupScore([{ weight: 100, percentage: null, counts_when_missing: false }])).toBeNull();
  });
});
