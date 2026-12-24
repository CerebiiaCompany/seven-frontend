import { useEffect, useState } from "react";
import {
  CartesianGrid, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { formatMeasure } from "@/lib/playerHistory";

/** Respuesta de `/players/{id}/performance/`. */
export interface PlayerPerformance {
  /** 0-100; `null` = sin evaluar. */
  skills: { label: string; value: number | null }[];
  evolution: {
    id: string;
    name: string;
    measure: "rating" | "physical";
    unit: string;
    higher_is_better: boolean;
    points: { at: string; value: number }[];
  }[];
}

const HEIGHT = 250;
const COLOR = "hsl(var(--chart-1))";
const AXIS = "hsl(var(--muted-foreground))";
const EMPTY_SKILLS = ["Técnica", "Táctica", "Fuerza", "Velocidad", "Resistencia"].map((label) => ({ label, value: null }));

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
function ChartFrame({ emptyLabel, children }: { emptyLabel: string | null; children: React.ReactNode }) {
  return emptyLabel ? <div role="img" aria-label={emptyLabel}>{children}</div> : <>{children}</>;
}

function SkillsRadar({ skills }: { skills: PlayerPerformance["skills"] }) {
  const measured = skills.some((s) => s.value !== null);
  // Un radar necesita al menos tres ejes para tener forma.
  const data = skills.length >= 3 ? skills : EMPTY_SKILLS.map((s) => skills.find((k) => k.label === s.label) ?? s);
  const score = (label: string) => data.find((s) => s.label === label)?.value ?? null;
  return (
    <ChartFrame emptyLabel={measured ? null : "Gráfica vacía: el deportista aún no tiene evaluaciones"}>
      <ResponsiveContainer width="100%" height={HEIGHT}>
        <RadarChart data={data} outerRadius="76%">
          <PolarGrid stroke="hsl(var(--border))" />
          <PolarAngleAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: AXIS }}
            // Lo que no se ha evaluado se ve como "—", no como un cero.
            tickFormatter={(label: string) => (measured ? `${label} ${score(label)?.toLocaleString("es-CO") ?? "—"}` : label)}
          />
          <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} />
          {measured && (
            <Radar
              dataKey="value" stroke={COLOR} fill={COLOR} fillOpacity={0.2} strokeWidth={2} connectNulls isAnimationActive={false}
              dot={({ key, cx, cy, payload }) =>
                payload?.payload?.value == null ? <g key={key} /> : <circle key={key} cx={cx} cy={cy} r={3.5} fill={COLOR} />}
            />
          )}
        </RadarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

function EvolutionLine({ series }: { series: PlayerPerformance["evolution"][number] | undefined }) {
  const rating = !series || series.measure === "rating";
  return (
    <ChartFrame emptyLabel={series ? null : "Gráfica vacía: el deportista aún no tiene evaluaciones"}>
      <ResponsiveContainer width="100%" height={HEIGHT}>
        <LineChart data={series?.points ?? emptyMonths()} margin={{ left: -16, right: 12, top: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis
            dataKey="at" tick={{ fontSize: 12 }} stroke={AXIS} minTickGap={16}
            tickFormatter={series ? shortDate : (iso: string) => new Date(iso).toLocaleDateString("es-CO", { month: "short" })}
          />
          <YAxis tick={{ fontSize: 12 }} stroke={AXIS} domain={rating ? [0, 10] : ["auto", "auto"]} ticks={rating ? [0, 2, 4, 6, 8, 10] : undefined} tickFormatter={(v: number) => v.toLocaleString("es-CO")} />
          {series && (
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={longDate}
              formatter={(value: number) => [formatMeasure(value, series.measure, series.unit), series.name]}
            />
          )}
          {series && (
            <Line type="linear" dataKey="value" stroke={COLOR} strokeWidth={2} dot={{ r: 4, fill: COLOR }} isAnimationActive={false} />
          )}
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** Perfil de habilidades y evolución por prueba, con las evaluaciones reales del deportista. */
export function PlayerPerformanceCharts({ playerId }: { playerId: string }) {
  const [data, setData] = useState<PlayerPerformance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState("");

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    api
      .get<PlayerPerformance>(`/players/${playerId}/performance/`)
      .then((response) => { if (!cancelled) setData(response.data); })
      .catch((e) => { if (!cancelled) setError(apiErrorMessage(e, "No se pudo cargar esta gráfica")); });
    return () => { cancelled = true; };
  }, [playerId]);

  const series = data?.evolution.find((s) => s.id === selected) ?? data?.evolution[0];
  const chart = (content: (loaded: PlayerPerformance) => React.ReactNode) => {
    if (error) {
      return <p className="flex items-center justify-center px-4 text-center text-sm text-muted-foreground" style={{ height: HEIGHT }}>{error}</p>;
    }
    return data ? content(data) : <Skeleton className="w-full" style={{ height: HEIGHT }} />;
  };

  return (
    <div className="mb-6 grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-2">
      <section className="glass-card min-w-0 p-4 sm:p-5">
        <h3 className="font-display font-semibold text-foreground">Perfil de habilidades</h3>
        <p className="mb-3 text-xs text-muted-foreground">
          De 0 a 100. Técnica y táctica: promedio de sus calificaciones. Física: comparada con su categoría.
        </p>
        {chart((loaded) => <SkillsRadar skills={loaded.skills} />)}
      </section>

      <section className="glass-card min-w-0 p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display font-semibold text-foreground">Evolución</h3>
            <p className="text-xs text-muted-foreground">
              {series?.measure === "physical"
                ? `Valor en ${series.unit || "la unidad de la prueba"}${series.higher_is_better ? "" : " · menos es mejor"}`
                : "Calificación de 1 a 10"}
            </p>
          </div>
          {series && (
            <Select value={series.id} onValueChange={setSelected}>
              <SelectTrigger aria-label="Prueba" className="h-9 w-full sm:w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                {data.evolution.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}{s.measure === "physical" && s.unit ? ` (${s.unit})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        {chart(() => <EvolutionLine series={series} />)}
      </section>
    </div>
  );
}
