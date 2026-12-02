export interface ApiExercise {
  id: string;
  name: string;
  category: string;
  intensity: string;
  duration_minutes: number;
  players: string;
  description: string;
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

/** Rol del cuerpo técnico que puede quedar a cargo de una metodología. */
export const staffRoleForMethodology = (category: string) =>
  category === PSYCHOLOGICAL_CATEGORY ? "psychologist" : "coach";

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
