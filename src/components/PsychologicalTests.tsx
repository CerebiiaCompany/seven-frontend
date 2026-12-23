import { useCallback, useEffect, useMemo, useState } from "react";
import { isAxiosError } from "axios";
import { Brain, CheckCircle2, Eye, History, Lock, Save, Target, Trash2, TrendingUp, Zap } from "lucide-react";
import {
  CartesianGrid, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import api from "@/lib/api";
import { toast } from "@/hooks/use-toast";

/**
 * Batería psicológica (`/api/v1/psychological-tests/`). Los resultados
 * son confidenciales: solo el psicólogo (de todos los deportistas) y el
 * propio deportista (los suyos, `GET me/` → `MyPsychologicalEvaluation`);
 * el backend responde 403 a admin, auxiliar y entrenador.
 *
 * Cada prueba (las sembradas y las creadas en "Nuevo ejercicio") es de uno de
 * dos tipos: `tep`, variables de 1 a 10 → promedio × 10 = %; o `percentage`,
 * un % directo de 0 a 100. Puede haber varias de cada tipo.
 */

export interface PsychResult {
  id: string;
  percentage: number;
  values: number[];
  recorded_by: string | null;
  created_at: string;
}

export interface PsychTest {
  exercise_id: string;
  name: string;
  description: string;
  group: string;
  kind: "tep" | "percentage";
  variables: string[];
  latest: PsychResult | null;
  history: PsychResult[];
}

export interface PsychEvaluation {
  player: { id: string; full_name: string };
  tests: PsychTest[];
}

interface RosterPlayer {
  id: string;
  full_name: string;
  photo: string | null;
}

const TEST_ICONS: Record<string, typeof Brain> = {
  "Fortaleza mental (TEP)": Brain,
  "Percepción visual": Eye,
  "Reacción visual": Zap,
  "Atención y concentración": Target,
};

const formatPercent = (value: number) => `${Number.isInteger(value) ? value : value.toFixed(1)}%`;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });

const apiErrorMessage = (error: unknown, fallback: string) => {
  if (isAxiosError(error)) {
    const message = error.response?.data?.error?.message;
    if (typeof message === "string" && message) return message;
  }
  return fallback;
};

/** Promedio × 10 de las variables mientras se escribe; `null` si falta alguna variable o hay valores fuera de 1-10. */
const tepPreview = (raw: string[], expected: number): number | null => {
  if (raw.length !== expected || raw.some((v) => v === "")) return null;
  const nums = raw.map(Number);
  if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 10)) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10 * 100) / 100;
};

const ResultHeadline = ({ test }: { test: PsychTest }) => (
  <div className="space-y-1.5">
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-2xl font-bold text-foreground">
        {test.latest ? formatPercent(test.latest.percentage) : "—"}
      </span>
      <span className="text-[11px] text-muted-foreground">
        {test.latest ? `Última: ${formatDate(test.latest.created_at)}` : "Sin evaluar"}
      </span>
    </div>
    <Progress value={test.latest?.percentage ?? 0} className="h-2" />
  </div>
);

