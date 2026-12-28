import { useMemo, useState } from "react";
import { Search, Loader2, AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Deportista convocable (GET /training-sessions/eligible-players/ o /{id}/call-up/). */
export interface CallUpPlayer {
  player_id: string;
  full_name: string;
  /** Vacío o ausente para quien no puede editar la convocatoria. */
  document_id?: string;
  group: string | null;
  position: string;
  /** `true` si está a paz y salvo (sin mensualidades vencidas). */
  eligible: boolean;
  payment_state: "al_dia" | "pendiente" | "atrasado" | "por_activar";
  reason: string;
  selected?: boolean;
}

interface Props {
  players: CallUpPlayer[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  /** Ya convocados antes (al editar): siguen seleccionables aunque hoy estén en mora. */
  lockedIn?: Set<string>;
}

const initials = (name: string) =>
  name.split(" ").filter(Boolean).slice(0, 2).map((n) => n[0]).join("").toUpperCase();

export function MatchCallUpPicker({ players, loading, error, onRetry, selected, onChange, lockedIn }: Props) {
  const [query, setQuery] = useState("");

  const canSelect = (p: CallUpPlayer) => p.eligible || !!lockedIn?.has(p.player_id);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? players.filter((p) => p.full_name.toLowerCase().includes(q) || !!p.document_id?.toLowerCase().includes(q))
      : players;
  }, [players, query]);
  const selectable = players.filter(canSelect);
  const blockedCount = players.length - selectable.length;
  const allSelected = selectable.length > 0 && selectable.every((p) => selected.has(p.player_id));

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  const toggleAll = () => {
    onChange(allSelected ? new Set() : new Set(selectable.map((p) => p.player_id)));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" /> Cargando deportistas...
      </div>
    );
  }
  if (error) {
    return (
      <p className="text-xs text-destructive py-2">
        No se pudieron cargar los deportistas.{" "}
        <button type="button" className="underline" onClick={onRetry}>Reintentar</button>
      </p>
    );
  }
  if (players.length === 0) {
    return (
      <p className="text-xs text-muted-foreground py-2">
        Esta categoría no tiene deportistas confirmados para convocar.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8 h-9"
            placeholder="Buscar deportista"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={toggleAll}
          disabled={selectable.length === 0}
          className="whitespace-nowrap"
        >
          {allSelected ? "Quitar todos" : "Seleccionar todos los habilitados"}
        </Button>
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          <span className="font-semibold text-foreground">{selected.size}</span> de {players.length} convocados
        </span>
        {blockedCount > 0 && (
          <span className="flex items-center gap-1">
            <AlertTriangle className="w-3 h-3 text-destructive" /> {blockedCount} sin paz y salvo
          </span>
        )}
      </div>
      <div className="max-h-64 overflow-y-auto rounded-lg border divide-y">
        {visible.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">Ningún deportista coincide con la búsqueda.</p>
        ) : (
          visible.map((p) => {
            const enabled = canSelect(p);
            const checked = selected.has(p.player_id);
            const row = (
              <label
                key={p.player_id}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 text-sm",
                  enabled ? "cursor-pointer hover:bg-muted/40" : "cursor-not-allowed opacity-50 bg-muted/30",
                )}
              >
                <Checkbox
                  checked={checked}
                  disabled={!enabled}
                  onCheckedChange={() => enabled && toggle(p.player_id)}
                  aria-label={`Convocar a ${p.full_name}`}
                />
                <div className="w-7 h-7 rounded-full bg-primary/15 text-primary text-[10px] font-semibold flex items-center justify-center flex-shrink-0">
                  {initials(p.full_name)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{p.full_name}</p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {[p.group ? `Grupo ${p.group}` : null, p.position || null].filter(Boolean).join(" · ") || p.document_id}
                  </p>
                </div>
                {!p.eligible ? (
                  <Badge variant="outline" className="text-[10px] border-destructive/40 text-destructive whitespace-nowrap">
                    {p.payment_state === "por_activar" ? "Por activar" : "En mora"}
                  </Badge>
                ) : p.payment_state === "pendiente" ? (
                  <Badge variant="outline" className="text-[10px] whitespace-nowrap">Pago por vencer</Badge>
                ) : null}
              </label>
            );
            if (p.eligible) return row;
            return (
              <Tooltip key={p.player_id}>
                <TooltipTrigger asChild>{row}</TooltipTrigger>
                <TooltipContent>
                  {p.reason || "No está a paz y salvo"} — no puede ser convocado
                </TooltipContent>
              </Tooltip>
            );
          })
        )}
      </div>
      {blockedCount > 0 && (
        <p className="text-[11px] text-muted-foreground">
          Solo se pueden convocar deportistas a paz y salvo (sin mensualidades vencidas).
        </p>
      )}
    </div>
  );
}
