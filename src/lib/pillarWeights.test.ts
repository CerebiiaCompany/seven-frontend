import { describe, expect, it } from "vitest";
import { splitPillarWeights } from "@/lib/pillarWeights";

describe("splitPillarWeights", () => {
  it("reparte en proporción (mismos casos que test_exercise_creation.py del backend)", () => {
    expect(splitPillarWeights([40, 30, 30], 20)).toEqual([32, 24, 24]);
    expect(splitPillarWeights([33.34, 33.33, 33.33], 25)).toEqual([25, 25, 25]);
    expect(splitPillarWeights([], 100)).toEqual([]);
  });

  it("suma exactamente 100 con cualquier peso", () => {
    for (let weight = 1; weight < 100; weight += 1) {
      const cents = splitPillarWeights([33.34, 33.33, 33.33], weight).map((w) => Math.round(w * 100));
      expect(cents.reduce((a, b) => a + b, 0) + weight * 100).toBe(10000);
    }
  });
});
