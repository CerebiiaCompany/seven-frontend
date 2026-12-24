import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import {
  OBSERVATION_KINDS, OBSERVATION_MAX_LENGTH, todayInBogota, type Observation, type ObservationKind,
} from "@/lib/observations";

interface ObservationDialogProps {
  /** Listado del deportista: `/players/{id}/observations/`. */
  url: string;
  /** Observación que se edita; sin ella se crea una nueva. */
  observation?: Observation;
  onClose: () => void;
  onSaved: () => void;
}

export function ObservationDialog({ url, observation, onClose, onSaved }: ObservationDialogProps) {
  const [text, setText] = useState(observation?.text ?? "");
  const [kind, setKind] = useState<ObservationKind>(observation?.kind ?? "general");
  const [observedOn, setObservedOn] = useState(observation?.observed_on ?? todayInBogota());
  const [shared, setShared] = useState(observation?.shared_with_player ?? false);
  const [saving, setSaving] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !text.trim()) return;
    setSaving(true);
    const payload = { text: text.trim(), kind, observed_on: observedOn, shared_with_player: shared };
    try {
      await (observation ? api.patch(`${url}${observation.id}/`, payload) : api.post(url, payload));
      toast({ title: observation ? "Observación actualizada" : "Observación guardada" });
      onSaved();
      onClose();
    } catch (error) {
      toast({ title: apiErrorMessage(error, "No se pudo guardar la observación"), variant: "destructive" });
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-lg sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle>{observation ? "Editar observación" : "Nueva observación"}</DialogTitle>
          <DialogDescription>Solo temas deportivos: no escribas información médica ni psicológica.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="observation-kind">Tipo</Label>
              <Select value={kind} onValueChange={(value) => setKind(value as ObservationKind)}>
                <SelectTrigger id="observation-kind"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {OBSERVATION_KINDS.map((k) => <SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="observation-date">Fecha</Label>
              <Input
                id="observation-date" type="date" required max={todayInBogota()}
                value={observedOn} onChange={(e) => setObservedOn(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="observation-text">Observación</Label>
            <Textarea
              id="observation-text" required rows={5} maxLength={OBSERVATION_MAX_LENGTH}
              value={text} onChange={(e) => setText(e.target.value)}
            />
            <p className="text-right text-xs tabular-nums text-muted-foreground">{text.length}/{OBSERVATION_MAX_LENGTH}</p>
          </div>
          <div className="flex items-start gap-3 rounded-lg border border-border p-3">
            <Switch
              id="observation-shared" checked={shared} onCheckedChange={setShared}
              aria-describedby="observation-shared-help" className="mt-0.5"
            />
            <div className="min-w-0">
              <Label htmlFor="observation-shared">Compartir con el deportista y su familia</Label>
              <p id="observation-shared-help" className="mt-1 text-xs text-muted-foreground">
                {shared
                  ? "La verán en su portal, con tu nombre, y recibirán un aviso la primera vez."
                  : "Ahora es interna: solo la ven los administradores y los entrenadores a cargo."}
              </p>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={saving || !text.trim()}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
