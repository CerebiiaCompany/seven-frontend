import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { CategoryGroupFields } from "@/components/player/CategoryGroupFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { needsGroup, NO_CATEGORY_GROUP } from "@/lib/categoryGroup";
import type { ApiPlayer } from "@/pages/Players";

interface AssignCategoryDialogProps {
  /** Deportista sin categoría; `null` = cerrado. */
  player: { id: string; name: string } | null;
  onClose: () => void;
  onAssigned: (player: ApiPlayer) => void;
}

/** Asigna categoría y grupo a un deportista que no tiene. */
export function AssignCategoryDialog({ player, onClose, onAssigned }: AssignCategoryDialogProps) {
  const [team, setTeam] = useState(NO_CATEGORY_GROUP);
  const [saving, setSaving] = useState(false);
  const valid = team.category !== null && !needsGroup(team);

  useEffect(() => { setTeam(NO_CATEGORY_GROUP); }, [player?.id]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!player || saving || !valid) return;
    setSaving(true);
    try {
      const { data } = await api.patch<ApiPlayer>(`/players/${player.id}/category/`, {
        category_id: team.category!.id,
        group_id: team.groupId || null,
      });
      toast({ title: "Categoría asignada" });
      onAssigned(data);
      onClose();
    } catch (error) {
      toast({ title: apiErrorMessage(error, "No se pudo asignar la categoría"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={player !== null} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="w-[calc(100%-2rem)] rounded-lg sm:max-w-sm">
        <DialogHeader className="text-left">
          <DialogTitle>Añadir a categoría</DialogTitle>
          <DialogDescription>{player?.name}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <CategoryGroupFields value={team} onChange={setTeam} disabled={saving} />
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
