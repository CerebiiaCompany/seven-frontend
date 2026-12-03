/**
 * Tipos y formato del resumen del Dashboard (`GET /dashboard/summary/`).
 *
 * El backend decide qué secciones ve cada rol: las que no le corresponden
 * llegan en `null` (p. ej. `finance` para un entrenador). Nunca incluye
 * resultados psicológicos.
 */

export type DashboardRole = "admin" | "coach" | "aux_admin" | "psychologist";

export interface DashboardEvent {
  id: string;
  title: string;
  event_type: "training" | "match" | "evaluation" | "meeting";
  scheduled_at: string;
  days_until: number;
  category: string | null;
  group: string | null;
}

export interface DashboardBirthday {
  player_id: string;
  slug: string;
  full_name: string;
  date: string;
  days_until: number;
  turns: number;
}

export interface DashboardActivityItem {
  kind: "payment" | "registration" | "attendance" | "absence_streak";
  tone: "good" | "info" | "warning" | "critical";
  title: string;
  at: string;
  amount: number | null;
}

export interface PerformanceMonth {
  month: string;
  label: string;
  tecnica: number | null;
  fisica: number | null;
  tactica: number | null;
}

export interface WeeklyAttendanceDay {
  day: string;
  date: string;
  rate: number | null;
  sessions: number;
}

export interface DashboardSummary {
  role: DashboardRole;
  generated_at: string;
  scope: { type: "club" | "assigned"; categories: string[] };
  players: {
    confirmed: number;
    pending: number | null;
    new_this_month: number | null;
    upcoming_birthdays: DashboardBirthday[] | null;
  };
  attendance: { average_rate: number | null; sessions_recorded: number; weekly: WeeklyAttendanceDay[] } | null;
  performance: {
    scale_max: number;
    average_score: number | null;
    ratings_count: number;
    monthly: PerformanceMonth[];
  } | null;
  finance: {
    currency: "COP";
    month_revenue: number;
    previous_month_revenue: number;
    change_pct: number | null;
    players_overdue: number;
    players_due_soon: number;
    players_confirmed: number;
    overdue_amount: number;
  } | null;
  events: { sessions_this_week: number; next_match: DashboardEvent | null; upcoming: DashboardEvent[] } | null;
  evaluations: { window_days: number; players_without_recent: number } | null;
  activity: DashboardActivityItem[] | null;
}

/** Pesos colombianos sin decimales, igual que en Pagos: `$1.250.000`. */
export const formatCop = (pesos: number) => `$${Math.round(pesos).toLocaleString("es-CO")}`;

/** Versión compacta para el KPI a partir del millón: `$12,4M`. */
export const formatCopCompact = (pesos: number) =>
  Math.abs(pesos) >= 1_000_000
    ? `$${(pesos / 1_000_000).toLocaleString("es-CO", { maximumFractionDigits: 1 })}M`
    : formatCop(pesos);

export const inDays = (days: number) =>
  days <= 0 ? "hoy" : days === 1 ? "mañana" : `en ${days} días`;

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
