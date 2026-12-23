import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ListChecks } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PSYCHOLOGICAL_CATEGORY, categoryColor, categoryLabel } from "@/lib/exercises";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";

// `/exercises/player-results/{player_id}/`: el backend ya excluye SIEMPRE la
// metodología psicológica (resultados confidenciales) y acota al rol.
type MethodologyResult = {
  id: string;
  kind: "rating" | "physical";
  exercise_id: string;
  exercise: string;
  score: number | null;
  max_score: number | null;
  value: number | null;
  unit: string | null;
  group: string | null;
  recorded_at: string;
  recorded_by: string | null;
};

type MethodologyGroup = { methodology: string; label: string; results: MethodologyResult[] };
type PlayerMethodologyResultsResponse = { methodologies: MethodologyGroup[] };

const formatResult = (r: MethodologyResult) => {
  if (r.kind === "rating" && r.score !== null) return `${r.score}/${r.max_score ?? 10}`;
  if (r.value !== null) {
    const n = r.value.toLocaleString("es-CO", { maximumFractionDigits: 2 });
    return r.unit ? `${n} ${r.unit}` : n;
  }
  return "—";
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });

export function PlayerMethodologyResults({ playerId }: { playerId: string }) {
  const [groups, setGroups] = useState<MethodologyGroup[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    api
      .get<PlayerMethodologyResultsResponse>(`/exercises/player-results/${encodeURIComponent(playerId)}/`)
      .then(({ data }) => {
        if (cancelled) return;
        // Defensa adicional: el servidor ya la excluye.
        setGroups((data.methodologies ?? []).filter((g) => g.methodology !== PSYCHOLOGICAL_CATEGORY));
        setState("ready");
      })
      .catch((error) => {
        if (cancelled) return;
        setErrorMessage(apiErrorMessage(error, "No se pudieron cargar los resultados."));
        setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [playerId]);

  const total = groups.reduce((acc, g) => acc + g.results.length, 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.27 }}
      className="glass-card p-4 sm:p-5 mb-6 min-w-0"
    >
      <div className="flex items-center gap-2 mb-4">
        <ListChecks className="w-4 h-4 text-primary" />
        <h3 className="font-display font-semibold text-foreground">Resultados de metodologías</h3>
        {state === "ready" && total > 0 && <Badge variant="secondary" className="text-[10px]">{total}</Badge>}
      </div>

      {state === "loading" ? (
        <p className="text-sm text-muted-foreground">Cargando resultados...</p>
      ) : state === "error" ? (
        <p className="text-sm text-muted-foreground">{errorMessage}</p>
      ) : groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sin resultados registrados.</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
          {groups.map((g) => (
            <div key={g.methodology} className="rounded-xl border border-border/60 p-3 sm:p-4 min-w-0">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: categoryColor(g.methodology) }} />
                <p className="text-sm font-semibold text-foreground">{g.label || categoryLabel(g.methodology)}</p>
                <span className="text-xs text-muted-foreground">· {g.results.length}</span>
              </div>
              <ul className="divide-y divide-border/50">
                {g.results.map((r) => (
                  <li key={r.id} className="flex items-start justify-between gap-3 py-2.5 min-w-0">
                    <div className="min-w-0">
                      <p className="text-sm text-foreground break-words [overflow-wrap:anywhere]">
                        {r.exercise}
                        {r.group && <span className="text-xs text-muted-foreground"> · {r.group}</span>}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 break-words">
                        {formatDate(r.recorded_at)}
                        {r.recorded_by ? ` · ${r.recorded_by}` : ""}
                      </p>
                    </div>
                    <span className="text-sm font-display font-bold text-primary whitespace-nowrap">{formatResult(r)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}
