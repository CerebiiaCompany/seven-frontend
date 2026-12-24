import api from "@/lib/api";
import type { ExcelReport } from "@/lib/excelReport";

/** Reportes del club (`/reports/…`, solo admin). Los totales los calcula el backend. */

export type ReportKind = "attendance" | "collections" | "registrations";

interface AttendanceCounts {
  present: number;
  late: number;
  absent: number;
  excused: number;
  attended: number;
  recorded: number;
  /** Presentes + tarde sobre los registros; `null` sin registros (nunca 0) */
  rate: number | null;
}
type SessionCounts = AttendanceCounts & { sessions: number };

export interface AttendanceReport {
  totals: SessionCounts;
  by_month: (SessionCounts & { month: string })[];
  by_category: (SessionCounts & { name: string })[];
  by_player: (AttendanceCounts & { id: string; name: string; category: string })[];
}

/** En pesos: `expected` = `collected` + `overdue` + `upcoming` */
interface Money {
  expected: number;
  collected: number;
  overdue: number;
  upcoming: number;
  rate: number | null;
}

export interface CollectionsReport {
  totals: Money & { overdue_players: number };
  by_month: (Money & { month: string })[];
  by_category: (Money & { name: string; fee: number; overdue_players: number })[];
  rows: (Money & { month: string; name: string; fee: number })[];
  without_month: { count: number; amount: number };
}

export interface RegistrationCounts {
  total: number;
  pending: number;
  confirmed: number;
  rejected: number;
}
export type NamedRegistrations = RegistrationCounts & { name: string };

export interface RegistrationsReport {
  totals: RegistrationCounts;
  by_month: (RegistrationCounts & { month: string })[];
  by_category: NamedRegistrations[];
  by_city: NamedRegistrations[];
  by_age: NamedRegistrations[];
}

export type ReportResult =
  | { kind: "attendance"; data: AttendanceReport }
  | { kind: "collections"; data: CollectionsReport }
  | { kind: "registrations"; data: RegistrationsReport };

// ---------------------------------------------------------------------------
// Periodo
// ---------------------------------------------------------------------------

/** Fechas AAAA-MM-DD, ambas incluidas */
export interface DateRange {
  from: string;
  to: string;
}

export const PRESETS = [
  { value: "month", label: "Este mes" },
  { value: "last_month", label: "Mes pasado" },
  { value: "3m", label: "Últimos 3 meses" },
  { value: "6m", label: "Últimos 6 meses" },
  { value: "year", label: "Este año" },
  { value: "custom", label: "Personalizado" },
] as const;
export type Preset = (typeof PRESETS)[number]["value"];

/** Mismo límite que el backend */
export const MAX_MONTHS = 24;

export const bogotaToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

const pad = (n: number) => String(n).padStart(2, "0");
const monthIndex = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
const monthKey = (index: number) => `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;

/** Último día de un mes AAAA-MM */
export const monthEnd = (month: string) =>
  `${month}-${pad(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate())}`;

export const presetRange = (preset: Exclude<Preset, "custom">, today: string): DateRange => {
  const current = monthIndex(today);
  if (preset === "last_month") {
    const month = monthKey(current - 1);
    return { from: `${month}-01`, to: monthEnd(month) };
  }
  if (preset === "year") return { from: `${today.slice(0, 4)}-01-01`, to: today };
  const back = { month: 0, "3m": 2, "6m": 5 }[preset];
  return { from: `${monthKey(current - back)}-01`, to: today };
};

export const rangeError = ({ from, to }: DateRange): string | null => {
  if (!from || !to || from < "2000") return "Elige las dos fechas";
  if (to < from) return "La fecha final es anterior a la inicial";
  if (monthIndex(to) - monthIndex(from) >= MAX_MONTHS) return `Máximo ${MAX_MONTHS} meses`;
  return null;
};

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
/** "2026-12" → "Dic 2026" */
export const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
const dayLabel = (day: string) => `${Number(day.slice(8, 10))} ${monthLabel(day).toLowerCase()}`;

export const rangeLabel = (kind: ReportKind, { from, to }: DateRange) => {
  // Las mensualidades se cuentan por mes completo
  if (kind !== "collections") return from === to ? dayLabel(from) : `${dayLabel(from)} a ${dayLabel(to)}`;
  return from.slice(0, 7) === to.slice(0, 7) ? monthLabel(from) : `${monthLabel(from)} a ${monthLabel(to)}`;
};

// ---------------------------------------------------------------------------
// Datos
// ---------------------------------------------------------------------------

/** Filtro del backend para los que no tienen categoría */
export const NO_CATEGORY = "none";

export const reportParams = (kind: ReportKind, { from, to }: DateRange, categories: string[]) => ({
  ...(kind === "collections"
    ? { month_from: from.slice(0, 7), month_to: to.slice(0, 7) }
    : { date_from: from, date_to: to }),
  ...(categories.length ? { categories: categories.join(",") } : {}),
});

export const fetchReport = async (kind: ReportKind, range: DateRange, categories: string[]): Promise<ReportResult> => {
  const { data } = await api.get(`/reports/${kind}/`, { params: reportParams(kind, range, categories) });
  return { kind, data } as ReportResult;
};

export const isEmptyReport = (report: ReportResult) => {
  if (report.kind === "attendance") return report.data.totals.recorded === 0;
  if (report.kind === "collections") return report.data.totals.expected === 0;
  return report.data.totals.total === 0;
};

export const NO_RECORDS = "Sin registros";
export const percent = (rate: number | null, empty = "—") => (rate === null ? empty : `${rate}%`);
export const plural = (n: number, one: string, many: string) => `${n.toLocaleString("es-CO")} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------

