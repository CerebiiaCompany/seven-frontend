import { ReactNode, useEffect, useId, useState } from "react";
import { isAxiosError } from "axios";
import { Brain, Dumbbell, HeartPulse, LucideIcon, Plus, Target, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { ApiExercise, INTENSITIES, PHYSICAL_CATEGORY, PSYCHOLOGICAL_CATEGORY, categoryColor, categoryLabel } from "@/lib/exercises";
import { splitPillarWeights } from "@/lib/pillarWeights";
import { toast } from "@/hooks/use-toast";

/** Pilares del backend (`PhysicalTestRepository.GROUP_DISPLAY_ORDER`). */
const PILLARS = ["Fuerza", "Velocidad", "Resistencia"];
/** El backend admite hasta 10 caracteres. */
const UNITS = [
  { value: "cm", label: "Centímetros (cm)" },
  { value: "m", label: "Metros (m)" },
  { value: "s", label: "Segundos (s)" },
  { value: "min", label: "Minutos (min)" },
  { value: "reps", label: "Repeticiones (reps)" },
  { value: "kg", label: "Kilos (kg)" },
];
const OTHER = "__other__";
const MAX_VARIABLES = 20;

const TYPE_INFO: Record<string, { icon: LucideIcon; description: string }> = {
  tecnica: { icon: Target, description: "Ejercicio que se califica de 1 a 10" },
  fisico: { icon: HeartPulse, description: "Prueba medida en cm, segundos, repeticiones…" },
  psicologico: { icon: Brain, description: "Prueba con variables de 1 a 10 o con puntaje de 0 a 100 %" },
  competencia_tactico: { icon: Dumbbell, description: "Ejercicio que se califica de 1 a 10" },
};

const emptyForm = (category: string) => ({
  category,
  name: "",
  description: "",
  intensity: INTENSITIES[0].value,
  duration_minutes: "",
  players: "",
  pillar: "",
  unit: "",
  otherUnit: "",
  better: "" as "" | "higher" | "lower",
  weight: "",
  kind: "" as "" | "tep" | "percentage",
  area: "",
  otherArea: "",
  variables: ["", "", ""],
});

type Form = ReturnType<typeof emptyForm>;
type Errors = Record<string, string>;

const SELECT_CLASS =
  "w-full h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const FieldError = ({ id, message }: { id: string; message?: string }) =>
  message ? <p id={id} role="alert" className="text-xs text-destructive mt-1">{message}</p> : null;

/** Campo con etiqueta y error; pasa al control los atributos que los enlazan. */
const Field = ({ label, hint, error, children }: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode;
}) => {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-xs font-medium text-foreground mb-1 block">{label}</label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": error ? `${id}-error` : undefined })}
      {hint && !error && <p className="text-[11px] text-muted-foreground mt-1">{hint}</p>}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
};

/** Opciones como tarjetas sobre `<input type="radio">` nativos: se recorren con las flechas del teclado. */
const RadioCards = ({ legend, options, value, onChange, error, columns = "sm:grid-cols-2" }: {
  legend: string;
  options: { value: string; label: string; description?: string; icon?: LucideIcon; color?: string }[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
  columns?: string;
}) => {
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={`${id}-legend`} aria-describedby={error ? `${id}-error` : undefined}>
      <p id={`${id}-legend`} className="text-xs font-medium text-foreground mb-1.5">{legend}</p>
      <div className={`grid grid-cols-1 gap-2 ${columns}`}>
        {options.map((o) => (
          <label
            key={o.value}
            className={`relative flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-ring ${
              value === o.value ? "border-primary bg-primary/10" : "border-border hover:bg-muted/40"
            }`}
          >
            <input
              type="radio"
              name={id}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className={o.icon ? "sr-only" : "mt-0.5 accent-[hsl(var(--primary))]"}
            />
            {o.icon && <o.icon className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: o.color }} aria-hidden />}
            <span className="min-w-0">
              <span className="block text-sm font-medium text-foreground">{o.label}</span>
              {o.description && <span className="block text-[11px] text-muted-foreground">{o.description}</span>}
            </span>
          </label>
        ))}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
};

