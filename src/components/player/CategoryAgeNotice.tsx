import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { AssignCategoryDialog } from "@/components/player/AssignCategoryDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { outOfRangeDetail, type OutOfRangePlayer } from "@/lib/categoryAge";
import { cn } from "@/lib/utils";
import type { ApiPlayer } from "@/pages/Players";

const COLLAPSED = 3;

interface CategoryAgeNoticeProps {
  players: OutOfRangePlayer[];
  onChanged: (player: ApiPlayer) => void;
  className?: string;
}

/** Quiénes están fuera del rango de edad de su categoría, con el botón para cambiarla. */
export function CategoryAgeNotice({ players, onChanged, className }: CategoryAgeNoticeProps) {
  const [changing, setChanging] = useState<OutOfRangePlayer | null>(null);
  const [expanded, setExpanded] = useState(false);
  if (players.length === 0) return null;

  return (
    <Card
      role="region"
      aria-label="Edad fuera de rango"
      className={cn("border-[hsl(var(--kpi-amber)/0.35)] bg-[hsl(var(--kpi-amber)/0.05)] px-4 py-3", className)}
    >
      <p className="flex items-center gap-2 text-sm font-semibold">
        <AlertTriangle className="h-4 w-4 shrink-0 text-[hsl(var(--kpi-amber))]" aria-hidden="true" />
        {players.length} {players.length === 1 ? "deportista" : "deportistas"} fuera del rango de edad de su categoría
      </p>
      <ul className="mt-1 max-h-96 divide-y divide-[hsl(var(--kpi-amber)/0.15)] overflow-y-auto">
        {(expanded ? players : players.slice(0, COLLAPSED)).map((player) => (
          <li key={player.id} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium [overflow-wrap:anywhere]">{player.name}</p>
              <p className="text-xs text-muted-foreground">{outOfRangeDetail(player)}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="min-h-11 shrink-0 sm:min-h-9"
              aria-label={`Cambiar de categoría a ${player.name}`}
              onClick={() => setChanging(player)}
            >
              Cambiar de categoría
            </Button>
          </li>
        ))}
      </ul>
      {players.length > COLLAPSED && (
        <Button variant="ghost" size="sm" className="min-h-11 px-2 sm:min-h-9" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Ver menos" : `Ver los ${players.length}`}
        </Button>
      )}
      <AssignCategoryDialog player={changing} change={changing} onClose={() => setChanging(null)} onAssigned={onChanged} />
    </Card>
  );
}
