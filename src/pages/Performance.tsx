import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { ArrowDownRight, ArrowUpRight, CalendarCheck, Dumbbell, TrendingUp, Trophy, User, Users } from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { DashboardLayout } from "@/components/DashboardLayout";
import { KpiCard } from "@/components/KpiCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import api from "@/lib/api";
import { plural } from "@/lib/dashboard";
import {
  PERIODS, PILLARS, changeTrend, formatChange, formatScore, hasScores,
  type PerformancePeriod, type TeamMatch, type TeamPerformance, type TeamPlayer,
} from "@/lib/teamPerformance";

const CHART_HEIGHT = 260;
const SCORE_TICKS = [0, 2, 4, 6, 8, 10];
const axisTick = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };
const tooltipStyle = {
  background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12,
};
const tooltipValue = (value: number | string) => (typeof value === "number" ? formatScore(value) : value);

const teamLabel = (item: { category: string | null; group: string | null }) =>
  [item.category, item.group].filter(Boolean).join(" ");

const initials = (name: string) =>
  name.split(" ").filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join("");

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="flex items-center justify-center px-5 py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

/** La gráfica siempre se dibuja; si no hay datos, `emptyMessage` lo dice encima. */
function ChartFrame({ emptyMessage, children }: { emptyMessage: string | false; children: React.ReactElement }) {
  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>{children}</ResponsiveContainer>
      {emptyMessage && (
        <div className="pointer-events-none absolute inset-x-0 top-0 bottom-12 flex items-center justify-center pl-10 pr-2">
          <p className="rounded-md bg-card px-3 py-1.5 text-center text-xs text-muted-foreground">{emptyMessage}</p>
        </div>
      )}
    </div>
  );
}

