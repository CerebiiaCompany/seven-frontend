import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Activity, ArrowLeft, CheckCircle2, HeartPulse, Pencil, Save, User, Users, Zap } from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { NoAssignedCategories } from "@/components/NoAssignedCategories";
import { useAuth } from "@/contexts/AuthContext";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { EvaluationCategory, fetchEvaluationCategories, isPlayerInCharge } from "@/lib/evaluationCategories";
import { toast } from "@/hooks/use-toast";
import {
  PhysicalLevel, groupPillarAverages, metricCounts, physicalGroupScore, physicalLevel, physicalOverall, physicalTScore,
} from "@/lib/physicalScore";

// ---------------------------------------------------------------------------
// Tipos (respuestas de /api/v1/physical-tests/)
// ---------------------------------------------------------------------------

interface NamedRef {
  id: string;
  name: string;
}

interface PlayerOption {
  id: string;
  full_name: string;
  category: NamedRef | null;
  group: NamedRef | null;
}

interface PhysicalTestMetricData {
  exercise_id: string;
  name: string;
  unit: string;
  weight: number;
  higher_is_better: boolean;
  value: number | null;
  /** Día del resultado y si es de hoy, según el servidor (hora de Bogotá). */
  recorded_on?: string | null;
  recorded_today?: boolean;
  t_score: number | null;
  percentage: number | null;
  /** false: no entra en el puntaje mientras el deportista no tenga puntaje en ella. */
  counts_when_missing?: boolean;
}

interface PhysicalTestGroupData {
  name: string;
  /** false: ninguna prueba del pilar cuenta aún para este deportista. */
  counted?: boolean;
  weight: number;
  score: number;
  level: PhysicalLevel;
  metrics: PhysicalTestMetricData[];
}

interface PhysicalTestEvaluation {
  player: { id: string; full_name: string };
  groups: PhysicalTestGroupData[];
  overall: { percentage: number; level: PhysicalLevel };
  radar: { group: string; value: number }[];
}

interface PhysicalSummaryRow {
  player: { id: string; full_name: string; category: NamedRef | null; group: NamedRef | null };
  filled: number;
  last_recorded_at: string | null;
  overall: { percentage: number; level: PhysicalLevel };
  /** `measured_score`: solo pruebas con puntaje (null si ninguna); en `score` las que faltan cuentan 0. */
  groups: { name: string; score: number; level: PhysicalLevel; measured_score?: number | null }[];
}

interface PhysicalSummary {
  total_metrics: number;
  groups: string[];
  evaluations: PhysicalSummaryRow[];
}

const METHODOLOGY = "fisico";
const ALL = "all";

const GROUP_ICONS: Record<string, typeof Activity> = {
  Fuerza: Activity,
  Velocidad: Zap,
  Resistencia: HeartPulse,
};

const LEVEL_LABEL: Record<PhysicalLevel, string> = { bajo: "Bajo", medio: "Medio", alto: "Alto" };
const LEVEL_BADGE: Record<PhysicalLevel, string> = {
  bajo: "text-destructive bg-destructive/15",
  medio: "text-[hsl(var(--kpi-amber))] bg-[hsl(var(--kpi-amber))]/15",
  alto: "text-primary bg-primary/15",
};
const LEVEL_LEGEND = "0–50% Bajo · 51–80% Medio · 81–100% Alto";

const TOOLTIP_STYLE = {
  background: "hsl(var(--popover))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 8,
  fontSize: 12,
  color: "hsl(var(--popover-foreground))",
};

const LevelBadge = ({ level, className = "" }: { level: PhysicalLevel; className?: string }) => (
  <Badge className={`border-0 hover:bg-transparent ${LEVEL_BADGE[level]} ${className}`}>{LEVEL_LABEL[level]}</Badge>
);

