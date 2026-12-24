import { MessageSquareText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { usePagedList } from "@/hooks/use-paged-list";
import { formatObservationDate, observationKindLabel, type SharedObservation } from "@/lib/observations";
import { PagedListFooter } from "./PagedListFooter";

/** Portal Futbolista: solo las observaciones que el club decidió compartir. */
export function MyObservations() {
  const list = usePagedList<SharedObservation>("/players/me/observations/");
  return (
    <Card className="min-w-0 p-6">
      <h3 className="mb-2 flex items-center gap-2 font-semibold">
        <MessageSquareText className="h-4 w-4 text-primary" /> Observaciones de tus entrenadores
      </h3>
      <ul className="divide-y divide-border/50">
        {list.items.map((observation) => (
          <li key={observation.id} className="py-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <Badge variant="outline" className="text-[10px]">{observationKindLabel(observation.kind)}</Badge>
              <span>{formatObservationDate(observation.observed_on)}</span>
              {observation.author_name && <span className="[overflow-wrap:anywhere]">· {observation.author_name}</span>}
            </div>
            <p className="mt-1.5 whitespace-pre-line text-sm [overflow-wrap:anywhere]">{observation.text}</p>
          </li>
        ))}
      </ul>
      <PagedListFooter list={list} empty="Aún no te han compartido observaciones." />
    </Card>
  );
}
