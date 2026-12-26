import { useEffect, useState } from "react";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from "recharts";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { CHART_AXIS, CHART_COLOR, CHART_HEIGHT, type PlayerPerformance } from "@/lib/playerPerformance";
import { ChartFrame, ChartState, EvolutionChart } from "./EvolutionChart";

const EMPTY_SKILLS = ["Técnica", "Táctica", "Fuerza", "Velocidad", "Resistencia"].map((label) => ({ label, value: null }));

function SkillsRadar({ skills }: { skills: PlayerPerformance["skills"] }) {
  const measured = skills.some((s) => s.value !== null);
  // Un radar necesita al menos tres ejes para tener forma.
  const data = skills.length >= 3 ? skills : EMPTY_SKILLS.map((s) => skills.find((k) => k.label === s.label) ?? s);
  const score = (label: string) => data.find((s) => s.label === label)?.value ?? null;
  return (
    <ChartFrame emptyLabel={measured ? null : "Gráfica vacía: el deportista aún no tiene evaluaciones"}>
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <RadarChart data={data} outerRadius="76%">
          <PolarGrid stroke="hsl(var(--border))" />
          <PolarAngleAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: CHART_AXIS }}
            // Lo que no se ha evaluado se ve como "—", no como un cero.
            tickFormatter={(label: string) => (measured ? `${label} ${score(label)?.toLocaleString("es-CO") ?? "—"}` : label)}
          />
          <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} />
          {measured && (
            <Radar
              dataKey="value" stroke={CHART_COLOR} fill={CHART_COLOR} fillOpacity={0.2} strokeWidth={2} connectNulls isAnimationActive={false}
              dot={({ key, cx, cy, payload }) =>
                payload?.payload?.value == null ? <g key={key} /> : <circle key={key} cx={cx} cy={cy} r={3.5} fill={CHART_COLOR} />}
            />
          )}
        </RadarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** Perfil de habilidades y evolución por prueba, con las evaluaciones reales del deportista. */
export function PlayerPerformanceCharts({ playerId }: { playerId: string }) {
  const [data, setData] = useState<PlayerPerformance | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="mb-6 grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-2">
      <section className="glass-card min-w-0 p-4 sm:p-5">
        <h3 className="font-display font-semibold text-foreground">Perfil de habilidades</h3>
        <p className="mb-3 text-xs text-muted-foreground">
          De 0 a 100. Técnica y táctica: promedio de sus calificaciones. Física: comparada con su categoría.
        </p>
        <ChartState error={error} loading={!data}>{data && <SkillsRadar skills={data.skills} />}</ChartState>
      </section>

      <section className="glass-card min-w-0 p-4 sm:p-5">
        <EvolutionChart title="Evolución" evolution={data?.evolution ?? null} error={error} />
      </section>
    </div>
  );
}
