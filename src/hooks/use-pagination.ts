import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, type Location } from "react-router-dom";

interface PaginationOptions {
  /** Cantidad de elementos ya filtrados; `undefined` mientras no se conoce. */
  total: number | undefined;
  pageSize: number;
  /** Parámetro de la URL donde se guarda la página. Cada lista de una pantalla usa el suyo; sin él, no pasa por la URL. */
  param?: string;
  /** Al cambiar (búsqueda, filtros, pestaña) se vuelve a la página 1. */
  resetKey?: string;
}

export interface PaginationState {
  /** Página actual, siempre dentro del rango. */
  page: number;
  pages: number;
  pageSize: number;
  total: number;
  /** Cambia de página y sube al inicio de la lista. */
  goTo: (page: number) => void;
  /** Los elementos de la página actual, si la lista completa está en el navegador. */
  slice: <T>(items: T[]) => T[];
  /** Va en el contenedor de la lista. */
  listRef: React.RefObject<HTMLDivElement>;
}

/** Entero positivo o 1: `?page=abc`, `?page=-2` y `?page=1.5` abren la primera. */
const parsePage = (raw: string | null) => {
  const page = /^\d+$/.test(raw ?? "") ? Number(raw) : 1;
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
};

/**
 * Cambios de URL aún sin aplicar, por `location`: si dos listas cambian de
 * página a la vez, la segunda parte de lo que escribió la primera.
 */
const pendingParams = new WeakMap<Location, URLSearchParams>();

/** Paginación de una lista; los controles son `ListPagination`. */
export function usePagination({ total, pageSize, param, resetKey = "" }: PaginationOptions): PaginationState {
  const navigate = useNavigate();
  const location = useLocation();
  const [localPage, setLocalPage] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);

  const requested = param ? parsePage(new URLSearchParams(location.search).get(param)) : localPage;
  const pages = Math.max(1, Math.ceil((total ?? 0) / pageSize));
  // Sin total todavía no se recorta: se perdería la página de la URL.
  const page = total === undefined ? requested : Math.min(requested, pages);

  const setPage = useCallback(
    (next: number) => {
      if (!param) return setLocalPage(next);
      const params = pendingParams.get(location) ?? new URLSearchParams(location.search);
      if ((params.get(param) ?? "1") === String(next)) return;
      if (next > 1) params.set(param, String(next));
      else params.delete(param);
      pendingParams.set(location, params);
      // Reemplaza: «Atrás» sale del listado en vez de recorrer las páginas vistas.
      navigate({ search: params.toString(), hash: location.hash }, { replace: true, state: location.state });
    },
    [param, location, navigate],
  );

  const lastResetKey = useRef(resetKey);
  useEffect(() => {
    if (lastResetKey.current === resetKey) return;
    lastResetKey.current = resetKey;
    setPage(1);
  }, [resetKey, setPage]);

  const goTo = (next: number) => {
    setPage(Math.min(Math.max(next, 1), pages));
    listRef.current?.scrollIntoView?.({ block: "start" });
  };

  return {
    page,
    pages,
    pageSize,
    total: total ?? 0,
    goTo,
    slice: (items) => items.slice((page - 1) * pageSize, page * pageSize),
    listRef,
  };
}