/** Puntaje y nivel de un pilar, o "Sin puntaje" si aún no cuenta para el deportista o está sin llenar. */
const PillarScore = ({ group, blank = false }: { group: PhysicalTestGroupData; blank?: boolean }) => {
  const hidden = blank || group.counted === false;
  return (
    <span
      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${
        hidden ? "text-muted-foreground bg-muted" : LEVEL_BADGE[group.level]
      }`}
    >
      {hidden ? "Sin puntaje" : `${group.score}% · ${LEVEL_LABEL[group.level]}`}
    </span>
  );
};

const playerLabel = (p: PlayerOption) => (p.category ? `${p.full_name} · ${p.category.name}` : p.full_name);

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" }) : "—";

const CATEGORY_MEAN = 50;

const PillarTick = ({ x, y, textAnchor, payload, data }: {
  x?: number;
  y?: number;
  textAnchor?: "start" | "middle" | "end";
  payload?: { value: string };
  data: { attr: string; value: number }[];
}) => (
  // El de arriba (el único centrado) sube para dejar libre el "100" de la escala.
  <text x={x} y={y} textAnchor={textAnchor} fontSize={11} fill="hsl(var(--muted-foreground))">
    <tspan x={x} dy={textAnchor === "middle" ? "-2em" : "-0.4em"}>{payload?.value}</tspan>
    <tspan x={x} dy="1.25em" fontWeight={700} fill="hsl(var(--foreground))">
      {data.find((d) => d.attr === payload?.value)?.value ?? "—"}%
    </tspan>
  </text>
);

/**
 * Triángulo por pilares (0-100 %), con el valor de cada eje escrito. La escala
 * va sobre el eje vertical, hacia el primer pilar. `reference` dibuja la media
 * de la categoría: por la fórmula, un valor igual a la media da siempre 50 %.
 */
const PillarRadar = ({ data, height = 220, reference = false }: {
  data: { attr: string; value: number }[];
  height?: number;
  reference?: boolean;
}) => (
  <ResponsiveContainer width="100%" height={height}>
    <RadarChart data={data.map((d) => ({ ...d, reference: CATEGORY_MEAN }))} cy="58%" outerRadius="68%">
      <PolarGrid stroke="hsl(var(--border))" />
      <PolarAngleAxis dataKey="attr" tick={<PillarTick data={data} />} />
      <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} />
      <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: number, name: string) => [`${v}%`, name]} />
      {reference && (
        <Radar name="Media de la categoría" dataKey="reference" stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" fill="none" />
      )}
      <Radar name="Puntaje" dataKey="value" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.25} strokeWidth={2} />
    </RadarChart>
  </ResponsiveContainer>
);

/** Todos los deportistas confirmados (recorre la paginación de /players/). */
const fetchConfirmedPlayers = async (): Promise<PlayerOption[]> => {
  const all: PlayerOption[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const { data } = await api.get<{ results: PlayerOption[]; next: string | null }>("/players/", {
      params: { status: "confirmed", page, page_size: 100 },
    });
    all.push(...data.results);
    if (!data.next) break;
  }
  return all.sort((a, b) => a.full_name.localeCompare(b.full_name, "es"));
};

// ---------------------------------------------------------------------------
// Pestaña "Evaluar"
// ---------------------------------------------------------------------------

/**
 * Con qué abre un campo: solo con lo registrado hoy, para que otro día la
 * prueba se aplique desde cero. Un backend sin `recorded_today` no permite
 * saberlo y se muestra el valor, como antes.
 */
const initialValue = (m: PhysicalTestMetricData): string =>
  m.value !== null && m.recorded_today !== false ? String(m.value) : "";

const initialValues = (evaluation: PhysicalTestEvaluation): Record<string, string> =>
  Object.fromEntries(evaluation.groups.flatMap((g) => g.metrics.map((m) => [m.exercise_id, initialValue(m)])));

const toNumber = (raw: string) => (raw === "" || Number.isNaN(Number(raw)) ? null : Number(raw));

/** ¿Se escribió o se borró algo en el campo desde que se cargó? */
const isEdited = (m: PhysicalTestMetricData, raw: string) => toNumber(raw) !== toNumber(initialValue(m));

const REFRESH_MS = 10 * 60 * 1000;

const EvaluarTab = ({
  categories, players, playersLoading, categoryId, onCategoryChange, groupId, onGroupChange, playerId,
  onPlayerChange, onSaved,
}: {
  categories: EvaluationCategory[];
  players: PlayerOption[];
  playersLoading: boolean;
  categoryId: string;
  onCategoryChange: (id: string) => void;
  groupId: string;
  onGroupChange: (id: string) => void;
  playerId: string;
  onPlayerChange: (id: string) => void;
  onSaved: () => void;
}) => {
  const selectedCategory = categories.find((c) => c.id === categoryId) ?? null;
  const roster = useMemo(
    () => players.filter((p) => p.category?.id === categoryId && (!groupId || p.group?.id === groupId)),
    [players, categoryId, groupId],
  );

  useEffect(() => {
    if (playersLoading) return;
    if (!roster.some((p) => p.id === playerId)) onPlayerChange(roster[0]?.id ?? "");
  }, [roster, playerId, playersLoading, onPlayerChange]);

  // Avance por deportista (cuántas pruebas tiene registradas) para el selector.
  const [completion, setCompletion] = useState<{ total: number; players: Record<string, number> }>({ total: 0, players: {} });
  const loadCompletion = useCallback(async () => {
    if (!categoryId) return;
    try {
      const { data } = await api.get<{ total: number; players: Record<string, number> }>("/physical-tests/", {
        params: { methodology: METHODOLOGY, category_id: categoryId, group_id: groupId || undefined },
      });
      setCompletion(data);
    } catch {
      // sin avance no se bloquea la evaluación
    }
  }, [categoryId, groupId]);
  useEffect(() => { loadCompletion(); }, [loadCompletion]);

  const [evaluation, setEvaluation] = useState<PhysicalTestEvaluation | null>(null);
  const [samples, setSamples] = useState<Record<string, number[]>>({});
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Deportista en pantalla: una respuesta que llega tarde no se aplica a otro.
  const playerRef = useRef(playerId);
  playerRef.current = playerId;
  const evaluationRef = useRef(evaluation);
  evaluationRef.current = evaluation;
  const savingRef = useRef(false);

  const fetchEvaluation = useCallback(async (id: string) => {
    const params = { methodology: METHODOLOGY };
    const [evalRes, normsRes] = await Promise.all([
      api.get<PhysicalTestEvaluation>(`/physical-tests/${id}/`, { params }),
      api.get<{ samples: Record<string, number[]> }>(`/physical-tests/${id}/norms/`, { params }),
    ]);
    return { evaluation: evalRes.data, samples: normsRes.data.samples };
  }, []);

  useEffect(() => {
    setEvaluation(null);
    setValues({});
    if (!playerId) return;
    let cancelled = false;
    setLoading(true);
    fetchEvaluation(playerId)
      .then((data) => {
        if (cancelled) return;
        setEvaluation(data.evaluation);
        setValues(initialValues(data.evaluation));
        setSamples(data.samples);
      })
      .catch((error) => { if (!cancelled) toast({ title: apiErrorMessage(error, "No se pudo cargar la evaluación"), variant: "destructive" }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [playerId, fetchEvaluation]);

  // Una página que queda abierta puede pasar de un día a otro: al volver a ella
  // (y cada cierto tiempo) se pregunta al servidor. Los campos sin tocar toman
  // el estado nuevo, vacío si ya es otro día; lo que se esté escribiendo queda.
  useEffect(() => {
    if (!playerId) return;
    let cancelled = false;
    const refresh = async () => {
      const before = evaluationRef.current;
      if (document.visibilityState !== "visible" || !before || savingRef.current) return;
      try {
        const data = await fetchEvaluation(playerId);
        // Si entretanto se guardó o se cambió de deportista, esto ya es viejo.
        if (cancelled || savingRef.current || evaluationRef.current !== before) return;
        const old = new Map(before.groups.flatMap((g) => g.metrics.map((m) => [m.exercise_id, m] as const)));
        setEvaluation(data.evaluation);
        setSamples(data.samples);
        setValues((current) => {
          const next = initialValues(data.evaluation);
          Object.keys(next).forEach((id) => {
            const m = old.get(id);
            if (m && isEdited(m, current[id] ?? "")) next[id] = current[id] ?? "";
          });
          return next;
        });
      } catch {
        // se reintenta al volver a la página; lo escrito no se pierde
      }
    };
    const timer = window.setInterval(refresh, REFRESH_MS);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [playerId, fetchEvaluation]);

  // Valores mostrados: los del servidor si el campo no cambió; si cambió, la
  // vista previa en vivo con la misma fórmula (lib/physicalScore.ts). Una prueba
  // en blanco con resultado de otro día no se muestra, pero sí cuenta en el
  // puntaje: al guardar se conserva y el servidor la incluye.
  const view = useMemo(() => {
    if (!evaluation) return null;
    let anyDirty = false;
    const groups = evaluation.groups.map((g) => {
      let groupDirty = false;
      const metrics = g.metrics.map((m) => {
        const raw = values[m.exercise_id] ?? "";
        if (!isEdited(m, raw)) return { ...m };
        const num = toNumber(raw);
        groupDirty = true;
        const live = num === null ? null : physicalTScore(num, [...(samples[m.exercise_id] ?? []), num], m.higher_is_better);
        return { ...m, t_score: live?.t_score ?? null, percentage: live?.percentage ?? null };
      });
      if (!groupDirty) return { ...g, metrics };
      anyDirty = true;
      const score = physicalGroupScore(metrics);
      return { ...g, metrics, score: score ?? 0, counted: score !== null, level: physicalLevel(score ?? 0) };
    });
    if (!anyDirty) return { groups, overall: evaluation.overall, dirty: false };
    const counted = groups.filter((g) => g.counted !== false);
    const pct = physicalOverall(counted.map((g) => g.score));
    return {
      groups: groups.map((g) => ({ ...g, weight: g.counted === false ? 0 : Math.round(1000 / counted.length) / 10 })),
      overall: { percentage: pct, level: physicalLevel(pct) },
      dirty: true,
    };
  }, [evaluation, values, samples]);

  const metrics = evaluation?.groups.flatMap((g) => g.metrics) ?? [];
  const isBlank = (m: PhysicalTestMetricData) => !values[m.exercise_id];
  const formBlank = metrics.every(isBlank);
  const keepsOlder = !formBlank && metrics.some((m) => m.recorded_today === false && m.value !== null && isBlank(m));
  // Solo mientras no haya nada de hoy: después ya no sería la última.
  const lastEvaluation = metrics.some((m) => m.recorded_today)
    ? null
    : metrics.reduce<string | null>((last, m) => (m.recorded_on && (!last || m.recorded_on > last) ? m.recorded_on : last), null);

  const saveEvaluation = async () => {
    if (!playerId || !evaluation) return;
    // Solo lo que cambió: así un campo vacío no borra el resultado de otro día
    // ni se vuelve a registrar como de hoy un valor que quedó en pantalla.
    const entries = metrics
      .filter((m) => isEdited(m, values[m.exercise_id] ?? ""))
      .map((m) => ({ exercise_id: m.exercise_id, value: toNumber(values[m.exercise_id] ?? "") }));
    if (entries.length === 0) {
      toast({ title: formBlank ? "Escribe al menos un resultado" : "No hay cambios por guardar" });
      return;
    }
    setSaving(true);
    savingRef.current = true;
    try {
      const { data } = await api.put<PhysicalTestEvaluation>(`/physical-tests/${playerId}/`, { methodology: METHODOLOGY, entries });
      if (playerRef.current === playerId) {
        setEvaluation(data);
        setValues(initialValues(data));
      }
      loadCompletion();
      onSaved();
      toast({ title: "Evaluación guardada" });
    } catch (error) {
      toast({ title: apiErrorMessage(error, "No se pudo guardar la evaluación"), variant: "destructive" });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const hasGroups = (selectedCategory?.groups.length ?? 0) > 0;

  return (
    <div className="space-y-4">
      <div className={`glass-card p-4 grid grid-cols-1 gap-3 ${hasGroups ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        <div>
          <label className="text-xs font-medium text-foreground mb-1 block">Deportista</label>
          <Select value={playerId} onValueChange={onPlayerChange} disabled={playersLoading || roster.length === 0}>
            <SelectTrigger>
              <SelectValue
                placeholder={playersLoading ? "Cargando deportistas..." : roster.length === 0 ? "Sin deportistas confirmados" : "Selecciona un deportista"}
              />
            </SelectTrigger>
            <SelectContent>
              {roster.map((p) => {
                const filled = completion.players[p.id] ?? 0;
                return (
                  <SelectItem key={p.id} value={p.id}>
                    <span className="inline-flex items-center gap-1.5">
                      <span>{playerLabel(p)}</span>
                      {completion.total > 0 && filled === completion.total && <CheckCircle2 className="w-3.5 h-3.5 text-primary" />}
                      {completion.total > 0 && filled > 0 && filled < completion.total && (
                        <span className="text-[10px] text-[hsl(var(--kpi-amber))] font-medium">{filled}/{completion.total}</span>
                      )}
                    </span>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-xs font-medium text-foreground mb-1 block">Categoría / edad (baremo)</label>
          <Select value={categoryId} onValueChange={onCategoryChange} disabled={categories.length === 0}>
            <SelectTrigger><SelectValue placeholder="Selecciona una categoría" /></SelectTrigger>
            <SelectContent>
              {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {hasGroups && (
          <div>
            <label className="text-xs font-medium text-foreground mb-1 block">Grupo</label>
            <Select value={groupId || ALL} onValueChange={(v) => onGroupChange(v === ALL ? "" : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{selectedCategory?.whole ? "Todos los grupos" : "Todos mis grupos"}</SelectItem>
                {selectedCategory?.groups.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {!playerId ? (
        <div className="glass-card p-8 text-center text-sm text-muted-foreground">
          {playersLoading ? "Cargando deportistas..." : "No hay deportistas confirmados en esta categoría/grupo."}
        </div>
      ) : loading || !view ? (
        <div className="glass-card p-8 text-center text-sm text-muted-foreground">
          {loading ? "Cargando evaluación..." : "No se pudo cargar la evaluación."}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            {view.groups.map((g) => {
              const Icon = GROUP_ICONS[g.name] ?? Activity;
              return (
                <div key={g.name} className="glass-card p-4">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 text-primary flex-shrink-0" />
                      <h3 className="font-display font-semibold text-foreground">{g.name}</h3>
                      <span className="text-[11px] text-muted-foreground">Ponderación {g.weight}%</span>
                    </div>
                    <PillarScore group={g} blank={g.metrics.every(isBlank)} />
                  </div>
                  <div className="space-y-2">
                    {g.metrics.map((m) => {
                      const raw = values[m.exercise_id] ?? "";
                      const tScore = raw ? m.t_score : null;
                      const percentage = raw ? m.percentage : null;
                      return (
                        <div key={m.exercise_id} className="grid grid-cols-[1fr_110px_70px] sm:grid-cols-[1fr_130px_80px_80px] items-center gap-2">
                          <div className="min-w-0">
                            <p className="text-sm text-foreground break-words">{m.name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              Peso {m.weight} % · {m.higher_is_better ? "mayor es mejor" : "menor es mejor"}
                              {!metricCounts(m) && " · aún no cuenta"}
                            </p>
                          </div>
                          <div className="relative">
                            <Input
                              type="number"
                              step="0.01"
                              inputMode="decimal"
                              placeholder={m.unit}
                              aria-label={`${m.name} (${m.unit})`}
                              // La unidad (hasta 10 caracteres) va dentro del campo.
                              style={raw ? { paddingRight: `${Math.max(2.5, 1.1 + m.unit.length * 0.42)}rem` } : undefined}
                              value={raw}
                              onChange={(e) => setValues((v) => ({ ...v, [m.exercise_id]: e.target.value }))}
                            />
                            {raw && (
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground pointer-events-none">
                                {m.unit}
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-muted-foreground text-right">
                            {tScore !== null ? `T ${tScore}` : "T —"}
                            <span className="sm:hidden block font-semibold text-foreground">
                              {percentage !== null ? `${percentage}%` : "—"}
                            </span>
                          </span>
                          <span className="hidden sm:block text-xs font-semibold text-foreground text-right">
                            {percentage !== null ? `${percentage}%` : "—"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <p className="text-[11px] text-muted-foreground">
              Fórmula: T = 50 + 10 × (valor − media) / DE de los valores registrados en la categoría del deportista
              (invertida en pruebas donde menor es mejor). El % es el percentil de ese T en la curva normal; se calcula
              cuando la categoría tiene al menos 2 registros en la prueba. Cada pilar es el promedio ponderado de sus
              pruebas y el resultado general el promedio de los pilares. Las pruebas creadas por el club cuentan cuando el
              deportista ya tiene puntaje en ellas.
            </p>
          </div>

          <div className="glass-card p-4 space-y-3 h-fit lg:sticky lg:top-5">
            <p className="text-xs text-muted-foreground">Resultado general</p>
            {formBlank ? (
              <>
                <span className="block text-4xl font-display font-bold text-muted-foreground">—</span>
                <p className="text-sm text-muted-foreground">Escribe los resultados de hoy para ver el puntaje.</p>
              </>
            ) : (
              <>
                <div className="flex items-end gap-2">
                  <span className="text-4xl font-display font-bold text-foreground">{view.overall.percentage} %</span>
                  <LevelBadge level={view.overall.level} className="mb-1" />
                </div>
                <p className="text-[11px] text-muted-foreground">{LEVEL_LEGEND}</p>
                <PillarRadar data={view.groups.map((g) => ({ attr: g.name, value: g.score }))} />
              </>
            )}
            {lastEvaluation && (
              // Mediodía: que la zona horaria del navegador no corra el día.
              <p className="text-[11px] text-muted-foreground">Última evaluación: {formatDate(`${lastEvaluation}T12:00:00`)}</p>
            )}
            {keepsOlder && (
              <p className="text-[11px] text-muted-foreground">
                Las pruebas en blanco conservan su último resultado y cuentan en este puntaje.
              </p>
            )}
            {view.dirty && (
              <p className="text-[11px] text-[hsl(var(--kpi-amber))]">Vista previa: guarda para registrar los cambios.</p>
            )}
            <Button className="w-full gap-2" disabled={saving} onClick={saveEvaluation}>
              <Save className="w-4 h-4" />{saving ? "Guardando..." : "Guardar evaluación"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Pestaña "Individual"
// ---------------------------------------------------------------------------

const IndividualTab = ({
  players, playersLoading, playerId, onPlayerChange, refreshKey, onEdit,
}: {
  players: PlayerOption[];
  playersLoading: boolean;
  playerId: string;
  onPlayerChange: (id: string) => void;
  refreshKey: number;
  onEdit: (player: PlayerOption) => void;
}) => {
  const [evaluation, setEvaluation] = useState<PhysicalTestEvaluation | null>(null);
  const [loading, setLoading] = useState(false);
  const player = players.find((p) => p.id === playerId) ?? null;

  useEffect(() => {
    if (!playerId) { setEvaluation(null); return; }
    let cancelled = false;
    setLoading(true);
    api.get<PhysicalTestEvaluation>(`/physical-tests/${playerId}/`, { params: { methodology: METHODOLOGY } })
      .then(({ data }) => { if (!cancelled) setEvaluation(data); })
      .catch((error) => { if (!cancelled) toast({ title: apiErrorMessage(error, "No se pudo cargar la evaluación"), variant: "destructive" }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [playerId, refreshKey]);

  const recorded = evaluation?.groups.flatMap((g) => g.metrics).filter((m) => m.value !== null) ?? [];
  const totalMetrics = evaluation?.groups.reduce((a, g) => a + g.metrics.length, 0) ?? 0;

  return (
    <div className="space-y-4">
      <div className="glass-card p-4 max-w-sm">
        <label className="text-xs font-medium text-foreground mb-1 block">Deportista</label>
        <Select value={playerId} onValueChange={onPlayerChange} disabled={playersLoading || players.length === 0}>
          <SelectTrigger>
            <SelectValue placeholder={playersLoading ? "Cargando deportistas..." : "Selecciona un deportista"} />
          </SelectTrigger>
          <SelectContent>
            {players.map((p) => <SelectItem key={p.id} value={p.id}>{playerLabel(p)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {!playerId ? (
        <div className="glass-card p-8 text-center text-sm text-muted-foreground">Selecciona un deportista para ver su evaluación física.</div>
      ) : loading || !evaluation ? (
        <div className="glass-card p-8 text-center text-sm text-muted-foreground">Cargando evaluación...</div>
      ) : recorded.length === 0 ? (
        <div className="glass-card p-8 text-center text-sm text-muted-foreground">Este deportista aún no tiene evaluaciones físicas.</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="glass-card p-4 space-y-3 h-fit">
            <div>
              <p className="font-display font-semibold text-foreground">{evaluation.player.full_name}</p>
              <p className="text-xs text-muted-foreground">
                {player?.category?.name ?? "Sin categoría"}{player?.group ? ` · ${player.group.name}` : ""} · {recorded.length}/{totalMetrics} pruebas
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Resultado general</p>
              <div className="flex items-end gap-2">
                <span className="text-4xl font-display font-bold text-foreground">{evaluation.overall.percentage} %</span>
                <LevelBadge level={evaluation.overall.level} className="mb-1" />
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">{LEVEL_LEGEND}</p>
            </div>
            <PillarRadar data={evaluation.radar.map((r) => ({ attr: r.group, value: r.value }))} />
            {player && (
              <Button variant="outline" className="w-full gap-2" onClick={() => onEdit(player)}>
                <Pencil className="w-4 h-4" />Editar en Evaluar
              </Button>
            )}
          </div>

          <div className="lg:col-span-2 space-y-4">
            {evaluation.groups.map((g) => {
              const Icon = GROUP_ICONS[g.name] ?? Activity;
              return (
                <div key={g.name} className="glass-card p-4">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 text-primary flex-shrink-0" />
                      <h3 className="font-display font-semibold text-foreground">{g.name}</h3>
                      <span className="text-[11px] text-muted-foreground">Ponderación {g.weight}%</span>
                    </div>
                    <PillarScore group={g} />
                  </div>
                  <div className="space-y-3">
                    {g.metrics.map((m) => (
                      <div key={m.exercise_id} className="space-y-1">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm text-foreground break-words">{m.name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {m.value !== null ? `${m.value} ${m.unit}` : "Sin registro"} · Peso {m.weight} %
                              {!metricCounts(m) && " · aún no cuenta"}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 flex-shrink-0 text-right">
                            <span className="text-xs text-muted-foreground w-14">{m.t_score !== null ? `T ${m.t_score}` : "T —"}</span>
                            <span className="text-xs font-semibold text-foreground w-12">{m.percentage !== null ? `${m.percentage}%` : "—"}</span>
                          </div>
                        </div>
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${m.percentage ?? 0}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
            <p className="text-[11px] text-muted-foreground">
              Se muestra el registro vigente de cada prueba: al registrar un valor nuevo reemplaza al anterior, y el T score
              se recalcula frente a la categoría actual del deportista.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Pestaña "Grupal"
// ---------------------------------------------------------------------------

const GrupalTab = ({
  categories, refreshKey, onOpenPlayer,
}: {
  categories: EvaluationCategory[];
  refreshKey: number;
  onOpenPlayer: (playerId: string) => void;
}) => {
  const [categoryId, setCategoryId] = useState(ALL);
  const [groupId, setGroupId] = useState(ALL);
  const selectedCategory = categories.find((c) => c.id === categoryId) ?? null;
  const groupOptions = selectedCategory?.groups ?? [];
  const [summary, setSummary] = useState<PhysicalSummary | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.get<PhysicalSummary>("/physical-tests/summary/", {
      params: {
        methodology: METHODOLOGY,
        category_id: categoryId === ALL ? undefined : categoryId,
        group_id: groupId === ALL ? undefined : groupId,
      },
    })
      .then(({ data }) => { if (!cancelled) setSummary(data); })
      .catch(() => { if (!cancelled) toast({ title: "No se pudieron cargar las evaluaciones", variant: "destructive" }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [categoryId, groupId, refreshKey]);

  const rows = summary?.evaluations ?? [];
  const pillarNames = summary?.groups ?? [];
  const average = rows.length ? Math.round((rows.reduce((a, r) => a + r.overall.percentage, 0) / rows.length) * 10) / 10 : 0;
  const kpis = [
    { label: "Evaluados", value: String(rows.length) },
    { label: "Promedio general", value: `${average}%` },
    { label: "Nivel alto", value: String(rows.filter((r) => r.overall.level === "alto").length) },
    { label: "Nivel bajo", value: String(rows.filter((r) => r.overall.level === "bajo").length) },
  ];
  const pillarAverages = groupPillarAverages(rows, pillarNames);
  const radarData = pillarAverages.flatMap((p) => (p.value === null ? [] : [{ attr: p.attr, value: p.value }]));
  const missingPillars = pillarAverages.filter((p) => p.value === null).map((p) => p.attr);
  // Todos contra su propia categoría completa: el promedio queda siempre cerca
  // de 50 por construcción, así que no dice si el nivel es alto o bajo.
  const comparesWithItself = groupId === ALL && (selectedCategory ? selectedCategory.whole : categories.every((c) => c.whole));
  const ranking = rows.slice(0, 15).map((r) => ({ name: r.player.full_name, value: r.overall.percentage }));

  return (
    <div className="space-y-4">
      <div className={`glass-card p-4 grid grid-cols-1 gap-3 ${groupOptions.length > 0 ? "sm:grid-cols-2 max-w-2xl" : "max-w-sm"}`}>
        <div>
          <label className="text-xs font-medium text-foreground mb-1 block">Categoría</label>
          <Select value={categoryId} onValueChange={(v) => { setCategoryId(v); setGroupId(ALL); }}>
            <SelectTrigger aria-label="Categoría"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{categories.every((c) => c.whole) ? "Todas las categorías" : "Todas mis categorías"}</SelectItem>
              {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {groupOptions.length > 0 && (
          <div>
            <label className="text-xs font-medium text-foreground mb-1 block">Grupo</label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger aria-label="Grupo"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{selectedCategory?.whole ? "Todos los grupos" : "Todos mis grupos"}</SelectItem>
                {groupOptions.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <div key={k.label} className="glass-card p-4">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="text-2xl font-display font-bold text-foreground">{loading ? "—" : k.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-4">
          <h3 className="font-display font-semibold text-foreground mb-2">Triángulo promedio del grupo</h3>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-16 text-center">{loading ? "Cargando..." : "Aún no hay evaluaciones."}</p>
          ) : (
            <>
              {missingPillars.length === 0 ? (
                <PillarRadar data={radarData} height={260} reference />
              ) : (
                <p className="text-sm text-muted-foreground py-10 text-center">
                  Datos insuficientes en {missingPillars.join(", ")} para dibujar el triángulo. Cada prueba necesita al menos
                  2 registros en la categoría.
                </p>
              )}
              <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {pillarAverages.map((p) => (
                  <li key={p.attr}>
                    {p.attr}: <span className="font-semibold text-foreground">{p.value === null ? "sin datos" : `${p.value}%`}</span>
                    {p.count > 0 && ` · ${p.count} ${p.count === 1 ? "deportista" : "deportistas"}`}
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-muted-foreground mt-3">
                Puntaje relativo a la categoría de cada deportista: 50% (línea punteada) es la media de su categoría. Solo
                cuenta las pruebas con puntaje.
              </p>
              {comparesWithItself && radarData.length > 0 && (
                <p className="text-[11px] text-[hsl(var(--kpi-amber))] mt-1">
                  Con la categoría completa este promedio siempre queda cerca de 50%, porque se compara consigo misma: no
                  indica si el nivel es alto o bajo.{groupOptions.length > 0 && " Elige un grupo para compararlo con su categoría."}
                </p>
              )}
            </>
          )}
        </div>
        <div className="glass-card p-4">
          <h3 className="font-display font-semibold text-foreground mb-2">Ranking físico</h3>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-16 text-center">{loading ? "Cargando..." : "Aún no hay evaluaciones."}</p>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(260, ranking.length * 30)}>
              <BarChart data={ranking} layout="vertical" margin={{ left: 0, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={120}
                  tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                  tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} formatter={(v: number) => [`${v}%`, "General"]} />
                <Bar dataKey="value" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="glass-card p-4 overflow-x-auto">
        <h3 className="font-display font-semibold text-foreground mb-3">Evaluaciones registradas</h3>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">{loading ? "Cargando..." : "Aún no hay evaluaciones."}</p>
        ) : (
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="text-left text-xs text-muted-foreground border-b border-border">
                <th className="py-2 pr-3 font-medium">Deportista</th>
                <th className="py-2 pr-3 font-medium">Categoría</th>
                {pillarNames.map((n) => <th key={n} className="py-2 pr-3 font-medium text-right">{n}</th>)}
                <th className="py-2 pr-3 font-medium text-right">General</th>
                <th className="py-2 pr-3 font-medium">Nivel</th>
                <th className="py-2 pr-3 font-medium text-right">Pruebas</th>
                <th className="py-2 font-medium text-right">Actualizado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.player.id}
                  className="border-b border-border/50 last:border-0 hover:bg-muted/30 cursor-pointer"
                  onClick={() => onOpenPlayer(r.player.id)}
                >
                  <td className="py-2 pr-3 text-foreground">{r.player.full_name}</td>
                  <td className="py-2 pr-3 text-muted-foreground">
                    {r.player.category?.name ?? "—"}{r.player.group ? ` · ${r.player.group.name}` : ""}
                  </td>
                  {pillarNames.map((n) => {
                    const g = r.groups.find((item) => item.name === n);
                    return (
                      <td key={n} className="py-2 pr-3 text-right text-muted-foreground">
                        {!g || g.measured_score === null ? "—" : `${g.score}%`}
                      </td>
                    );
                  })}
                  <td className="py-2 pr-3 text-right font-semibold text-foreground">{r.overall.percentage}%</td>
                  <td className="py-2 pr-3"><LevelBadge level={r.overall.level} /></td>
                  <td className="py-2 pr-3 text-right text-muted-foreground">{r.filled}/{summary?.total_metrics ?? 0}</td>
                  <td className="py-2 text-right text-muted-foreground whitespace-nowrap">{formatDate(r.last_recorded_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Pantalla "Metodología Física"
// ---------------------------------------------------------------------------

export const PhysicalMethodology = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isCoach = user?.role === "coach";
  const [tab, setTab] = useState("evaluar");
  const [categories, setCategories] = useState<EvaluationCategory[]>([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [allPlayers, setPlayers] = useState<PlayerOption[]>([]);
  // El entrenador solo elige entre los deportistas que tiene a cargo.
  const players = useMemo(
    () => (isCoach ? allPlayers.filter((p) => isPlayerInCharge(p, categories)) : allPlayers),
    [isCoach, allPlayers, categories],
  );
  const [playersLoading, setPlayersLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [evalCategoryId, setEvalCategoryId] = useState("");
  const [evalGroupId, setEvalGroupId] = useState("");
  const [evalPlayerId, setEvalPlayerId] = useState("");
  const [individualPlayerId, setIndividualPlayerId] = useState("");

  useEffect(() => {
    fetchEvaluationCategories(user?.role)
      .then((data) => {
        setCategories(data);
        setCategoriesLoaded(true);
        setEvalCategoryId((current) => current || data[0]?.id || "");
      })
      .catch(() => toast({ title: "No se pudieron cargar las categorías", variant: "destructive" }));
    fetchConfirmedPlayers()
      .then(setPlayers)
      .catch(() => toast({ title: "No se pudieron cargar los deportistas", variant: "destructive" }))
      .finally(() => setPlayersLoading(false));
  }, [user?.role]);

  const changeEvalCategory = useCallback((id: string) => {
    setEvalCategoryId(id);
    setEvalGroupId("");
  }, []);

  const editInEvaluar = (player: PlayerOption) => {
    if (player.category) setEvalCategoryId(player.category.id);
    setEvalGroupId("");
    setEvalPlayerId(player.id);
    setTab("evaluar");
  };

  const openIndividual = (playerId: string) => {
    setIndividualPlayerId(playerId);
    setTab("individual");
  };

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1400px]">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <Button variant="ghost" size="sm" className="w-fit gap-1.5" onClick={() => navigate("/coaches")}>
            <ArrowLeft className="w-4 h-4" />Metodologías
          </Button>
          <div>
            <h1 className="text-2xl font-display font-bold text-foreground">Metodología Física</h1>
            <p className="text-sm text-muted-foreground">Pruebas con T Score según categoría · Fuerza, Velocidad y Resistencia</p>
          </div>
        </div>

        {isCoach && categoriesLoaded && categories.length === 0 ? (
          <NoAssignedCategories />
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="overflow-x-auto max-w-full">
              <TabsTrigger value="evaluar">Evaluar</TabsTrigger>
              <TabsTrigger value="individual" className="gap-1.5"><User className="w-3.5 h-3.5" />Individual</TabsTrigger>
              <TabsTrigger value="grupal" className="gap-1.5"><Users className="w-3.5 h-3.5" />Grupal</TabsTrigger>
            </TabsList>

            <TabsContent value="evaluar" forceMount className="space-y-4 data-[state=inactive]:hidden">
              <EvaluarTab
                categories={categories}
                players={players}
                playersLoading={playersLoading}
                categoryId={evalCategoryId}
                onCategoryChange={changeEvalCategory}
                groupId={evalGroupId}
                onGroupChange={setEvalGroupId}
                playerId={evalPlayerId}
                onPlayerChange={setEvalPlayerId}
                onSaved={() => setRefreshKey((k) => k + 1)}
              />
            </TabsContent>

            <TabsContent value="individual" className="space-y-4">
              <IndividualTab
                players={players}
                playersLoading={playersLoading}
                playerId={individualPlayerId}
                onPlayerChange={setIndividualPlayerId}
                refreshKey={refreshKey}
                onEdit={editInEvaluar}
              />
            </TabsContent>

            <TabsContent value="grupal" className="space-y-4">
              <GrupalTab categories={categories} refreshKey={refreshKey} onOpenPlayer={openIndividual} />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </DashboardLayout>
  );
};

export default PhysicalMethodology;