/** Cómo queda el pilar al guardar. */
const WeightSplit = ({ pillar, name, weight, siblings }: {
  pillar: string;
  name: string;
  weight: number;
  siblings: { name: string; weight: number }[];
}) => {
  const next = splitPillarWeights(siblings.map((s) => s.weight), weight);
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <p className="text-xs font-medium text-foreground mb-2">Así queda {pillar}</p>
      <ul className="space-y-1.5 text-xs">
        {siblings.map((s, i) => (
          <li key={s.name} className="flex items-baseline justify-between gap-3">
            <span className="text-muted-foreground min-w-0 break-words">{s.name}</span>
            <span className="flex-shrink-0 tabular-nums text-muted-foreground">
              {s.weight} % → <span className="font-semibold text-foreground">{next[i]} %</span>
            </span>
          </li>
        ))}
        <li className="flex items-baseline justify-between gap-3">
          <span className="font-medium text-primary min-w-0 break-words">{name || "Prueba nueva"}</span>
          <span className="flex-shrink-0 tabular-nums font-semibold text-primary">{weight} %</span>
        </li>
      </ul>
      <p className="text-[11px] text-muted-foreground mt-2">
        No le cambia el puntaje a nadie: cuenta para cada deportista cuando tenga resultado en ella.
      </p>
    </div>
  );
};

/** Errores por campo que envía el backend (`{"physical_test.unit": ["..."]}`). */
const serverErrors = (error: unknown): Errors => {
  if (!isAxiosError(error) || error.response?.status !== 400) return {};
  const details = (error.response.data?.error?.details ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(details).flatMap(([key, value]) => {
      const text = Array.isArray(value) ? value[0] : value;
      return typeof text === "string" && text ? [[key, text.charAt(0).toUpperCase() + text.slice(1)]] : [];
    }),
  );
};

/**
 * "Nuevo ejercicio": primero el tipo (solo los permitidos al rol) y luego lo
 * que ese tipo necesita para poder evaluarse. Físico y psicológico crean la
 * prueba completa; técnica y competencia, la ficha que se califica de 1 a 10.
 */
