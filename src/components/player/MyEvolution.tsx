import { useEffect, useState } from "react";
import { TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import type { EvolutionSeries } from "@/lib/playerPerformance";
import { EvolutionChart } from "./EvolutionChart";

/** Portal Futbolista: las evaluaciones del propio jugador, con la misma gráfica que su ficha. */
export function MyEvolution() {
  const [evolution, setEvolution] = useState<EvolutionSeries[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ evolution: EvolutionSeries[] }>("/players/me/performance/")
      .then(({ data }) => { if (!cancelled) setEvolution(data.evolution); })
      .catch((e) => { if (!cancelled) setError(apiErrorMessage(e, "No se pudo cargar esta gráfica")); });
    return () => { cancelled = true; };
  }, []);

  return (
    <Card className="min-w-0 p-4 sm:p-6">
      <EvolutionChart
        title={<span className="flex items-center gap-2"><TrendingUp className="h-4 w-4 text-primary" /> Evolución de rendimiento</span>}
        evolution={evolution}
        error={error}
        emptyHint="Aún no tienes evaluaciones registradas."
      />
    </Card>
  );
}
