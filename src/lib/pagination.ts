import api from "@/lib/api";

/**
 * Tope de `page_size` en el backend (`StandardResultsPagination`). Si el backend
 * entrega páginas más cortas, se sigue avanzando mientras haya `next`.
 */
const MAX_PAGE_SIZE = 500;

/**
 * Recorre todas las páginas de un listado de la API. Si falla alguna, falla
 * todo: nunca devuelve una lista a medias.
 */
export async function fetchAllPages<T extends { id: string }>(url: string, params: Record<string, string> = {}): Promise<T[]> {
  // Por id: si alguien crea un registro mientras se recorre, el último de una
  // página se corre a la siguiente y llegaría dos veces.
  const items = new Map<string, T>();
  for (let page = 1; ; page++) {
    const { data } = await api.get<{ results: T[]; next: string | null }>(url, {
      params: { ...params, page, page_size: MAX_PAGE_SIZE },
    });
    for (const item of data.results) if (!items.has(item.id)) items.set(item.id, item);
    if (!data.next) return [...items.values()];
  }
}
