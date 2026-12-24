import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { DashboardLayout } from "@/components/DashboardLayout";
import { KpiCard } from "@/components/KpiCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RecentActivity } from "@/components/RecentActivity";
import { PerformanceChart, AttendanceChart } from "@/components/DashboardCharts";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, CalendarCheck, CalendarDays, DollarSign, TrendingUp, Bell } from "lucide-react";
import { motion } from "framer-motion";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import {
  formatCop,
  formatCopCompact,
  inDays,
  plural,
  type DashboardSummary,
} from "@/lib/dashboard";

interface Alert {
  text: string;
  type: "warning" | "info";
}

/** Alertas a partir de datos reales; solo las de las secciones que el rol recibe. */
function buildAlerts(s: DashboardSummary): Alert[] {
  const alerts: Alert[] = [];
  if (s.finance && s.finance.players_overdue > 0) {
    alerts.push({
      type: "warning",
      text: `${plural(s.finance.players_overdue, "deportista", "deportistas")} en mora (${formatCop(s.finance.overdue_amount)})`,
    });
  }
  if (s.finance && s.finance.players_due_soon > 0) {
    alerts.push({
      type: "info",
      text: `${plural(s.finance.players_due_soon, "mensualidad vence", "mensualidades vencen")} en los próximos 5 días`,
    });
  }
  if (s.players.pending) {
    alerts.push({ type: "warning", text: `${plural(s.players.pending, "inscripción", "inscripciones")} por revisar` });
  }
  const match = s.events?.next_match;
  if (match && match.days_until <= 14) {
    const who = [match.category, match.group].filter(Boolean).join(" ");
    alerts.push({ type: "info", text: `Partido ${inDays(match.days_until)}: ${match.title}${who ? ` (${who})` : ""}` });
  }
  if (s.evaluations && s.evaluations.players_without_recent > 0) {
    alerts.push({
      type: "warning",
      text: `${plural(s.evaluations.players_without_recent, "deportista", "deportistas")} sin evaluación en ${s.evaluations.window_days} días`,
    });
  }
  for (const b of s.players.upcoming_birthdays ?? []) {
    alerts.push({ type: "info", text: `Cumpleaños ${inDays(b.days_until)}: ${b.full_name} (${b.turns} años)` });
  }
  return alerts;
}

const Dashboard = () => {
  const { user } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setFailed(false);
    api
      .get<DashboardSummary>("/dashboard/summary/")
      .then(({ data }) => setSummary(data))
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const today = new Date();
  const month = format(today, "MMMM yyyy", { locale: es });
  const monthLabel = month.charAt(0).toUpperCase() + month.slice(1);
  const subtitle =
    summary?.scope.type === "assigned"
      ? `Tus categorías${summary.scope.categories.length ? `: ${summary.scope.categories.join(", ")}` : " (sin asignar)"}`
      : "Resumen general del club";

  const players = summary?.players;
  const attendance = summary?.attendance;
  const performance = summary?.performance;
  const finance = summary?.finance;
  const events = summary?.events;
  const alerts = summary ? buildAlerts(summary) : [];

  const newThisMonth = players?.new_this_month ?? 0;
  const revenueChange = finance?.change_pct ?? null;

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px]">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-display font-bold text-foreground">Dashboard</h1>
            <Badge variant="outline" className="gap-1.5 bg-muted font-medium text-muted-foreground">
              <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
              <time dateTime={format(today, "yyyy-MM")}>{monthLabel}</time>
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>
          {failed && (
            <div role="alert" className="flex flex-wrap items-center gap-3 mt-2">
              <p className="text-sm text-destructive">No se pudo cargar el resumen.</p>
              <Button variant="outline" size="sm" onClick={load}>Reintentar</Button>
            </div>
          )}
        </motion.div>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <KpiCard
            icon={Users}
            title="Total Deportistas"
            value={players ? players.confirmed.toLocaleString("es-CO") : null}
            change={newThisMonth > 0 ? `+${newThisMonth} este mes` : undefined}
            trend={newThisMonth > 0 ? "up" : undefined}
            color="green"
            delay={0.05}
            loading={loading}
          />
          <KpiCard
            icon={CalendarCheck}
            title="Asistencia Promedio"
            value={attendance?.average_rate != null ? `${attendance.average_rate}%` : null}
            hint={attendance?.sessions_recorded ? plural(attendance.sessions_recorded, "sesión registrada", "sesiones registradas") : undefined}
            color="blue"
            delay={0.1}
            loading={loading}
          />
          {/* El rol (y no la respuesta) decide la tarjeta, para no cambiarla al terminar de cargar. */}
          {user?.role === "admin" || user?.role === "aux_admin" ? (
            <KpiCard
              icon={DollarSign}
              title="Ingresos del Mes"
              value={finance ? formatCopCompact(finance.month_revenue) : null}
              change={revenueChange !== null ? `${revenueChange > 0 ? "+" : ""}${revenueChange}%` : undefined}
              trend={revenueChange !== null ? (revenueChange >= 0 ? "up" : "down") : undefined}
              hint={finance ? `Mes anterior: ${formatCop(finance.previous_month_revenue)}` : undefined}
              color="amber"
              delay={0.15}
              loading={loading}
            />
          ) : (
            // Sin datos financieros para este rol (entrenador): eventos de su semana.
            <KpiCard
              icon={CalendarDays}
              title="Eventos esta Semana"
              value={events ? String(events.sessions_this_week) : null}
              hint={events?.upcoming[0] ? `Próximo: ${events.upcoming[0].title} (${inDays(events.upcoming[0].days_until)})` : undefined}
              color="amber"
              delay={0.15}
              loading={loading}
            />
          )}
          <KpiCard
            icon={TrendingUp}
            title="Rendimiento Prom."
            value={performance?.average_score != null ? `${performance.average_score.toLocaleString("es-CO")} / ${performance.scale_max}` : null}
            hint={performance?.ratings_count ? plural(performance.ratings_count, "calificación", "calificaciones") : undefined}
            color="red"
            delay={0.2}
            loading={loading}
          />
        </div>

        {/* Alerts bar */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.25 }}
          className="glass-card p-4 mb-6"
        >
          <div className="flex items-center gap-2 mb-3">
            <Bell className="w-4 h-4 text-kpi-amber" />
            <h3 className="font-display font-semibold text-sm text-foreground">Alertas</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {loading ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-7 w-44 rounded-full" />)
            ) : alerts.length === 0 ? (
              <span className="text-xs text-muted-foreground/80">Sin alertas por ahora</span>
            ) : (
              alerts.map((a, i) => (
                <span
                  key={i}
                  className={`text-xs px-3 py-1.5 rounded-full font-medium ${
                    a.type === "warning"
                      ? "bg-kpi-amber/10 text-kpi-amber"
                      : "bg-kpi-blue/10 text-kpi-blue"
                  }`}
                >
                  {a.text}
                </span>
              ))
            )}
          </div>
        </motion.div>

        {/* Charts + Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6 min-w-0">
            <PerformanceChart data={performance?.monthly ?? []} scaleMax={performance?.scale_max ?? 10} loading={loading} failed={failed} />
            <AttendanceChart data={attendance?.weekly ?? []} loading={loading} failed={failed} />
          </div>
          <div className="min-w-0">
            <RecentActivity items={summary?.activity ?? []} loading={loading} />
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default Dashboard;
