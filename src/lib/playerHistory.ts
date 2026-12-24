/** Cambio de posición de `/players/{id}/history/?kind=position`. */
export interface PositionChange {
  id: string;
  occurred_at: string;
  actor_name: string | null;
  previous: string;
  new: string;
}

/** "Mediocampista → Defensa"; la primera, que se asigna al confirmar la inscripción, no tiene anterior. */
export const describePositionChange = ({ previous, new: next }: Pick<PositionChange, "previous" | "new">) =>
  previous ? `${previous} → ${next || "Sin posición"}` : `Posición inicial: ${next}`;

/** "8/10" en las calificaciones, "45,5 cm" en las pruebas físicas. */
export const formatMeasure = (value: number | string, measure: string, unit: string) => {
  const number = Number(value).toLocaleString("es-CO", { maximumFractionDigits: 2 });
  return measure === "rating" ? `${number}/10` : `${number} ${unit}`.trim();
};
