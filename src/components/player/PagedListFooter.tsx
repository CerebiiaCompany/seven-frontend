import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { usePagedList } from "@/hooks/use-paged-list";

type PagedList = Pick<ReturnType<typeof usePagedList>, "items" | "hasMore" | "loading" | "error" | "reload" | "loadMore">;

/** Estado de un `usePagedList` debajo de su lista: cargando, error, vacío o "Ver más". */
export function PagedListFooter({ list, empty }: { list: PagedList; empty: string }) {
  const { items, hasMore, loading, error, reload, loadMore } = list;
  if (error) {
    return (
      <p className="py-2 text-sm text-muted-foreground" role="alert">
        {error}{" "}
        <button type="button" className="underline" onClick={items.length ? loadMore : reload}>Reintentar</button>
      </p>
    );
  }
  if (loading && !items.length) {
    return (
      <p className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
      </p>
    );
  }
  if (!items.length) return <p className="py-2 text-sm text-muted-foreground">{empty}</p>;
  if (!hasMore) return null;
  return (
    <Button variant="outline" size="sm" className="mt-3 w-full sm:w-auto" disabled={loading} onClick={loadMore}>
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Ver más
    </Button>
  );
}
