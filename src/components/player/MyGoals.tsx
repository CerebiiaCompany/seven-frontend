import { useCallback, useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { Loader2, Pencil, Plus, Target, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { toast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";

type Goal = { id: string; label: string; current: number; total: number };

const GOALS_URL = "/players/me/goals/";
const LABEL_MAX_LENGTH = 80; // el mismo límite del backend

const wholeNumber = (text: string, min: number) => {
  const value = Number(text);
  return text.trim() !== "" && Number.isInteger(value) && value >= min ? value : null;
};

/** Portal Futbolista: objetivos personales. El backend solo se los entrega al propio deportista. */
export function MyGoals() {
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  /** Objetivo que se está eliminando; mientras tanto no se puede pulsar nada más. */
  const [removing, setRemoving] = useState<string | null>(null);
  /** "new" = registrar uno; un objetivo = cambiar su avance. */
  const [editing, setEditing] = useState<"new" | Goal | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const { data } = await api.get<Goal[]>(GOALS_URL);
      setGoals(data);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleSaved = (goal: Goal) => {
    setGoals((prev) => {
      const list = prev ?? [];
      return list.some((g) => g.id === goal.id) ? list.map((g) => (g.id === goal.id ? goal : g)) : [...list, goal];
    });
    setEditing(null);
  };

  const remove = async (goal: Goal) => {
    setRemoving(goal.id);
    try {
      await api.delete(`${GOALS_URL}${goal.id}/`);
    } catch (error) {
      // 404: ya se había eliminado desde otro dispositivo
      if (!(isAxiosError(error) && error.response?.status === 404)) {
        toast({
          title: "No se pudo eliminar el objetivo",
          description: apiErrorMessage(error, "Revisa tu conexión e inténtalo de nuevo."),
          variant: "destructive",
        });
        return;
      }
    } finally {
      setRemoving(null);
    }
    setGoals((prev) => prev?.filter((g) => g.id !== goal.id) ?? null);
    addRef.current?.focus();
  };

  return (
    <Card className="min-w-0 p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <Target className="h-4 w-4 text-primary" /> Objetivos del mes
          </h3>
          <p className="text-xs text-muted-foreground">Solo tú los ves.</p>
        </div>
        <Button
          ref={addRef} size="sm" variant="outline" className="gap-1.5"
          onClick={() => setEditing("new")} disabled={!goals || removing !== null}
        >
          <Plus className="h-3.5 w-3.5" /> Registrar objetivo
        </Button>
      </div>

      {loadError ? (
        <p role="alert" className="py-4 text-center text-sm text-muted-foreground">
          <span>No se pudieron cargar tus objetivos.</span>{" "}
          <button type="button" className="underline" onClick={load}>Reintentar</button>
        </p>
      ) : !goals ? (
        <p role="status" className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando objetivos...
        </p>
      ) : goals.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">Aún no tienes objetivos. Registra el primero.</p>
      ) : (
        <ul className="space-y-4">
          {goals.map((goal) => (
            <li key={goal.id}>
              <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{goal.label}</span>
                <div className="flex flex-shrink-0 items-center">
                  <span className="mr-1 text-muted-foreground">{goal.current} / {goal.total}</span>
                  <Button
                    variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground"
                    aria-label={`Actualizar avance de ${goal.label}`} title="Actualizar avance"
                    onClick={() => setEditing(goal)} disabled={removing !== null}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground hover:text-destructive"
                    aria-label={`Eliminar ${goal.label}`} title="Eliminar"
                    onClick={() => remove(goal)} disabled={removing !== null}
                  >
                    {removing === goal.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
              <Progress aria-label={goal.label} value={Math.min((goal.current / goal.total) * 100, 100)} />
            </li>
          ))}
        </ul>
      )}

      {editing && <GoalDialog goal={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={handleSaved} />}
    </Card>
  );
}

/** Registra un objetivo (`goal` nulo) o cambia el avance de uno. */
function GoalDialog({ goal, onClose, onSaved }: { goal: Goal | null; onClose: () => void; onSaved: (goal: Goal) => void }) {
  const [label, setLabel] = useState("");
  const [current, setCurrent] = useState(String(goal?.current ?? 0));
  const [total, setTotal] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const progress = wholeNumber(current, 0);
    const target = goal ? goal.total : wholeNumber(total, 1);
    if (!goal && !label.trim()) return setError("Escribe tu objetivo.");
    if (progress === null) return setError("El avance debe ser un número entero, desde cero.");
    if (target === null) return setError("La meta debe ser un número entero mayor que cero.");

    setError("");
    setSaving(true);
    try {
      const { data } = goal
        ? await api.patch<Goal>(`${GOALS_URL}${goal.id}/`, { current: progress })
        : await api.post<Goal>(GOALS_URL, { label: label.trim(), current: progress, total: target });
      onSaved(data);
      toast({ title: goal ? "Avance actualizado" : "Objetivo añadido" });
    } catch (failure) {
      setError(apiErrorMessage(failure, "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo."));
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent>
        <form noValidate onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{goal ? "Actualizar avance" : "Registrar objetivo del mes"}</DialogTitle>
            <DialogDescription className="[overflow-wrap:anywhere]">
              {goal ? goal.label : "Define un objetivo medible y su meta para el mes."}
            </DialogDescription>
          </DialogHeader>
          {!goal && (
            <div className="space-y-2">
              <Label htmlFor="goal-label">Objetivo</Label>
              <Input
                id="goal-label" placeholder="Ej. Tiros al arco" maxLength={LABEL_MAX_LENGTH}
                value={label} onChange={(e) => setLabel(e.target.value)}
              />
            </div>
          )}
          <div className={goal ? "" : "grid grid-cols-2 gap-3"}>
            <div className="space-y-2">
              <Label htmlFor="goal-current">{goal ? `Avance (meta: ${goal.total})` : "Actual"}</Label>
              <Input id="goal-current" type="number" min="0" step="1" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </div>
            {!goal && (
              <div className="space-y-2">
                <Label htmlFor="goal-total">Meta</Label>
                <Input
                  id="goal-total" type="number" min="1" step="1" placeholder="10"
                  value={total} onChange={(e) => setTotal(e.target.value)}
                />
              </div>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Guardando..." : goal ? "Guardar avance" : "Guardar objetivo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
