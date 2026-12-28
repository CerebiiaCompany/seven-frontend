import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { CategoryGroupFields } from "@/components/player/CategoryGroupFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { outOfRangeDetail, type OutOfRangePlayer } from "@/lib/categoryAge";
import { needsGroup, NO_CATEGORY_GROUP } from "@/lib/categoryGroup";
import type { ApiPlayer } from "@/pages/Players";

interface AssignCategoryDialogProps {
  /** `null` = cerrado. */
  player: { id: string; name: string } | null;
  /** Para quien ya tiene categoría, pero no la edad; sin esta prop asigna una a quien no tiene. */
  change?: OutOfRangePlayer | null;
  onClose: () => void;
  onAssigned: (player: ApiPlayer) => void;
}

/** Asigna categoría y grupo a un deportista que no tiene, o cambia los que tiene. */
export function AssignCategoryDialog({ player, change, onClose, onAssigned }: AssignCategoryDialogProps) {
  const { user } = useAuth();
  const changes = change !== undefined;
  const [team, setTeam] = useState(NO_CATEGORY_GROUP);
  const [saving, setSaving] = useState(false);
  const valid = team.category !== null && !needsGroup(team);

  useEffect(() => { setTeam(NO_CATEGORY_GROUP); }, [player?.id]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!player || saving || !valid) return;
    setSaving(true);
    try {
      const url = `/players/${player.id}/category/`;
      const payload = { category_id: team.category!.id, group_id: team.groupId || null };
      const { data } = changes ? await api.put<ApiPlayer>(url, payload) : await api.patch<ApiPlayer>(url, payload);
      toast({ title: changes ? "Categoría cambiada" : "Categoría asignada" });
      onAssigned(data);
      onClose();
    } catch (error) {
      toast({ title: apiErrorMessage(error, `No se pudo ${changes ? "cambiar" : "asignar"} la categoría`), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={player !== null} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="w-[calc(100%-2rem)] rounded-lg sm:max-w-sm">
        <DialogHeader className="text-left">
          <DialogTitle>{changes ? "Cambiar de categoría" : "Añadir a categoría"}</DialogTitle>
          <DialogDescription>
            {player?.name}
            {change && <span className="block">{outOfRangeDetail(change)}</span>}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <CategoryGroupFields
            value={team}
            onChange={setTeam}
            disabled={saving}
            change={change ? { suggestedId: change.alert.suggested_category_id, currentId: change.categoryId } : undefined}
          />
          {change && !change.alert.suggested_category_id && (
            <p className="text-xs text-muted-foreground">Ninguna categoría tiene un rango para su edad.</p>
          )}
          {change && user?.role === "coach" && (
            <p className="text-xs text-muted-foreground">
              Si la nueva categoría no está a tu cargo, el deportista dejará de estarlo.
            </p>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={saving || !valid}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
