export type HistoryKind = "registration" | "position" | "category" | "evaluation";

/** Evento de `/players/{id}/history/`. */
export interface HistoryEvent {
  id: string;
  kind: HistoryKind;
  occurred_at: string;
  actor_name: string | null;
  previous: string;
  new: string;
  /** Cargado al activar la trazabilidad: es el valor que había, no un cambio. */
  is_initial: boolean;
  exercise_name: string;
  measure: "" | "rating" | "physical";
  unit: string;
  previous_value: string | null;
  /** `null` en una evaluación = se eliminó el resultado. */
  new_value: string | null;
}

export const HISTORY_KINDS: { value: HistoryKind; label: string }[] = [
  { value: "registration", label: "Inscripción" },
  { value: "position", label: "Posición" },
  { value: "category", label: "Categoría y grupo" },
  { value: "evaluation", label: "Evaluaciones" },
];

const REGISTRATION_TITLES: Record<string, string> = {
  Confirmado: "Inscripción confirmada",
  Rechazado: "Inscripción rechazada",
};

/** "8/10" en las calificaciones, "45,5 cm" en las pruebas físicas. */
export const formatMeasure = (value: number | string, measure: string, unit: string) => {
  const number = Number(value).toLocaleString("es-CO", { maximumFractionDigits: 2 });
  return measure === "rating" ? `${number}/10` : `${number} ${unit}`.trim();
};

/** Título y detalle de un evento, en lenguaje claro. */
export function describeEvent(event: HistoryEvent): { title: string; detail: string } {
  if (event.kind === "registration") {
    if (!event.previous) return { title: "Se registró en la plataforma", detail: "" };
    return {
      title: REGISTRATION_TITLES[event.new] ?? "Cambio de estado",
      detail: event.new in REGISTRATION_TITLES ? "" : `${event.previous} → ${event.new}`,
    };
  }
  if (event.kind === "evaluation") {
    const show = (value: string) => formatMeasure(value, event.measure, event.unit);
    const { previous_value: before, new_value: after } = event;
    let detail = `${before && show(before)} → ${after && show(after)}`;
    if (after === null) detail = `Resultado eliminado (era ${before && show(before)})`;
    else if (before === null) detail = event.is_initial ? `Valor inicial: ${show(after)}` : `Registro: ${show(after)}`;
    return { title: event.exercise_name, detail };
  }
  const none = event.kind === "position" ? "Sin posición" : "Sin categoría";
  return {
    title: event.kind === "position" ? "Posición" : "Categoría y grupo",
    detail: `${event.previous || none} → ${event.new || none}`,
  };
}
