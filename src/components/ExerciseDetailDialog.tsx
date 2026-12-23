import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Clock, Users, Flame, Target, CalendarDays, ChevronRight, Dumbbell } from "lucide-react";
import { ApiExercise, categoryColor, categoryLabel, intensityColor, intensityLabel, PSYCHOLOGICAL_CATEGORY } from "@/lib/exercises";

interface ExerciseDetailDialogProps {
  exercise: ApiExercise | null;
  onOpenChange: (open: boolean) => void;
  /** Si se pasa, muestra el acceso a la metodología del ejercicio (donde se califica). */
  onGoToMethodology?: (category: string) => void;
}

const formatDate = (iso?: string) => {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
};

/** Configuración de la prueba en una línea, o null si el ejercicio se califica de 1 a 10. */
const describeEvaluation = (exercise: ApiExercise | null) => {
  const physical = exercise?.physical_test;
  if (physical) {
    return `${physical.group} · en ${physical.unit} · ${physical.higher_is_better ? "mayor es mejor" : "menor es mejor"} · peso ${physical.weight} %`;
  }
  const psychological = exercise?.psychological_test;
  if (!psychological) return null;
  return psychological.kind === "tep"
    ? `${psychological.group} · de 1 a 10: ${psychological.variables.join(", ")}`
    : `${psychological.group} · puntaje de 0 a 100 %`;
};

/** Detalle ("Ver más info") de un ejercicio de la biblioteca. */
export const ExerciseDetailDialog = ({ exercise, onOpenChange, onGoToMethodology }: ExerciseDetailDialogProps) => {
  const color = exercise ? categoryColor(exercise.category) : "hsl(var(--primary))";
  const createdAt = formatDate(exercise?.created_at);
  const description = exercise?.description?.trim();
  const evaluation = describeEvaluation(exercise);

  const stats = exercise
    ? [
        { icon: Target, label: "Metodología", value: categoryLabel(exercise.category), valueClass: "text-foreground" },
        { icon: Flame, label: "Intensidad", value: intensityLabel(exercise.intensity), valueClass: intensityColor(exercise.intensity) },
        { icon: Clock, label: "Duración", value: `${exercise.duration_minutes} min`, valueClass: "text-foreground" },
        { icon: Users, label: "Jugadores", value: exercise.players, valueClass: "text-foreground" },
      ].filter((s) => s.value !== undefined && s.value !== null && String(s.value).trim() !== "")
    : [];

  return (
    <Dialog open={!!exercise} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        {exercise && (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3 pr-6">
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{ background: `color-mix(in srgb, ${color} 14%, transparent)` }}
                >
                  <Dumbbell className="w-5 h-5" style={{ color }} />
                </div>
                <div className="min-w-0 text-left">
                  <DialogTitle className="text-base leading-tight break-words">{exercise.name}</DialogTitle>
                  <DialogDescription className="text-xs mt-0.5">
                    Ejercicio · {categoryLabel(exercise.category)}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <dl className="grid grid-cols-2 gap-2.5 pt-1">
              {stats.map((s) => (
                <div key={s.label} className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5">
                  <dt className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <s.icon className="w-3.5 h-3.5" />{s.label}
                  </dt>
                  <dd className={`text-sm font-semibold mt-0.5 break-words ${s.valueClass}`}>{s.value}</dd>
                </div>
              ))}
            </dl>

            {evaluation && (
              <section className="pt-1">
                <h3 className="text-xs font-semibold text-foreground mb-1.5">Cómo se evalúa</h3>
                <p className="text-sm text-muted-foreground break-words">{evaluation}</p>
              </section>
            )}

            <section className="pt-1">
              <h3 className="text-xs font-semibold text-foreground mb-1.5">Descripción</h3>
              {description ? (
                <p className="text-sm text-muted-foreground whitespace-pre-line break-words">{description}</p>
              ) : (
                <p className="text-sm text-muted-foreground italic">Este ejercicio no tiene descripción.</p>
              )}
            </section>

            {createdAt && (
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground border-t border-border/60 pt-3">
                <CalendarDays className="w-3.5 h-3.5" />Creado el {createdAt}
              </p>
            )}

            {onGoToMethodology && (
              <Button
                variant="outline"
                className="w-full gap-1.5 text-xs"
                onClick={() => onGoToMethodology(exercise.category)}
              >
                {exercise.category === PSYCHOLOGICAL_CATEGORY ? "Ir a la metodología psicológica" : "Ir a la metodología para calificar"}
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
