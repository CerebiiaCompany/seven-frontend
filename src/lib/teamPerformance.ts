/**
 * Respuesta de `GET /dashboard/performance/` (pantalla "Rendimiento").
 * Lo que no se ha medido llega en `null`: se muestra "Sin datos", nunca 0.
 */

export type PerformancePeriod = "week" | "month" | "year";

export const PERIODS: { value: PerformancePeriod; label: string; description: string }[] = [
  { value: "week", label: "Semana", description: "Últimos 7 días" },
  { value: "month", label: "Mes", description: "Últimos 30 días" },
  { value: "year", label: "Año", description: "Últimos 365 días" },
];

/** Promedio (1-10) de las calificaciones de cada metodología. */
export interface PillarScores {
  tecnica: number | null;
  tactica: number | null;
  fisica: number | null;
}

export interface TeamPlayer {
  player_id: string;
  slug: string;
  full_name: string;
  position: string;
  category: string | null;
  group: string | null;
  average: number;
  /** Frente al inicio del período; `null` si entonces no tenía calificaciones. */
  change: number | null;
  ratings_count: number;
}

export interface TeamMatch {
  id: string;
  title: string;
  scheduled_at: string;
  category: string | null;
  group: string | null;
  called_up: number | null;
  attended: number | null;
  attendance_rate: number | null;
}

export interface TeamPerformance {
  scope: { type: "club" | "assigned"; categories: string[] };
  score: { scale_max: number; average: number | null; change: number | null; ratings_count: number };
  attendance: { average_rate: number | null; change: number | null; sessions_recorded: number };
  physical_tests: { players_tested: number; players_confirmed: number };
  pillars: { current: PillarScores; previous: PillarScores };
  evolution: ({ date: string } & PillarScores)[];
  top_players: TeamPlayer[];
  matches: { total: number; items: TeamMatch[] };
}

export const PILLARS = [
  { key: "tecnica", name: "Técnica", color: "hsl(var(--primary))" },
  { key: "tactica", name: "Táctica", color: "hsl(var(--kpi-blue))" },
  { key: "fisica", name: "Física", color: "hsl(var(--kpi-amber))" },
] as const;

export const hasScores = (scores: PillarScores) => PILLARS.some((p) => scores[p.key] !== null);

export const formatScore = (value: number) => value.toLocaleString("es-CO", { maximumFractionDigits: 1 });

/** "+0,5", "-1" o `undefined` si no hay cambio que mostrar. */
export const formatChange = (change: number | null) =>
  change ? `${change > 0 ? "+" : ""}${formatScore(change)}` : undefined;

export const changeTrend = (change: number | null) => (change ? (change > 0 ? "up" : "down") : undefined);
