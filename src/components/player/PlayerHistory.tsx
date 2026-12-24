import { History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { usePagedList } from "@/hooks/use-paged-list";
import { describePositionChange, type PositionChange } from "@/lib/playerHistory";
import { ChangePositionDialog } from "./ChangePositionDialog";
import { PagedListFooter } from "./PagedListFooter";

interface PlayerHistoryProps {
  playerId: string;
  /** Posición de hoy. */
  current: string;
  /** Solo se cambia la de un deportista confirmado. */
  canChange: boolean;
  onPositionChanged: (position: string) => void;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });

/** Cambios de posición de juego del deportista, del más reciente al más antiguo. */
export function PlayerHistory({ playerId, current, canChange, onPositionChanged }: PlayerHistoryProps) {
  const list = usePagedList<PositionChange>(`/players/${playerId}/history/`, "kind=position");

  return (
    <section className="glass-card min-w-0 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-display font-semibold text-foreground">
            <History className="h-4 w-4 text-primary" /> Trazabilidad de posiciones
            {list.count > 0 && <Badge variant="secondary" className="text-[10px]">{list.count}</Badge>}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">Hoy: {current}</p>
        </div>
        {/* Si el listado falla (p. ej. no lo tiene a cargo), tampoco podría cambiarla. */}
        {canChange && !list.error && (
          <ChangePositionDialog
            playerId={playerId}
            current={current}
            onChanged={(position) => {
              onPositionChanged(position);
              list.reload();
            }}
          />
        )}
      </div>

      <ol className="ml-1 border-l border-border/70">
        {list.items.map((change) => (
          <li key={change.id} className="relative pb-3 pl-4 last:pb-0">
            <span aria-hidden className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
            <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">{describePositionChange(change)}</p>
            <p className="text-xs text-muted-foreground">
              {formatDate(change.occurred_at)}{change.actor_name && ` · ${change.actor_name}`}
            </p>
          </li>
        ))}
      </ol>
      <PagedListFooter list={list} empty="Aún no ha cambiado de posición." />
    </section>
  );
}
