import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem } from "@/components/ui/pagination";
import type { PaginationState } from "@/hooks/use-pagination";
import { cn } from "@/lib/utils";

/** Hasta 7 posiciones: primera, última y las vecinas de la actual; `null` es "…". */
const pageSlots = (page: number, pages: number): (number | null)[] => {
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (pages <= 7) return range(1, pages);
  if (page <= 4) return [...range(1, 5), null, pages];
  if (page >= pages - 3) return [1, null, ...range(pages - 4, pages)];
  return [1, null, page - 1, page, page + 1, null, pages];
};

interface ListPaginationProps {
  pagination: Pick<PaginationState, "page" | "pages" | "pageSize" | "total" | "goTo">;
  /** Qué se lista, en plural: "deportistas", "pagos"… */
  label: string;
  className?: string;
}

/** Controles debajo de una lista paginada con `usePagination`. No se muestran si todo cabe en una página. */
export function ListPagination({ pagination, label, className }: ListPaginationProps) {
  const { page, pages, pageSize, total, goTo } = pagination;
  if (pages <= 1) return null;

  // `aria-disabled` y no `disabled`: al llegar a un extremo, el botón conserva el foco del teclado.
  const step = (to: number, name: string, icon: React.ReactNode) => {
    const unavailable = to < 1 || to > pages;
    return (
      <PaginationItem>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn("w-8 px-0 sm:w-auto sm:px-3", unavailable && "cursor-not-allowed opacity-50")}
          aria-label={`Página ${name.toLowerCase()}`}
          aria-disabled={unavailable}
          onClick={() => !unavailable && goTo(to)}
        >
          {to < page && icon}
          <span className="hidden sm:inline">{name}</span>
          {to > page && icon}
        </Button>
      </PaginationItem>
    );
  };

  return (
    <div className={cn("mt-4 flex flex-col items-center gap-3 sm:flex-row sm:justify-between", className)}>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        Mostrando {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} de {total} {label}
      </p>
      <Pagination aria-label={`Paginación de ${label}`} className="mx-0 w-auto">
        <PaginationContent className="flex-wrap justify-center gap-0 sm:gap-1">
          {step(page - 1, "Anterior", <ChevronLeft className="h-4 w-4" />)}
          {pageSlots(page, pages).map((slot, i) => (
            <PaginationItem key={slot ?? `gap-${i}`}>
              {slot === null ? (
                <PaginationEllipsis className="w-5 sm:w-8" />
              ) : (
                <Button
                  type="button"
                  variant={slot === page ? "default" : "ghost"}
                  size="sm"
                  className="min-w-8 px-1"
                  aria-label={`Página ${slot}`}
                  aria-current={slot === page ? "page" : undefined}
                  onClick={() => goTo(slot)}
                >
                  {slot}
                </Button>
              )}
            </PaginationItem>
          ))}
          {step(page + 1, "Siguiente", <ChevronRight className="h-4 w-4" />)}
        </PaginationContent>
      </Pagination>
    </div>
  );
}
