import { useCallback, useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";

/**
 * Listado paginado de la API que crece con "Ver más". `reload` vuelve a la
 * primera página (tras crear, editar o eliminar). `query` son parámetros fijos,
 * como un filtro: al cambiar, también se empieza de nuevo.
 */
export function usePagedList<T extends { id: string }>(url: string, query = "") {
  const [items, setItems] = useState<T[]>([]);
  const [count, setCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const page = useRef(0);
  // Descarta la respuesta de una petición que ya fue reemplazada por otra.
  const request = useRef(0);

  const load = useCallback((nextPage: number) => {
    const current = ++request.current;
    setLoading(true);
    setError(null);
    return api
      .get<{ count: number; next: string | null; results: T[] }>(`${url}?page=${nextPage}${query && `&${query}`}`)
      .then(({ data }) => {
        if (current !== request.current) return;
        page.current = nextPage;
        setCount(data.count);
        setHasMore(!!data.next);
        // Por id: si entró un registro nuevo, el último de la página anterior llega otra vez.
        setItems((prev) => {
          if (nextPage === 1) return data.results;
          const known = new Set(prev.map((item) => item.id));
          return [...prev, ...data.results.filter((item) => !known.has(item.id))];
        });
      })
      .catch((e) => {
        if (current === request.current) setError(apiErrorMessage(e, "No se pudo cargar la información."));
      })
      .finally(() => {
        if (current === request.current) setLoading(false);
      });
  }, [url, query]);

  useEffect(() => {
    setItems([]);
    setHasMore(false);
    load(1);
    // Es un contador, no un nodo: lo que se quiere es su valor al desmontar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { request.current++; };
  }, [load]);

  const reload = useCallback(() => load(1), [load]);
  const loadMore = useCallback(() => load(page.current + 1), [load]);

  return { items, count, hasMore, loading, error, reload, loadMore };
}