export const NewExerciseDialog = ({ open, onOpenChange, categories, exercises, onCreated }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tipos que puede crear el rol. */
  categories: string[];
  /** Biblioteca actual: de ahí salen los pesos de cada pilar y las áreas psicológicas. */
  exercises: ApiExercise[];
  onCreated: () => Promise<unknown>;
}) => {
  const onlyCategory = categories.length === 1 ? categories[0] : "";
  const [form, setForm] = useState<Form>(() => emptyForm(onlyCategory));
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(emptyForm(onlyCategory));
      setErrors({});
    }
  }, [open, onlyCategory]);

  const set = (patch: Partial<Form>, ...errorKeys: string[]) => {
    setForm((f) => ({ ...f, ...patch }));
    if (errorKeys.length) setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !errorKeys.includes(k))));
  };

  const isPhysical = form.category === PHYSICAL_CATEGORY;
  const isPsychological = form.category === PSYCHOLOGICAL_CATEGORY;
  const isTest = isPhysical || isPsychological;

  const siblings = exercises.flatMap((e) =>
    e.physical_test && e.physical_test.group === form.pillar ? [{ name: e.name, weight: e.physical_test.weight }] : []);
  const emptyPillar = !!form.pillar && siblings.length === 0;
  const weight = emptyPillar ? 100 : Number(form.weight);
  const validWeight = emptyPillar || (Number.isInteger(weight) && weight >= 1 && weight <= 99);

  const areas = Array.from(new Set(exercises.flatMap((e) => (e.psychological_test ? [e.psychological_test.group] : []))));
  const area = form.area === OTHER || areas.length === 0 ? form.otherArea.trim() : form.area;
  const unit = form.unit === OTHER ? form.otherUnit.trim() : form.unit;
  const variables = form.variables.map((v) => v.trim());

  const validate = (): Errors => {
    const e: Errors = {};
    if (!form.name.trim()) e.name = "Escribe el nombre";
    if (isPhysical) {
      if (!form.pillar) e["physical_test.group"] = "Elige el pilar";
      if (!unit) e["physical_test.unit"] = "Indica la unidad";
      if (!form.better) e["physical_test.higher_is_better"] = "Elige qué resultado es mejor";
      if (form.pillar && !validWeight) e["physical_test.weight"] = "Escribe un número entero de 1 a 99";
    } else if (isPsychological) {
      if (!form.kind) e["psychological_test.kind"] = "Elige la forma de calificar";
      if (!area) e["psychological_test.group"] = "Indica el área";
      if (form.kind === "tep") {
        if (variables.some((v) => !v)) e["psychological_test.variables"] = "Completa o quita las variables vacías";
        else if (new Set(variables.map((v) => v.toLowerCase())).size !== variables.length) {
          e["psychological_test.variables"] = "Hay variables repetidas";
        }
      }
    } else {
      const minutes = Number(form.duration_minutes);
      if (!Number.isInteger(minutes) || minutes < 1) e.duration_minutes = "Escribe los minutos";
      if (!form.players.trim()) e.players = "Indica los jugadores";
    }
    return e;
  };

  const save = async () => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) {
      toast({ title: "Revisa los campos marcados", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      await api.post("/exercises/", {
        name: form.name.trim(),
        category: form.category,
        description: form.description.trim(),
        ...(!isTest && {
          intensity: form.intensity,
          duration_minutes: Number(form.duration_minutes),
          players: form.players.trim(),
        }),
        ...(isPhysical && {
          physical_test: { group: form.pillar, unit, higher_is_better: form.better === "higher", weight },
        }),
        ...(isPsychological && {
          psychological_test: { kind: form.kind, group: area, variables: form.kind === "tep" ? variables : [] },
        }),
      });
      await onCreated();
      onOpenChange(false);
      toast({ title: isTest ? "Prueba creada: ya se puede evaluar" : "Ejercicio creado" });
    } catch (error) {
      setErrors(serverErrors(error));
      toast({ title: apiErrorMessage(error, "No se pudo crear el ejercicio"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Dumbbell className="w-5 h-5 text-primary" />Nuevo ejercicio</DialogTitle>
          <DialogDescription>
            {onlyCategory === PSYCHOLOGICAL_CATEGORY
              ? "Crea una prueba psicológica para evaluar a tus deportistas"
              : "Elige el tipo y completa lo que necesita para evaluarse"}
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4 pt-2 min-w-0" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
          {!onlyCategory && (
            <RadioCards
              legend="Tipo de ejercicio"
              value={form.category}
              onChange={(category) => { set({ category }); setErrors({}); }}
              error={errors.category}
              options={categories.map((value) => ({
                value, label: categoryLabel(value), color: categoryColor(value), ...TYPE_INFO[value],
              }))}
            />
          )}

          {form.category && (
            <>
              <Field label="Nombre" error={errors.name}>
                {(p) => (
                  <Input
                    {...p}
                    maxLength={140}
                    placeholder={isPhysical ? "Ej: Lanzamiento de balón" : isPsychological ? "Ej: Autoconfianza" : "Ej: Rondo 5v3 con transición"}
                    value={form.name}
                    onChange={(e) => set({ name: e.target.value }, "name")}
                  />
                )}
              </Field>

              {isPhysical && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Pilar" error={errors["physical_test.group"]}>
                      {(p) => (
                        <select
                          {...p}
                          className={SELECT_CLASS}
                          value={form.pillar}
                          onChange={(e) => set({ pillar: e.target.value }, "physical_test.group", "physical_test.weight")}
                        >
                          <option value="" disabled>Selecciona</option>
                          {PILLARS.map((name) => <option key={name} value={name}>{name}</option>)}
                        </select>
                      )}
                    </Field>
                    <Field label="Se mide en" error={form.unit === OTHER ? undefined : errors["physical_test.unit"]}>
                      {(p) => (
                        <select
                          {...p}
                          className={SELECT_CLASS}
                          value={form.unit}
                          onChange={(e) => set({ unit: e.target.value }, "physical_test.unit")}
                        >
                          <option value="" disabled>Selecciona</option>
                          {UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                          <option value={OTHER}>Otra…</option>
                        </select>
                      )}
                    </Field>
                  </div>
                  {form.unit === OTHER && (
                    <Field label="Otra unidad" hint="Máximo 10 caracteres" error={errors["physical_test.unit"]}>
                      {(p) => (
                        <Input
                          {...p}
                          maxLength={10}
                          placeholder="Ej: vueltas"
                          value={form.otherUnit}
                          onChange={(e) => set({ otherUnit: e.target.value }, "physical_test.unit")}
                        />
                      )}
                    </Field>
                  )}
                  <RadioCards
                    legend="¿Qué resultado es mejor?"
                    value={form.better}
                    onChange={(v) => set({ better: v as Form["better"] }, "physical_test.higher_is_better")}
                    error={errors["physical_test.higher_is_better"]}
                    options={[
                      { value: "higher", label: "El más alto", description: "Saltar más, lanzar más lejos" },
                      { value: "lower", label: "El más bajo", description: "Correr en menos tiempo" },
                    ]}
                  />
                  {emptyPillar ? (
                    <p className="text-xs text-muted-foreground">{form.pillar} aún no tiene pruebas: esta pesará 100 %.</p>
                  ) : form.pillar && (
                    <>
                      <Field
                        label={`Peso dentro de ${form.pillar} (%)`}
                        hint="De 1 a 99. Las demás pruebas se reparten el resto en proporción."
                        error={errors["physical_test.weight"]}
                      >
                        {(p) => (
                          <Input
                            {...p}
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={99}
                            step={1}
                            placeholder="Ej: 20"
                            value={form.weight}
                            onChange={(e) => set({ weight: e.target.value }, "physical_test.weight")}
                          />
                        )}
                      </Field>
                      {form.weight !== "" && validWeight && (
                        <WeightSplit pillar={form.pillar} name={form.name.trim()} weight={weight} siblings={siblings} />
                      )}
                    </>
                  )}
                </>
              )}

              {isPsychological && (
                <>
                  <RadioCards
                    legend="Forma de calificar"
                    value={form.kind}
                    onChange={(v) => set({ kind: v as Form["kind"] }, "psychological_test.kind", "psychological_test.variables")}
                    error={errors["psychological_test.kind"]}
                    options={[
                      { value: "tep", label: "Variables de 1 a 10", description: "El resultado es su promedio, en %" },
                      { value: "percentage", label: "Puntaje de 0 a 100 %", description: "Un solo resultado directo" },
                    ]}
                  />
                  {areas.length > 0 && (
                    <Field label="Área" error={form.area === OTHER ? undefined : errors["psychological_test.group"]}>
                      {(p) => (
                        <select
                          {...p}
                          className={SELECT_CLASS}
                          value={form.area}
                          onChange={(e) => set({ area: e.target.value }, "psychological_test.group")}
                        >
                          <option value="" disabled>Selecciona</option>
                          {areas.map((a) => <option key={a} value={a}>{a}</option>)}
                          <option value={OTHER}>Área nueva…</option>
                        </select>
                      )}
                    </Field>
                  )}
                  {(form.area === OTHER || areas.length === 0) && (
                    <Field label="Nombre del área" error={errors["psychological_test.group"]}>
                      {(p) => (
                        <Input
                          {...p}
                          maxLength={60}
                          placeholder="Ej: Manejo de emociones"
                          value={form.otherArea}
                          onChange={(e) => set({ otherArea: e.target.value }, "psychological_test.group")}
                        />
                      )}
                    </Field>
                  )}
                  {form.kind === "tep" && (
                    <div role="group" aria-label="Variables">
                      <p className="text-xs font-medium text-foreground mb-1.5">
                        Variables <span className="text-muted-foreground font-normal">({form.variables.length} de máximo {MAX_VARIABLES})</span>
                      </p>
                      <div className="space-y-2">
                        {form.variables.map((variable, i) => (
                          <div key={i} className="flex items-center gap-1.5">
                            <Input
                              aria-label={`Variable ${i + 1}`}
                              maxLength={60}
                              placeholder={`Variable ${i + 1}`}
                              value={variable}
                              onChange={(e) => set(
                                { variables: form.variables.map((v, j) => (j === i ? e.target.value : v)) },
                                "psychological_test.variables",
                              )}
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="flex-shrink-0 text-muted-foreground hover:text-destructive"
                              aria-label={`Quitar variable ${i + 1}`}
                              disabled={form.variables.length === 1}
                              onClick={() => set({ variables: form.variables.filter((_, j) => j !== i) }, "psychological_test.variables")}
                            >
                              <X className="w-4 h-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                      <FieldError id="exercise-variables-error" message={errors["psychological_test.variables"]} />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-2 gap-1.5 text-xs"
                        disabled={form.variables.length >= MAX_VARIABLES}
                        onClick={() => set({ variables: [...form.variables, ""] })}
                      >
                        <Plus className="w-3.5 h-3.5" />Agregar variable
                      </Button>
                    </div>
                  )}
                </>
              )}

              {!isTest && (
                <>
                  <Field label="Intensidad" error={errors.intensity}>
                    {(p) => (
                      <select {...p} className={SELECT_CLASS} value={form.intensity} onChange={(e) => set({ intensity: e.target.value }, "intensity")}>
                        {INTENSITIES.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
                      </select>
                    )}
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Duración (min)" error={errors.duration_minutes}>
                      {(p) => (
                        <Input
                          {...p}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          placeholder="15"
                          value={form.duration_minutes}
                          onChange={(e) => set({ duration_minutes: e.target.value }, "duration_minutes")}
                        />
                      )}
                    </Field>
                    <Field label="Jugadores" error={errors.players}>
                      {(p) => (
                        <Input {...p} maxLength={40} placeholder="6-8" value={form.players} onChange={(e) => set({ players: e.target.value }, "players")} />
                      )}
                    </Field>
                  </div>
                </>
              )}

              <Field label="Descripción (opcional)" error={errors.description}>
                {(p) => (
                  <Textarea
                    {...p}
                    rows={3}
                    maxLength={500}
                    placeholder={isTest ? "Cómo se aplica la prueba" : "Describe el ejercicio..."}
                    value={form.description}
                    onChange={(e) => set({ description: e.target.value }, "description")}
                  />
                )}
              </Field>

              <Button type="submit" className="w-full gap-2" disabled={saving}>
                <Plus className="w-4 h-4" />{saving ? "Creando..." : isTest ? "Crear prueba" : "Crear ejercicio"}
              </Button>
            </>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
};
