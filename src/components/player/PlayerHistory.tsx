import { useState } from "react";
import { Activity, ClipboardCheck, History, MapPinned, Users, type LucideIcon } from "lucide-react";
import { CheckboxFilter } from "@/components/CheckboxFilter";
import { Badge } from "@/components/ui/badge";
import { usePagedList } from "@/hooks/use-paged-list";
import { HISTORY_KINDS, describeEvent, type HistoryEvent, type HistoryKind } from "@/lib/playerHistory";
import { PagedListFooter } from "./PagedListFooter";

const ICONS: Record<HistoryKind, LucideIcon> = {
  registration: ClipboardCheck,
  position: MapPinned,
  category: Users,
  evaluation: Activity,
};

const formatMoment = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** Línea de tiempo del deportista. `current` es su situación de hoy, para leer los cambios en contexto. */
export function PlayerHistory({ playerId, current }: { playerId: string; current: string }) {
  const [kinds, setKinds] = useState<HistoryKind[]>([]);
  const list = usePagedList<HistoryEvent>(`/players/${playerId}/history/`, kinds.length ? `kind=${kinds.join(",")}` : "");

  return (
    <section className="glass-card min-w-0 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-display font-semibold text-foreground">
            <History className="h-4 w-4 text-primary" /> Trazabilidad
            {list.count > 0 && <Badge variant="secondary" className="text-[10px]">{list.count}</Badge>}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">Hoy: {current}</p>
        </div>
        <div className="w-full sm:w-auto">
          <CheckboxFilter label="Tipo" options={HISTORY_KINDS} selected={kinds} onChange={setKinds} />
        </div>
      </div>

      <ol className="ml-4 border-l border-border/70">
        {list.items.map((event) => {
          const Icon = ICONS[event.kind];
          const { title, detail } = describeEvent(event);
          return (
            <li key={event.id} className="relative pb-5 pl-7 last:pb-1">
              <span className="absolute -left-4 top-0 flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-primary">
                <Icon className="h-3.5 w-3.5" aria-hidden />
              </span>
              <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">{title}</p>
              {detail && <p className="text-sm text-foreground/80 [overflow-wrap:anywhere]">{detail}</p>}
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatMoment(event.occurred_at)}{event.actor_name && ` · ${event.actor_name}`}
              </p>
            </li>
          );
        })}
      </ol>
      <PagedListFooter list={list} empty={kinds.length ? "No hay cambios de este tipo." : "Aún no hay cambios registrados."} />
    </section>
  );
}
