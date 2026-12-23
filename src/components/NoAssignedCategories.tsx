import { Tags } from "lucide-react";

/** Aviso para un entrenador al que aún no le han asignado categorías. */
export const NoAssignedCategories = () => (
  <div role="status" className="glass-card p-8 text-center">
    <Tags className="w-8 h-8 mx-auto mb-3 text-muted-foreground" />
    <p className="text-sm font-medium text-foreground">Aún no tienes categorías asignadas.</p>
    <p className="text-sm text-muted-foreground mt-1">Pídele al administrador que te asigne una.</p>
  </div>
);
