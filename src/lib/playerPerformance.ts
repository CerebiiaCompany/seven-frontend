/** Valores registrados de una prueba, en orden. */
export interface EvolutionSeries {
  id: string;
  name: string;
  measure: "rating" | "physical";
  unit: string;
  higher_is_better: boolean;
  points: { at: string; value: number }[];
}

/** Respuesta de `/players/{id}/performance/`. */
export interface PlayerPerformance {
  /** 0-100; `null` = sin evaluar. */
  skills: { label: string; value: number | null }[];
  evolution: EvolutionSeries[];
}

export const CHART_HEIGHT = 250;
export const CHART_COLOR = "hsl(var(--chart-1))";
export const CHART_AXIS = "hsl(var(--muted-foreground))";
