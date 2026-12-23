// Vista previa en vivo de la evaluación física (baremo), mientras se escribe
// y antes de guardar. Es un espejo EXACTO del cálculo del backend
// (`PhysicalTestService` en seven-backend/apps/trainings/services.py), que
// sigue siendo la fuente de verdad: al guardar se muestran los valores que
// devuelve el servidor.
//
// - T = 50 + 10 × z, con z = (valor − media) / DE muestral de los valores
//   registrados en esa prueba para la categoría del deportista (z invertido
//   cuando "menor es mejor"). Con DE = 0 → T 50 / 50 %.
// - % = percentil de z en la distribución normal (0–100).
// - Se necesitan al menos 2 valores en la categoría (incluido el propio).
// - Pilar = promedio ponderado (peso de cada prueba) de sus %. Sin puntaje
//   cuenta 0, salvo las creadas desde la app (`counts_when_missing: false`),
//   que no entran hasta que el deportista tenga puntaje en ellas.
// - General = promedio simple de los pilares donde cuenta alguna prueba. Nivel: ≤50 Bajo, ≤80 Medio, >80 Alto.

export type PhysicalLevel = "bajo" | "medio" | "alto";

const round1 = (n: number) => Math.round(n * 10) / 10;

// Aproximación de erf (Abramowitz–Stegun 7.1.26, error < 1.5e-7).
const erf = (x: number) => {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sign * y;
};

export const physicalLevel = (percentage: number): PhysicalLevel =>
  percentage <= 50 ? "bajo" : percentage <= 80 ? "medio" : "alto";

/** T-score y % de un valor frente a la norma de la categoría, o null si aún no hay 2 muestras. */
export const physicalTScore = (
  value: number,
  categorySamples: number[],
  higherIsBetter: boolean,
): { t_score: number; percentage: number } | null => {
  if (categorySamples.length < 2) return null;
  const n = categorySamples.length;
  const mean = categorySamples.reduce((a, b) => a + b, 0) / n;
  const variance = categorySamples.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1);
  const sd = Math.sqrt(variance);
  if (sd === 0) return { t_score: 50, percentage: 50 };
  let z = (value - mean) / sd;
  if (!higherIsBetter) z = -z;
  const percentage = 0.5 * (1 + erf(z / Math.SQRT2)) * 100;
  return { t_score: round1(50 + 10 * z), percentage: round1(Math.max(0, Math.min(100, percentage))) };
};

interface ScoredMetric { weight: number; percentage: number | null; counts_when_missing?: boolean }

/** ¿La prueba entra en el puntaje del deportista? */
export const metricCounts = (m: ScoredMetric) => m.percentage !== null || m.counts_when_missing !== false;

/** Puntaje de un pilar: promedio ponderado de los % de las pruebas que cuentan, o null si no cuenta ninguna. */
export const physicalGroupScore = (metrics: ScoredMetric[]): number | null => {
  const counted = metrics.filter(metricCounts);
  const totalWeight = counted.reduce((a, m) => a + m.weight, 0);
  if (!totalWeight) return null;
  return round1(counted.reduce((a, m) => a + (m.percentage ?? 0) * m.weight, 0) / totalWeight);
};

/** Resultado general: promedio simple entre pilares. */
export const physicalOverall = (groupScores: number[]) =>
  groupScores.length ? round1(groupScores.reduce((a, b) => a + b, 0) / groupScores.length) : 0;

/**
 * Promedio de un grupo de deportistas por pilar. Usa `measured_score` (solo
 * pruebas con puntaje): quien no tiene datos en un pilar no entra al promedio,
 * en vez de bajarlo con un 0. `value` es null si nadie tiene datos.
 */
export const groupPillarAverages = (
  rows: { groups: { name: string; score: number; measured_score?: number | null }[] }[],
  pillars: string[],
): { attr: string; value: number | null; count: number }[] =>
  pillars.map((name) => {
    const values = rows.flatMap((r) => {
      const group = r.groups.find((g) => g.name === name);
      if (!group) return [];
      const value = group.measured_score === undefined ? group.score : group.measured_score;
      return value === null ? [] : [value];
    });
    return {
      attr: name,
      value: values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null,
      count: values.length,
    };
  });
