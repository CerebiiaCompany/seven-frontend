import { useState } from "react";
import { Eye, MessageSquareText, Pencil, Plus, Trash2 } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { usePagedList } from "@/hooks/use-paged-list";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { formatObservationDate, observationKindLabel, type Observation } from "@/lib/observations";
import { ObservationDialog } from "./ObservationDialog";
import { PagedListFooter } from "./PagedListFooter";

/** Observaciones del cuerpo técnico en el perfil del deportista (administrador y entrenador a cargo). */
export function PlayerObservations({ playerId }: { playerId: string }) {
  const url = `/players/${playerId}/observations/`;
  const list = usePagedList<Observation>(url);
  // `null` = cerrado; "new" = nueva; o la observación que se edita.
  const [editing, setEditing] = useState<Observation | "new" | null>(null);
  const [deleting, setDeleting] = useState<Observation | null>(null);

  const remove = async (observation: Observation) => {
    try {
      await api.delete(`${url}${observation.id}/`);
      toast({ title: "Observación eliminada" });
      list.reload();
    } catch (error) {
      toast({ title: apiErrorMessage(error, "No se pudo eliminar la observación"), variant: "destructive" });
    }
  };

  return (
    <section className="glass-card min-w-0 p-4 sm:p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display font-semibold text-foreground">
          <MessageSquareText className="h-4 w-4 text-primary" /> Observaciones del entrenador
          {list.count > 0 && <Badge variant="secondary" className="text-[10px]">{list.count}</Badge>}
        </h3>
        {/* Si el listado falla (p. ej. no lo tiene a cargo), tampoco podría crear. */}
        {!list.error && (
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus className="h-3.5 w-3.5" /> Nueva observación
          </Button>
        )}
      </div>

      <ul className="divide-y divide-border/50">
        {list.items.map((observation) => (
          <li key={observation.id} className="py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <Badge variant="outline" className="text-[10px]">{observationKindLabel(observation.kind)}</Badge>
                <span>{formatObservationDate(observation.observed_on)}</span>
                {observation.author_name && <span className="[overflow-wrap:anywhere]">· {observation.author_name}</span>}
                {observation.shared_with_player && (
                  <span className="flex items-center gap-1 text-primary"><Eye className="h-3 w-3" /> La ve el deportista</span>
                )}
              </div>
              {observation.can_edit && (
                <div className="-my-1 flex shrink-0">
                  <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Editar observación" onClick={() => setEditing(observation)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-9 w-9 hover:text-destructive" aria-label="Eliminar observación" onClick={() => setDeleting(observation)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
            <p className="mt-1.5 whitespace-pre-line text-sm text-foreground [overflow-wrap:anywhere]">{observation.text}</p>
          </li>
        ))}
      </ul>
      <PagedListFooter list={list} empty="Aún no hay observaciones." />

      {editing && (
        <ObservationDialog
          url={url}
          observation={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={list.reload}
        />
      )}
      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent className="w-[calc(100%-2rem)] rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar esta observación?</AlertDialogTitle>
            <AlertDialogDescription>
              Dejará de aparecer en el perfil{deleting?.shared_with_player && " y en el portal del deportista"}. No se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleting && remove(deleting)}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
