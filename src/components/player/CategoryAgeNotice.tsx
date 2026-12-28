import { useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { AssignCategoryDialog } from "@/components/player/AssignCategoryDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { outOfRangeDetail, type OutOfRangePlayer } from "@/lib/categoryAge";
import { cn } from "@/lib/utils";
import type { ApiPlayer } from "@/pages/Players";

interface CategoryAgeNoticeProps {
  players: OutOfRangePlayer[];
  onChanged: (player: ApiPlayer) => void;
  className?: string;
  /** En la ficha de un deportista: sin contar ni repetir su nombre. */
  single?: boolean;
}

/**
 * Ventana flotante con quiénes están fuera del rango de edad de su categoría y
 * el botón para cambiarla. Al cerrarla no vuelve hasta entrar otra vez a la
 * pantalla: por eso debe quedar montada aunque `players` esté vacío.
 */
export function CategoryAgeNotice({ players, onChanged, className, single = false }: CategoryAgeNoticeProps) {
  const [changing, setChanging] = useState<OutOfRangePlayer | null>(null);
  const [closed, setClosed] = useState(false);
  if (closed || players.length === 0) return null;

  return (
    <Card
      role="region"
      aria-label="Edad fuera de rango"
      // Debajo de la barra superior del móvil (z-40), los diálogos (z-50) y los avisos (z-100).
      className={cn(
        "fixed inset-x-4 top-[4.5rem] z-30 flex max-h-[50dvh] flex-col border-[hsl(var(--kpi-amber)/0.5)] shadow-xl",
        "animate-in fade-in slide-in-from-top-2 motion-reduce:animate-none sm:left-auto sm:w-[17rem] lg:top-4",
        className,
      )}
    >
      <div className="flex items-start gap-2 pl-4 pr-1 pt-1">
        <AlertTriangle className="mt-3 h-4 w-4 shrink-0 text-[hsl(var(--kpi-amber))]" aria-hidden="true" />
        <p className="min-w-0 flex-1 py-2.5 text-sm font-semibold">
          {single
            ? "Fuera del rango de edad de su categoría"
            : `${players.length} ${players.length === 1 ? "deportista" : "deportistas"} fuera del rango de edad de su categoría`}
        </p>
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 sm:h-10 sm:w-10" aria-label="Cerrar aviso" onClick={() => setClosed(true)}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <ul className="min-h-0 divide-y divide-border overflow-y-auto overscroll-contain px-4 pb-1">
        {players.map((player) => (
          <li key={player.id} className="space-y-2 py-2.5">
            <div>
              {!single && <p className="text-sm font-medium [overflow-wrap:anywhere]">{player.name}</p>}
              <p className="text-xs text-muted-foreground">{outOfRangeDetail(player)}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="min-h-11 w-full sm:min-h-9"
              aria-label={`Cambiar de categoría a ${player.name}`}
              onClick={() => setChanging(player)}
            >
              Cambiar de categoría
            </Button>
          </li>
        ))}
      </ul>
      <AssignCategoryDialog player={changing} change={changing} onClose={() => setChanging(null)} onAssigned={onChanged} />
    </Card>
  );
}