const HistoryList = ({
  test, onDelete,
}: {
  test: PsychTest;
  onDelete?: (result: PsychResult) => void;
}) => {
  if (test.history.length === 0) return null;
  return (
    <div className="pt-3 border-t border-border/60">
      <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1 mb-2">
        <History className="w-3 h-3" />Historial ({test.history.length})
      </p>
      <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
        {test.history.map((h, i) => (
          <li key={h.id} className="flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className={i === 0 ? "font-semibold text-foreground" : "text-foreground"}>{formatPercent(h.percentage)}</span>
              <span className="text-muted-foreground"> · {formatDate(h.created_at)}{h.recorded_by ? ` · ${h.recorded_by}` : ""}</span>
              {test.kind === "tep" && h.values.length > 0 && (
                <p className="text-[10px] text-muted-foreground truncate" title={h.values.join(" · ")}>
                  Variables: {h.values.join(" · ")}
                </p>
              )}
            </div>
            {onDelete && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 flex-shrink-0 text-muted-foreground hover:text-destructive"
                aria-label="Eliminar evaluación"
                onClick={() => onDelete(h)}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Etiquetas cortas de las pruebas sembradas para los ejes del radar (los nombres completos no caben a 320–375px). */
const SHORT_LABEL: Record<string, string> = {
  "Fortaleza mental (TEP)": "Fortaleza mental",
  "Percepción visual": "Percepción",
  "Reacción visual": "Reacción",
  "Atención y concentración": "Atención",
};

const formatShortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", { day: "2-digit", month: "short" });

const TOOLTIP_CLASS = "rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md";

interface RadarPoint { name: string; value: number; evaluated: boolean }

const RadarTooltip = ({ active, payload }: { active?: boolean; payload?: { payload: RadarPoint }[] }) => {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className={TOOLTIP_CLASS}>
      <p className="font-medium">{point.name}</p>
      <p className="text-muted-foreground">{point.evaluated ? formatPercent(point.value) : "Sin evaluar"}</p>
    </div>
  );
};

interface EvolutionPoint { date: string; value: number }

const EvolutionTooltip = ({ active, payload }: { active?: boolean; payload?: { payload: EvolutionPoint }[] }) => {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className={TOOLTIP_CLASS}>
      <p className="font-medium">{formatPercent(point.value)}</p>
      <p className="text-muted-foreground">{formatDate(point.date)}</p>
    </div>
  );
};

/**
 * Resumen gráfico como el de la evaluación física: radar con el último % de
 * cada prueba y, debajo, la evolución en el tiempo de la prueba elegida.
 * Todo se calcula en el front a partir de `latest` e `history` de la API.
 */
const PsychCharts = ({ tests, plain = false }: { tests: PsychTest[]; plain?: boolean }) => {
  // `plain`: sin tarjeta "glass" propia, para montarse dentro de otra tarjeta.
  const box = plain ? "rounded-lg border p-4" : "glass-card p-5";
  const evaluated = tests.filter((t) => t.latest);
  const withHistory = tests.filter((t) => t.history.length > 0);
  const [selected, setSelected] = useState("");
  const current = withHistory.find((t) => t.exercise_id === selected) ?? withHistory[0] ?? null;

  const radarData: RadarPoint[] = tests.map((t) => ({
    name: t.name,
    value: t.latest?.percentage ?? 0,
    evaluated: !!t.latest,
  }));

  const evolutionData: EvolutionPoint[] = useMemo(
    () => (current
      ? [...current.history]
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((h) => ({ date: h.created_at, value: h.percentage }))
      : []),
    [current],
  );

  if (evaluated.length === 0) {
    return (
      <div className={box}>
        <p className="text-xs text-muted-foreground mb-2">Resultado general</p>
        <p className="text-sm text-muted-foreground py-8 text-center">Aún no hay evaluaciones</p>
      </div>
    );
  }

  // Los nombres de las pruebas creadas por el club pueden ser largos y se
  // recortarían junto al radar: se numeran los ejes y van completos en una lista.
  const numbered = tests.some((t) => !SHORT_LABEL[t.name]);
  const average = Math.round(
    (evaluated.reduce((sum, t) => sum + (t.latest?.percentage ?? 0), 0) / evaluated.length) * 10,
  ) / 10;

  return (
    <div className="space-y-5">
      <div className={box}>
        <p className="text-xs text-muted-foreground mb-2">Resultado general</p>
        <span className="text-3xl font-bold text-foreground">{formatPercent(average)}</span>
        <p className="text-[11px] text-muted-foreground mb-4">
          Promedio del último resultado de {evaluated.length} de {tests.length} pruebas
        </p>
        <ResponsiveContainer width="100%" height={220}>
          <RadarChart data={radarData} outerRadius="70%">
            <PolarGrid stroke="hsl(var(--border))" />
            <PolarAngleAxis
              dataKey="name"
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickFormatter={(name: string, i: number) => (numbered ? String(i + 1) : SHORT_LABEL[name])}
            />
            <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} />
            <Radar dataKey="value" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.25} strokeWidth={2} />
            <Tooltip content={<RadarTooltip />} />
          </RadarChart>
        </ResponsiveContainer>
        {numbered && (
          <ol className="mt-3 grid grid-cols-1 gap-1 text-[11px] text-muted-foreground list-decimal list-inside">
            {radarData.map((d) => (
              <li key={d.name}>{d.name}: <span className="font-semibold text-foreground">{d.evaluated ? formatPercent(d.value) : "sin evaluar"}</span></li>
            ))}
          </ol>
        )}
      </div>

      {current && (
        <div className={box}>
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="w-4 h-4 text-primary flex-shrink-0" />
            <p className="text-sm font-semibold text-foreground">Evolución</p>
          </div>
          <Select value={current.exercise_id} onValueChange={setSelected}>
            <SelectTrigger className="w-full h-9 text-xs" aria-label="Prueba a graficar"><SelectValue /></SelectTrigger>
            <SelectContent>
              {withHistory.map((t) => <SelectItem key={t.exercise_id} value={t.exercise_id}>{t.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="mt-4">
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={evolutionData} margin={{ top: 8, right: 12, bottom: 0, left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatShortDate}
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  stroke="hsl(var(--border))"
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={12}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  stroke="hsl(var(--border))"
                  tickLine={false}
                  width={52}
                />
                <Tooltip content={<EvolutionTooltip />} cursor={{ stroke: "hsl(var(--muted-foreground))", strokeDasharray: "3 3" }} />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  dot={{ r: 4, fill: "hsl(var(--primary))", stroke: "hsl(var(--card))", strokeWidth: 2 }}
                  activeDot={{ r: 6, fill: "hsl(var(--primary))", stroke: "hsl(var(--card))", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[11px] text-muted-foreground mt-2">
            {current.history.length === 1
              ? "Solo hay una evaluación; la línea aparece con la siguiente."
              : `${current.history.length} evaluaciones registradas`}
          </p>
        </div>
      )}
    </div>
  );
};

/**
 * Pantalla de la metodología psicológica: elegir deportista, registrar una
 * evaluación nueva (una o varias pruebas) y ver su último % e
 * historial por prueba.
 */
export const PsychologicalTestPanel = ({
  roster, rosterLoading, categoryId, groupId,
}: {
  roster: RosterPlayer[];
  rosterLoading: boolean;
  categoryId: string;
  groupId: string;
}) => {
  const [playerId, setPlayerId] = useState("");
  const [evaluation, setEvaluation] = useState<PsychEvaluation | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  // Calificaciones por prueba (exercise_id): puede haber varias con variables.
  const [tepValues, setTepValues] = useState<Record<string, string[]>>({});
  const [percentages, setPercentages] = useState<Record<string, string>>({});
  const [pendingDelete, setPendingDelete] = useState<PsychResult | null>(null);
  const [completion, setCompletion] = useState<{ total: number; players: Record<string, number> }>({
    total: 0, players: {},
  });

  useEffect(() => {
    if (!playerId && roster.length > 0) setPlayerId(roster[0].id);
  }, [roster, playerId]);

  const loadCompletion = useCallback(async () => {
    if (!categoryId) return;
    try {
      const { data } = await api.get<{ total: number; players: Record<string, number> }>("/psychological-tests/", {
        params: { category_id: categoryId, group_id: groupId || undefined },
      });
      setCompletion(data);
    } catch {
      // deja el avance vacío si falla, no bloquea la evaluación
    }
  }, [categoryId, groupId]);

  useEffect(() => { loadCompletion(); }, [loadCompletion]);

  const resetForm = (data: PsychEvaluation) => {
    setTepValues(Object.fromEntries(
      data.tests.filter((t) => t.kind === "tep").map((t) => [t.exercise_id, t.variables.map(() => "")]),
    ));
    setPercentages({});
  };

  const loadEvaluation = useCallback(async () => {
    if (!playerId) return;
    setLoading(true);
    try {
      const { data } = await api.get<PsychEvaluation>(`/psychological-tests/${playerId}/`);
      setEvaluation(data);
      resetForm(data);
    } catch {
      toast({ title: "No se pudo cargar la evaluación", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [playerId]);

  useEffect(() => { loadEvaluation(); }, [loadEvaluation]);

  const save = async () => {
    if (!evaluation || !playerId) return;
    const entries: { exercise_id: string; values?: number[]; percentage?: number }[] = [];
    for (const test of evaluation.tests) {
      if (test.kind === "tep") {
        const values = tepValues[test.exercise_id] ?? [];
        if (values.every((v) => v === "")) continue;
        if (tepPreview(values, test.variables.length) === null) {
          toast({ title: `${test.name}: califica todas las variables con valores enteros de 1 a 10`, variant: "destructive" });
          return;
        }
        entries.push({ exercise_id: test.exercise_id, values: values.map(Number) });
      } else {
        const raw = percentages[test.exercise_id] ?? "";
        if (raw === "") continue;
        const value = Number(raw);
        if (Number.isNaN(value) || value < 0 || value > 100) {
          toast({ title: `${test.name}: el puntaje va de 0 a 100%`, variant: "destructive" });
          return;
        }
        entries.push({ exercise_id: test.exercise_id, percentage: value });
      }
    }
    if (entries.length === 0) {
      toast({ title: "Ingresa al menos una prueba", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.post<PsychEvaluation>(`/psychological-tests/${playerId}/results/`, { entries });
      setEvaluation(data);
      resetForm(data);
      loadCompletion();
      toast({ title: "Evaluación registrada" });
    } catch (error) {
      toast({ title: apiErrorMessage(error, "No se pudo guardar la evaluación"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      await api.delete(`/psychological-tests/results/${pendingDelete.id}/`);
      toast({ title: "Evaluación eliminada" });
      await loadEvaluation();
      loadCompletion();
    } catch (error) {
      toast({ title: apiErrorMessage(error, "No se pudo eliminar la evaluación"), variant: "destructive" });
    } finally {
      setPendingDelete(null);
    }
  };

  const groups = evaluation
    ? Array.from(new Set(evaluation.tests.map((t) => t.group))).map((name) => ({
        name, tests: evaluation.tests.filter((t) => t.group === name),
      }))
    : [];

  return (
    <div className="space-y-5">
      <div className="glass-card p-5">
        <Label>Deportista</Label>
        {rosterLoading ? (
          <p className="text-sm text-muted-foreground mt-1.5">Cargando deportistas...</p>
        ) : roster.length === 0 ? (
          <p className="text-sm text-muted-foreground mt-1.5">No hay deportistas confirmados en esa categoría/grupo.</p>
        ) : (
          <Select value={playerId} onValueChange={setPlayerId}>
            <SelectTrigger className="mt-1.5 w-full sm:max-w-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {roster.map((p) => {
                const evaluated = completion.players[p.id] ?? 0;
                return (
                  <SelectItem key={p.id} value={p.id}>
                    <span className="inline-flex items-center gap-1.5">
                      <span>{p.full_name}</span>
                      {completion.total > 0 && evaluated === completion.total && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                      )}
                      {completion.total > 0 && evaluated > 0 && evaluated < completion.total && (
                        <span className="text-[10px] text-[hsl(var(--kpi-amber))] font-medium">
                          {evaluated}/{completion.total}
                        </span>
                      )}
                    </span>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        )}
      </div>

      {roster.length === 0 ? null : loading || !evaluation ? (
        <p className="text-sm text-muted-foreground">Cargando evaluación...</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-5 min-w-0">
            {groups.map((group) => (
              <section key={group.name} className="space-y-3">
                <h2 className="text-sm font-semibold text-foreground">{group.name}</h2>
                <div className={`grid grid-cols-1 gap-4 ${group.tests.length > 1 ? "md:grid-cols-2 2xl:grid-cols-3" : ""}`}>
                  {group.tests.map((test) => {
                    const Icon = TEST_ICONS[test.name] ?? Brain;
                    const preview = test.kind === "tep" ? tepPreview(tepValues[test.exercise_id] ?? [], test.variables.length) : null;
                    return (
                      <div key={test.exercise_id} className="glass-card p-5 space-y-4">
                        <div className="flex items-start gap-2">
                          <Icon className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <h3 className="font-semibold text-sm text-foreground break-words">{test.name}</h3>
                            <p className="text-[11px] text-muted-foreground">
                              {test.kind === "tep"
                                ? `${test.variables.length} ${test.variables.length === 1 ? "variable" : "variables"} de 1 a 10 · resultado = promedio × 10`
                                : "Puntaje directo de 0 a 100%"}
                            </p>
                          </div>
                        </div>

                        <ResultHeadline test={test} />

                        {test.kind === "tep" ? (
                          <div className="space-y-2">
                            <p className="text-[11px] font-medium text-muted-foreground">Nueva evaluación</p>
                            <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2">
                              {test.variables.map((variable, idx) => (
                                <label
                                  key={`${variable}-${idx}`}
                                  className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5"
                                >
                                  <span className="text-xs text-foreground min-w-0 break-words">{variable}</span>
                                  <Input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    max={10}
                                    step={1}
                                    placeholder="1-10"
                                    aria-label={`${test.name}: ${variable}`}
                                    className="w-16 h-8 text-center flex-shrink-0"
                                    value={tepValues[test.exercise_id]?.[idx] ?? ""}
                                    onChange={(e) => {
                                      const value = e.target.value;
                                      setTepValues((prev) => ({
                                        ...prev,
                                        [test.exercise_id]: test.variables.map((_, i) => (i === idx ? value : prev[test.exercise_id]?.[i] ?? "")),
                                      }));
                                    }}
                                  />
                                </label>
                              ))}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Resultado de esta evaluación:{" "}
                              <span className="font-semibold text-foreground">{preview !== null ? formatPercent(preview) : "—"}</span>
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-[11px] font-medium text-muted-foreground">Nueva evaluación</p>
                            <div className="relative">
                              <Input
                                type="number"
                                inputMode="decimal"
                                min={0}
                                max={100}
                                step="0.1"
                                placeholder="0-100"
                                aria-label={`${test.name} (%)`}
                                className="w-24 pr-7 text-right"
                                value={percentages[test.exercise_id] ?? ""}
                                onChange={(e) => {
                                  const value = e.target.value;
                                  setPercentages((prev) => ({ ...prev, [test.exercise_id]: value }));
                                }}
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground pointer-events-none">%</span>
                            </div>
                          </div>
                        )}

                        <HistoryList test={test} onDelete={setPendingDelete} />
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-[11px] text-muted-foreground">
                Cada vez que guardas se registra una evaluación nueva en el historial; solo se guardan las pruebas que llenaste.
              </p>
              <Button className="gap-2 w-full sm:w-auto" disabled={saving} onClick={save}>
                <Save className="w-4 h-4" />{saving ? "Guardando..." : "Guardar evaluación"}
              </Button>
            </div>
          </div>

          <div className="min-w-0 h-fit lg:sticky lg:top-5">
            <PsychCharts key={evaluation.player.id} tests={evaluation.tests} />
          </div>
        </div>
      )}

      <AlertDialog open={!!pendingDelete} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar esta evaluación?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete
                ? `Se quitará del historial el resultado de ${formatPercent(pendingDelete.percentage)} del ${formatDate(pendingDelete.created_at)}.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

/**
 * Resumen de solo lectura para el perfil del deportista: último % de cada
 * prueba e historial. Quien lo monta debe hacerlo solo para el psicólogo
 * (`canViewPsychologicalResults(role)`); el backend responde 403 a
 * cualquier otro rol del cuerpo técnico o administrativo.
 */
export const PsychologicalSummary = ({ playerId }: { playerId: string }) => {
  const [evaluation, setEvaluation] = useState<PsychEvaluation | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setEvaluation(null);
    setFailed(false);
    api
      .get<PsychEvaluation>(`/psychological-tests/${playerId}/`)
      .then(({ data }) => { if (!cancelled) setEvaluation(data); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [playerId]);

  return (
    <div className="glass-card p-5">
      <div className="flex items-center gap-2 mb-4">
        <Brain className="w-4 h-4 text-primary" />
        <h3 className="font-display font-semibold text-foreground">Evaluación psicológica</h3>
      </div>
      {failed ? (
        <p className="text-sm text-muted-foreground">No se pudo cargar la evaluación psicológica.</p>
      ) : !evaluation ? (
        <p className="text-sm text-muted-foreground">Cargando...</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {evaluation.tests.map((test) => (
            <div key={test.exercise_id} className="rounded-lg border p-4 space-y-3">
              <div>
                <p className="text-[11px] text-muted-foreground">{test.group}</p>
                <p className="text-sm font-medium text-foreground">{test.name}</p>
              </div>
              <ResultHeadline test={test} />
              <HistoryList test={test} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/** Aviso de confidencialidad para quien gestiona la metodología pero no ve resultados (admin). */
export const PsychologicalConfidentialNotice = () => (
  <div className="glass-card p-6 sm:p-8 text-center">
    <div className="w-12 h-12 rounded-xl bg-muted flex items-center justify-center mx-auto mb-4">
      <Lock className="w-6 h-6 text-muted-foreground" />
    </div>
    <h2 className="font-display font-semibold text-foreground">Resultados confidenciales</h2>
    <p className="text-sm text-muted-foreground mt-2 max-w-md mx-auto">
      Por confidencialidad, los resultados de las pruebas psicológicas solo los ven el psicólogo y el propio
      deportista. Puedes seguir gestionando la metodología y sus responsables desde Entrenadores.
    </p>
  </div>
);

/**
 * "Mi evaluación psicológica" en el Portal Futbolista: los resultados del
 * propio deportista (`GET /psychological-tests/me/`), con el último % de
 * cada prueba, las variables de la última evaluación de cada una y los gráficos.
 */
export const MyPsychologicalEvaluation = () => {
  const [evaluation, setEvaluation] = useState<PsychEvaluation | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get<PsychEvaluation>("/psychological-tests/me/")
      .then(({ data }) => { if (!cancelled) setEvaluation(data); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, []);

  const evaluated = evaluation?.tests.filter((t) => t.latest) ?? [];
  const withVariables = evaluated.filter((t) => t.kind === "tep" && (t.latest?.values.length ?? 0) > 0);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold flex items-center gap-2">
          <Brain className="w-4 h-4 text-primary" /> Mi evaluación psicológica
        </h3>
        <span className="text-[11px] text-muted-foreground flex items-center gap-1 text-right">
          <Lock className="w-3 h-3 flex-shrink-0" />Solo tú y tu psicólogo
        </span>
      </div>
      {failed ? (
        <p className="text-sm text-muted-foreground">No se pudo cargar tu evaluación psicológica.</p>
      ) : !evaluation ? (
        <p className="text-sm text-muted-foreground">Cargando...</p>
      ) : evaluated.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-4">Aún no tienes evaluaciones</p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {evaluation.tests.map((test) => (
              <div key={test.exercise_id} className="rounded-lg border p-4 space-y-3">
                <div>
                  <p className="text-[11px] text-muted-foreground">{test.group}</p>
                  <p className="text-sm font-medium text-foreground">{test.name}</p>
                </div>
                <ResultHeadline test={test} />
              </div>
            ))}
          </div>
          {withVariables.map((test) => (
            <div key={test.exercise_id} className="rounded-lg border p-4">
              <p className="text-sm font-medium text-foreground">{test.name}: variables de la última evaluación</p>
              <p className="text-[11px] text-muted-foreground mb-3">Cada variable va de 1 a 10</p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                {test.variables.map((name, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground min-w-0 break-words">{name}</span>
                    <span className="font-semibold text-foreground flex-shrink-0">{test.latest?.values[i] ?? "—"}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <PsychCharts tests={evaluation.tests} plain />
        </>
      )}
    </div>
  );
};