/** Las mismas cifras de la pantalla; `filters` describe el periodo y las categorías elegidas. */
export const toExcel = (report: ReportResult, filters: string[]): ExcelReport => {
  if (report.kind === "attendance") {
    const { totals, by_player } = report.data;
    return {
      title: "Reporte de asistencia", sheet: "Asistencia", filePrefix: "asistencia", filters,
      count: `${plural(by_player.length, "deportista", "deportistas")} · Asistencia ${percent(totals.rate, NO_RECORDS)}`,
      columns: [
        { header: "Deportista" }, { header: "Categoría" },
        { header: "Presente", type: "number", total: true }, { header: "Tarde", type: "number", total: true },
        { header: "Ausente", type: "number", total: true }, { header: "Excusa", type: "number", total: true },
        { header: "Registros", type: "number", total: true }, { header: "% asistencia", type: "percent" },
      ],
      rows: by_player.map((p) => [p.name, p.category, p.present, p.late, p.absent, p.excused, p.recorded, p.rate ?? NO_RECORDS]),
    };
  }
  if (report.kind === "collections") {
    const { totals, rows } = report.data;
    return {
      title: "Reporte de recaudo de mensualidades", sheet: "Recaudo", filePrefix: "recaudo", filters,
      count: `Recaudo ${percent(totals.rate)} · Meses sin pagar con la mensualidad actual`,
      columns: [
        { header: "Mes" }, { header: "Categoría" }, { header: "Mensualidad actual", type: "money" },
        { header: "Esperado", type: "money", total: true }, { header: "Cobrado", type: "money", total: true },
        { header: "En mora", type: "money", total: true }, { header: "Por vencer", type: "money", total: true },
        { header: "% recaudo", type: "percent" },
      ],
      rows: rows.map((r) => [monthLabel(r.month), r.name, r.fee, r.expected, r.collected, r.overdue, r.upcoming, r.rate ?? "—"]),
    };
  }
  const { totals, by_month, by_category, by_city, by_age } = report.data;
  const row = (group: string, name: string, c: RegistrationCounts) => [group, name, c.confirmed, c.pending, c.rejected, c.total];
  const group = (label: string, items: NamedRegistrations[]) => items.filter((i) => i.total).map((i) => row(label, i.name, i));
  return {
    title: "Reporte de inscripciones", sheet: "Inscripciones", filePrefix: "inscripciones", filters,
    count: plural(totals.total, "inscripción", "inscripciones"),
    // Sin fila de total: cada inscripción sale una vez en cada grupo
    columns: [
      { header: "Grupo" }, { header: "Detalle" }, { header: "Confirmadas", type: "number" },
      { header: "Pendientes", type: "number" }, { header: "Rechazadas", type: "number" }, { header: "Total", type: "number" },
    ],
    rows: [
      row("Total", "Todas", totals),
      ...group("Mes", by_month.map((m) => ({ ...m, name: monthLabel(m.month) }))),
      ...group("Categoría", by_category),
      ...group("Ciudad", by_city),
      ...group("Edad al inscribirse", by_age),
    ],
  };
};
