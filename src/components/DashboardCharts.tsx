import { motion } from "framer-motion";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, Legend } from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import type { PerformanceMonth, WeeklyAttendanceDay } from "@/lib/dashboard";

const tooltipStyle = {
  background: "hsl(var(--popover))",
  border: "1px solid hsl(var(--border))",
  color: "hsl(var(--popover-foreground))",
  borderRadius: "8px",
  fontSize: "12px",
};

const PILLARS = [
  { key: "tecnica", name: "Técnica", color: "hsl(var(--chart-1))", gradient: "colorTecnica" },
  { key: "fisica", name: "Física", color: "hsl(var(--chart-2))", gradient: "colorFisica" },
  { key: "tactica", name: "Táctica", color: "hsl(var(--chart-3))", gradient: "colorTactica" },
] as const;

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** Ejes sin valores para los roles que no reciben la sección (llega en `null`). */
const emptyMonths = () => {
  const current = new Date().getMonth();
  return Array.from({ length: 6 }, (_, i) => ({ label: MONTHS[(current + 7 + i) % 12] }));
};
const emptyWeek = () => WEEKDAYS.map((day) => ({ day }));

/** Sin datos se dibuja la misma gráfica sin series; el motivo solo se anuncia a lectores de pantalla. */
function ChartFrame({ emptyLabel, children }: { emptyLabel: string | null; children: React.ReactNode }) {
  return emptyLabel ? <div role="img" aria-label={emptyLabel}>{children}</div> : <>{children}</>;
}

function ChartError({ height }: { height: number }) {
  return (
    <p className="flex items-center justify-center text-sm text-destructive text-center px-4" style={{ height }}>
      No se pudo cargar esta gráfica
    </p>
  );
}

interface PerformanceChartProps {
  data: PerformanceMonth[];
  scaleMax: number;
  loading?: boolean;
  failed?: boolean;
}

export function PerformanceChart({ data, scaleMax, loading = false, failed = false }: PerformanceChartProps) {
  const hasData = data.some((m) => m.tecnica !== null || m.fisica !== null || m.tactica !== null);
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.2 }}
      className="glass-card p-5"
    >
      <h3 className="font-display font-semibold text-foreground mb-1">Rendimiento Promedio</h3>
      <p className="text-xs text-muted-foreground mb-4">
        Calificación promedio (1–{scaleMax}) por pilar — Últimos 6 meses
      </p>
      {loading ? (
        <Skeleton className="h-[240px] w-full" />
      ) : failed ? (
        <ChartError height={240} />
      ) : (
        <ChartFrame emptyLabel={hasData ? null : "Gráfica vacía: sin calificaciones para mostrar en los últimos 6 meses"}>
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={data.length ? data : emptyMonths()} margin={{ left: -20, right: 8 }}>
              <defs>
                {PILLARS.map((p) => (
                  <linearGradient key={p.key} id={p.gradient} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={p.color} stopOpacity={0.2} />
                    <stop offset="95%" stopColor={p.color} stopOpacity={0} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
              <YAxis tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" domain={[0, scaleMax]} ticks={Array.from({ length: Math.floor(scaleMax / 2) + 1 }, (_, i) => i * 2)} />
              {hasData && (
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: number | string) => (typeof value === "number" ? value.toLocaleString("es-CO") : value)}
                />
              )}
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
              {PILLARS.map((p) => (
                <Area
                  key={p.key}
                  type="monotone"
                  dataKey={p.key}
                  name={p.name}
                  stroke={p.color}
                  fill={`url(#${p.gradient})`}
                  strokeWidth={2}
                  connectNulls
                  dot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--card))", fill: p.color }}
                  activeDot={{ r: 5 }}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </ChartFrame>
      )}
    </motion.div>
  );
}

interface AttendanceChartProps {
  data: WeeklyAttendanceDay[];
  loading?: boolean;
  failed?: boolean;
}

export function AttendanceChart({ data, loading = false, failed = false }: AttendanceChartProps) {
  const hasData = data.some((d) => d.rate !== null);
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.35 }}
      className="glass-card p-5"
    >
      <h3 className="font-display font-semibold text-foreground mb-1">Asistencia Semanal</h3>
      <p className="text-xs text-muted-foreground mb-4">Porcentaje por día — semana en curso</p>
      {loading ? (
        <Skeleton className="h-[200px] w-full" />
      ) : failed ? (
        <ChartError height={200} />
      ) : (
        <ChartFrame emptyLabel={hasData ? null : "Gráfica vacía: sin asistencia para mostrar esta semana"}>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={data.length ? data : emptyWeek()} margin={{ left: -20, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
              <YAxis tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" domain={[0, 100]} />
              {hasData && (
                <Tooltip
                  contentStyle={tooltipStyle}
                  cursor={{ fill: "hsl(var(--muted) / 0.4)" }}
                  formatter={(value: number, _name, item) => [
                    `${value} % (${item.payload.sessions} ${item.payload.sessions === 1 ? "sesión" : "sesiones"})`,
                    "Asistencia",
                  ]}
                />
              )}
              <Bar dataKey="rate" fill="hsl(var(--chart-1))" radius={[4, 4, 0, 0]} name="Asistencia %" maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      )}
    </motion.div>
  );
}
