import { UserCog } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";

export interface AssignableStaff {
  id: string;
  full_name: string;
  email: string;
  photo: string | null;
}

interface AssignMethodologyStaffDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  methodologyName: string;
  /** "psychologist" para la metodología psicológica, "coach" para las demás. */
  role: "coach" | "psychologist";
  /** Solo el personal elegible para esta metodología (el backend rechaza el resto). */
  candidates: AssignableStaff[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onSave: () => void;
  saving: boolean;
}

/**
 * Diálogo "Asignar entrenadores" de una metodología: lista seleccionable del
 * personal elegible con la marca "Asignado" y un único botón para guardar.
 */
export const AssignMethodologyStaffDialog = ({
  open, onOpenChange, methodologyName, role, candidates, selectedIds, onToggle, onSave, saving,
}: AssignMethodologyStaffDialogProps) => {
  const isPsychologist = role === "psychologist";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCog className="w-5 h-5 text-primary" />
            {isPsychologist ? "Asignar psicólogos" : "Asignar entrenadores"}
          </DialogTitle>
          <DialogDescription>
            Metodología: {methodologyName}. Selecciona uno o varios {isPsychologist ? "psicólogos" : "entrenadores"} responsables.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 pt-2 max-h-[55vh] overflow-y-auto">
          {candidates.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              {isPsychologist ? "No hay psicólogos registrados todavía." : "No hay entrenadores registrados todavía."}
            </p>
          ) : (
            candidates.map((c) => {
              const assigned = selectedIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={assigned}
                  onClick={() => onToggle(c.id)}
                  className={`w-full flex items-center gap-3 p-3 rounded-lg border text-left transition-colors ${
                    assigned ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"
                  }`}
                >
                  <UserAvatar
                    photoUrl={c.photo}
                    name={c.full_name}
                    className="w-9 h-9 rounded-full text-xs font-bold text-primary-foreground flex-shrink-0"
                    style={{ background: "hsl(var(--primary))" }}
                  />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-foreground truncate">{c.full_name}</span>
                    <span className="block text-xs text-muted-foreground truncate">{c.email}</span>
                  </span>
                  {assigned && (
                    <Badge className="bg-primary/15 text-primary border-0 text-[10px] hover:bg-primary/15 flex-shrink-0">Asignado</Badge>
                  )}
                </button>
              );
            })
          )}
        </div>
        {candidates.length > 0 && (
          <Button className="w-full mt-2" disabled={saving} onClick={onSave}>
            {saving ? "Guardando..." : "Guardar asignación"}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
};
