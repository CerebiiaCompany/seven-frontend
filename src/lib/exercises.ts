export interface ApiExercise {
  id: string;
  name: string;
  category: string;
  intensity: string;
  duration_minutes: number;
  players: string;
  description: string;
  created_at?: string;
  /** Cómo se evalúa la prueba; null si el ejercicio no es una prueba física/psicológica. */
  physical_test?: { group: string; unit: string; higher_is_better: boolean; weight: number } | null;
  psychological_test?: { kind: "tep" | "percentage"; group: string; variables: string[] } | null;
}

// Las 4 áreas de metodología del club — deben coincidir con `Exercise.Category` en el backend.
export const EXERCISE_CATEGORIES = [
  { value: "tecnica", label: "Técnica" },
  { value: "fisico", label: "Físico" },
  { value: "psicologico", label: "Psicológico" },
  { value: "competencia_tactico", label: "Competencia (Táctico)" },
];

export const INTENSITIES = [
  { value: "baja", label: "Baja" },
  { value: "media", label: "Media" },
  { value: "alta", label: "Alta" },
];

export const PHYSICAL_CATEGORY = "fisico";
export const PSYCHOLOGICAL_CATEGORY = "psicologico";

/**
 * Metodologías que cada rol puede ver/usar — misma regla que
 * `apps/trainings/methodology_access.py` en el backend: el psicólogo solo la
 * psicológica, el entrenador las otras tres, el admin todas.
 */
export const allowedMethodologiesFor = (role: string | undefined): string[] => {
  const all = EXERCISE_CATEGORIES.map((c) => c.value);
  if (role === "admin") return all;
  if (role === "psychologist") return [PSYCHOLOGICAL_CATEGORY];
  if (role === "coach") return all.filter((c) => c !== PSYCHOLOGICAL_CATEGORY);
  return [];
};

/**
 * Los **resultados** psicológicos son confidenciales y más estrictos que la
 * metodología: el admin gestiona la metodología (tarjeta
 * "Psicológico") pero no ve resultados. Solo el psicólogo (de todos); el
 * deportista ve los suyos en el Portal Futbolista. Misma regla que
 * `can_view_psychological_results` en el backend.
 */
export const canViewPsychologicalResults = (role: string | undefined) => role === "psychologist";

export const categoryLabel = (value: string) => EXERCISE_CATEGORIES.find((c) => c.value === value)?.label ?? value;
export const intensityLabel = (value: string) => INTENSITIES.find((i) => i.value === value)?.label ?? value;

const CATEGORY_COLORS: Record<string, string> = {
  tecnica: "hsl(var(--primary))",
  fisico: "hsl(var(--kpi-amber))",
  psicologico: "hsl(var(--kpi-green))",
  competencia_tactico: "hsl(var(--kpi-blue))",
};

export const categoryColor = (value: string) => CATEGORY_COLORS[value] ?? "hsl(var(--primary))";

export const intensityColor = (i: string) =>
  i === "alta" ? "text-destructive" : i === "media" ? "text-[hsl(var(--kpi-amber))]" : "text-[hsl(var(--primary))]";
