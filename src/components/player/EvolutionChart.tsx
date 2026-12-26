import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMeasure } from "@/lib/playerHistory";
import { CHART_AXIS, CHART_COLOR, CHART_HEIGHT, type EvolutionSeries } from "@/lib/playerPerformance";

const tooltipStyle = {
  background: "hsl(var(--popover))",
  border: "1px solid hsl(var(--border))",
  color: "hsl(var(--popover-foreground))",
  borderRadius: "8px",
  fontSize: "12px",
};

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
const longDate = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** Eje de la gráfica vacía: los últimos seis meses, sin ningún valor. */
const emptyMonths = () => {
  const now = new Date();
  return Array.from({ length: 6 }, (_, i) => ({ at: new Date(now.getFullYear(), now.getMonth() - 5 + i, 1).toISOString() }));
};

/** Sin datos se dibujan solo los ejes; el motivo se anuncia a lectores de pantalla. */
export function ChartFrame({ emptyLabel, children }: { emptyLabel: string | null; children: React.ReactNode }) {
  return emptyLabel ? <div role="img" aria-label={emptyLabel}>{children}</div> : <>{children}</>;
}

/** Error, carga o la gráfica, siempre con la misma altura. */
export function ChartState({ error, loading, children }: { error: string | null; loading: boolean; children: React.ReactNode }) {
  if (error) {
    return <p className="flex items-center justify-center px-4 text-center text-sm text-muted-foreground" style={{ height: CHART_HEIGHT }}>{error}</p>;
  }
  return loading ? <Skeleton className="w-full" style={{ height: CHART_HEIGHT }} /> : <>{children}</>;
}

function EvolutionLine({ series }: { series: EvolutionSeries | undefined }) {
  const rating = !series || series.measure === "rating";
  return (
    <ChartFrame emptyLabel={series ? null : "Gráfica vacía: el deportista aún no tiene evaluaciones"}>
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <LineChart data={series?.points ?? emptyMonths()} margin={{ left: -16, right: 12, top: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis
            dataKey="at" tick={{ fontSize: 12 }} stroke={CHART_AXIS} minTickGap={16}
            tickFormatter={series ? shortDate : (iso: string) => new Date(iso).toLocaleDateString("es-CO", { month: "short" })}
          />
          <YAxis tick={{ fontSize: 12 }} stroke={CHART_AXIS} domain={rating ? [0, 10] : ["auto", "auto"]} ticks={rating ? [0, 2, 4, 6, 8, 10] : undefined} tickFormatter={(v: number) => v.toLocaleString("es-CO")} />
          {series && (
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={longDate}
              formatter={(value: number) => [formatMeasure(value, series.measure, series.unit), series.name]}
            />
          )}
          {series && (
            <Line type="linear" dataKey="value" stroke={CHART_COLOR} strokeWidth={2} dot={{ r: 4, fill: CHART_COLOR }} isAnimationActive={false} />
          )}
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

interface EvolutionChartProps {
  title: React.ReactNode;
  /** `null` = cargando. */
  evolution: EvolutionSeries[] | null;
  error: string | null;
  /** Texto bajo el título cuando no hay evaluaciones. */
  emptyHint?: string;
}

/** Evolución de las evaluaciones reales de un deportista, prueba por prueba. */
export function EvolutionChart({ title, evolution, error, emptyHint }: EvolutionChartProps) {
  const [selected, setSelected] = useState("");
  const series = evolution?.find((s) => s.id === selected) ?? evolution?.[0];
  return (
    <>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display font-semibold text-foreground">{title}</h3>
          <p className="text-xs text-muted-foreground">
            {series?.measure === "physical"
              ? `Valor en ${series.unit || "la unidad de la prueba"}${series.higher_is_better ? "" : " · menos es mejor"}`
              : (evolution && !series && emptyHint) || "Calificación de 1 a 10"}
          </p>
        </div>
        {evolution && series && (
          <Select value={series.id} onValueChange={setSelected}>
            <SelectTrigger aria-label="Prueba" className="h-9 w-full sm:w-52"><SelectValue /></SelectTrigger>
            <SelectContent>
              {evolution.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}{s.measure === "physical" && s.unit ? ` (${s.unit})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <ChartState error={error} loading={!evolution}><EvolutionLine series={series} /></ChartState>
    </>
  );
}
