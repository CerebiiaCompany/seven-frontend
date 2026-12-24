import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { playerPositions } from "@/pages/Players";

interface ChangePositionDialogProps {
  playerId: string;
  current: string;
  onChanged: (position: string) => void;
}

/** Botón "Cambiar posición" con su diálogo. */
export function ChangePositionDialog({ playerId, current, onChanged }: ChangePositionDialogProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(current);
  const [saving, setSaving] = useState(false);
  // Una posición antigua que ya no está en la lista no se puede volver a elegir.
  const valid = playerPositions.includes(position) && position !== current;

  const toggle = (next: boolean) => {
    if (saving) return;
    if (next) setPosition(current);
    setOpen(next);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !valid) return;
    setSaving(true);
    try {
      const { data } = await api.patch<{ position: string }>(`/players/${playerId}/position/`, { position });
      toast({ title: "Posición actualizada" });
      setOpen(false);
      onChanged(data.position);
    } catch (error) {
      toast({ title: apiErrorMessage(error, "No se pudo cambiar la posición"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">Cambiar posición</Button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] rounded-lg sm:max-w-sm">
        <DialogHeader className="text-left">
          <DialogTitle>Cambiar posición</DialogTitle>
          <DialogDescription>Posición actual: {current}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="new-position">Nueva posición</Label>
            <Select value={position} onValueChange={setPosition} disabled={saving}>
              <SelectTrigger id="new-position"><SelectValue placeholder="Selecciona una posición" /></SelectTrigger>
              <SelectContent>
                {playerPositions.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" disabled={saving} onClick={() => toggle(false)}>Cancelar</Button>
            <Button type="submit" disabled={saving || !valid}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