function PillarsChart({ data }: { data: TeamPerformance }) {
  const { current, previous } = data.pillars;
  const empty = !hasScores(current) && !hasScores(previous);
  const rows = PILLARS.map((p) => ({
    // Lo que no se ha calificado se ve como "—", no como un cero.
    name: current[p.key] === null && !empty ? `${p.name} —` : p.name,
    current: current[p.key],
    previous: previous[p.key],
  }));
  return (
    <ChartFrame emptyMessage={empty && "Aún no hay calificaciones registradas"}>
      <BarChart data={rows} margin={{ left: -20, right: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
        <XAxis dataKey="name" tick={axisTick} />
        <YAxis domain={[0, data.score.scale_max]} ticks={SCORE_TICKS} tick={axisTick} />
        {!empty && <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} formatter={tooltipValue} />}
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
        <Bar dataKey="previous" name="Al inicio del período" fill="hsl(var(--kpi-amber))" radius={[4, 4, 0, 0]} maxBarSize={36} />
        <Bar dataKey="current" name="Hoy" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ChartFrame>
  );
}

function EvolutionChart({ data }: { data: TeamPerformance }) {
  const empty = !data.evolution.some(hasScores);
  const rows = data.evolution.map((point) => ({
    ...point,
    label: format(new Date(`${point.date}T00:00:00`), "d MMM", { locale: es }),
  }));
  return (
    <ChartFrame emptyMessage={empty && "Aún no hay calificaciones en estas semanas"}>
      <AreaChart data={rows} margin={{ left: -20, right: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
        <XAxis dataKey="label" tick={axisTick} />
        <YAxis domain={[0, data.score.scale_max]} ticks={SCORE_TICKS} tick={axisTick} />
        {!empty && <Tooltip contentStyle={tooltipStyle} formatter={tooltipValue} />}
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
        {PILLARS.map((p) => (
          <Area
            key={p.key} type="monotone" dataKey={p.key} name={p.name} stroke={p.color} fill={p.color} fillOpacity={0.1} strokeWidth={2}
            // Con una sola semana calificada no hay línea: el punto es lo único que se ve.
            dot={{ r: 3, fill: p.color, fillOpacity: 1 }}
          />
        ))}
      </AreaChart>
    </ChartFrame>
  );
}

function PlayerRow({ player, place }: { player: TeamPlayer; place: number }) {
  const change = formatChange(player.change);
  const up = (player.change ?? 0) > 0;
  const Arrow = up ? ArrowUpRight : ArrowDownRight;
  return (
    <Link to={`/players/${player.slug}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-muted/30 transition-colors">
      <span className="text-xs font-bold text-muted-foreground w-5">{place}</span>
      <div className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-primary-foreground flex-shrink-0" style={{ background: "hsl(var(--primary))" }}>
        {initials(player.full_name)}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm text-foreground truncate">{player.full_name}</p>
        <p className="text-[11px] text-muted-foreground">
          {[player.position, teamLabel(player), plural(player.ratings_count, "calificación", "calificaciones")].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="text-right">
        <p className="font-bold text-foreground">{formatScore(player.average)}</p>
        {change && (
          <p className={`text-[10px] font-semibold flex items-center gap-0.5 justify-end ${up ? "text-primary" : "text-destructive"}`}>
            <Arrow className="w-3 h-3" />{change}
          </p>
        )}
      </div>
    </Link>
  );
}

function MatchCard({ match, index }: { match: TeamMatch; index: number }) {
  const team = teamLabel(match);
  return (
    <motion.div initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.05 }}
      className="glass-card p-5 flex flex-col sm:flex-row sm:items-center gap-4">
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <h3 className="font-semibold text-sm text-foreground">{match.title}</h3>
          {team && <Badge variant="secondary" className="text-[10px] font-bold">{team}</Badge>}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground mt-1">
          <span>{format(new Date(match.scheduled_at), "d 'de' MMMM yyyy", { locale: es })}</span>
          <span>{match.called_up === null ? "Sin convocatoria" : plural(match.called_up, "convocado", "convocados")}</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">Asistencia</span>
        {match.attendance_rate === null ? (
          <span className="text-xs font-medium text-muted-foreground">Sin registrar</span>
        ) : (
          <span className="px-3 py-1.5 rounded-lg font-bold text-sm bg-primary/15 text-primary">{match.attendance_rate}%</span>
        )}
      </div>
    </motion.div>
  );
}

const Performance = () => {
  const [period, setPeriod] = useState<PerformancePeriod>("month");
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<TeamPerformance | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // Al cambiar de período se descarta la respuesta del anterior si llega tarde.
    let cancelled = false;
    setData(null);
    setFailed(false);
    api
      .get<TeamPerformance>("/dashboard/performance/", { params: { period } })
      .then((response) => { if (!cancelled) setData(response.data); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [period, attempt]);

  const loading = !data;
  const score = data?.score;
  const attendance = data?.attendance;
  const physical = data?.physical_tests;
  const matches = data?.matches;
  const periodLabel = PERIODS.find((p) => p.value === period)!.description;
  const subtitle = data?.scope.type === "assigned"
    ? `Tus categorías${data.scope.categories.length ? `: ${data.scope.categories.join(", ")}` : " (sin asignar)"}`
    : "Análisis y métricas del equipo e individuales";
  const attendanceChange = formatChange(attendance?.change ?? null);

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px]">
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-display font-bold text-foreground">Rendimiento</h1>
            <p className="text-sm text-muted-foreground mt-1">{subtitle} · {periodLabel}</p>
          </div>
          <div role="group" aria-label="Período" className="flex gap-1 bg-muted/60 rounded-lg p-1 self-start">
            {PERIODS.map((p) => (
              <button key={p.value} type="button" aria-pressed={period === p.value} onClick={() => setPeriod(p.value)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${period === p.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                {p.label}
              </button>
            ))}
          </div>
        </motion.div>

        {failed ? (
          <div role="alert" className="glass-card flex flex-col items-center gap-3 p-10 text-center">
            <p className="text-sm text-destructive">No se pudo cargar el rendimiento.</p>
            <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>Reintentar</Button>
          </div>
        ) : (
          <>
            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              <KpiCard
                icon={TrendingUp} color="green" title="Rendimiento Promedio" loading={loading}
                value={score && score.average !== null ? `${formatScore(score.average)} / ${score.scale_max}` : null}
                change={formatChange(score?.change ?? null)}
                trend={changeTrend(score?.change ?? null)}
                hint={score?.ratings_count ? plural(score.ratings_count, "calificación", "calificaciones") : undefined}
              />
              <KpiCard
                icon={CalendarCheck} color="blue" title="Asistencia Promedio" loading={loading} delay={0.05}
                value={attendance && attendance.average_rate !== null ? `${attendance.average_rate}%` : null}
                change={attendanceChange && `${attendanceChange} pts`}
                trend={changeTrend(attendance?.change ?? null)}
                hint={attendance?.sessions_recorded ? plural(attendance.sessions_recorded, "sesión registrada", "sesiones registradas") : undefined}
              />
              <KpiCard
                icon={Dumbbell} color="amber" title="Con Prueba Física" loading={loading} delay={0.1}
                value={physical?.players_confirmed ? `${physical.players_tested} de ${physical.players_confirmed}` : null}
                hint="Deportistas evaluados en el período"
              />
              <KpiCard
                icon={Trophy} color="red" title="Partidos" loading={loading} delay={0.15}
                value={matches ? String(matches.total) : null}
                hint="Según el calendario"
              />
            </div>

            <Tabs defaultValue="team" className="space-y-5">
              <TabsList className="bg-muted/60">
                <TabsTrigger value="team" className="text-xs gap-1.5"><Users className="w-3.5 h-3.5" />Equipo</TabsTrigger>
                <TabsTrigger value="individual" className="text-xs gap-1.5"><User className="w-3.5 h-3.5" />Individual</TabsTrigger>
                <TabsTrigger value="matches" className="text-xs gap-1.5"><Trophy className="w-3.5 h-3.5" />Partidos</TabsTrigger>
              </TabsList>

              {/* Team */}
              <TabsContent value="team">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass-card min-w-0 p-5">
                    <h3 className="font-semibold text-sm text-foreground mb-1">Perfil del Equipo</h3>
                    <p className="text-[11px] text-muted-foreground mb-4">Calificación promedio (1–10): hoy y al inicio del período</p>
                    {data ? <PillarsChart data={data} /> : <Skeleton className="h-[260px] w-full" />}
                  </motion.div>

                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }} className="glass-card min-w-0 p-5">
                    <h3 className="font-semibold text-sm text-foreground mb-1">Progreso Semanal</h3>
                    <p className="text-[11px] text-muted-foreground mb-4">Calificación promedio (1–10) por pilar, últimas 8 semanas</p>
                    {data ? <EvolutionChart data={data} /> : <Skeleton className="h-[260px] w-full" />}
                  </motion.div>
                </div>
                <p className="mt-3 text-[11px] text-muted-foreground">
                  Las pruebas físicas se miden en su propia unidad (segundos, centímetros…) y no entran en estos promedios. Sus resultados están en el perfil de cada deportista.
                </p>
              </TabsContent>

              {/* Individual */}
              <TabsContent value="individual">
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass-card overflow-hidden">
                  <div className="p-5 border-b border-border">
                    <h3 className="font-semibold text-sm text-foreground">Top Rendimiento</h3>
                    <p className="text-[11px] text-muted-foreground">Mejor promedio de calificaciones (1–10) hoy y su cambio en el período</p>
                  </div>
                  {!data ? (
                    <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
                  ) : data.top_players.length === 0 ? (
                    <Empty>Aún no hay deportistas calificados</Empty>
                  ) : (
                    <div className="divide-y divide-border">
                      {data.top_players.map((p, i) => <PlayerRow key={p.player_id} player={p} place={i + 1} />)}
                    </div>
                  )}
                </motion.div>
              </TabsContent>

              {/* Matches */}
              <TabsContent value="matches">
                {!matches ? (
                  <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
                ) : matches.items.length === 0 ? (
                  <div className="glass-card"><Empty>No hay partidos en este período</Empty></div>
                ) : (
                  <div className="space-y-3">
                    {matches.items.map((m, i) => <MatchCard key={m.id} match={m} index={i} />)}
                    {matches.total > matches.items.length && (
                      <p className="text-center text-xs text-muted-foreground">
                        Se muestran los {matches.items.length} más recientes de {matches.total}
                      </p>
                    )}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default Performance;
