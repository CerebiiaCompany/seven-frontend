import api from "@/lib/api";

/** Tope de `page_size` en el backend (`StandardResultsPagination`): pedir más no trae más. */
const MAX_PAGE_SIZE = 100;

/** Recorre todas las páginas de un listado de la API. */
export async function fetchAllPages<T>(url: string, params: Record<string, string> = {}): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const { data } = await api.get<{ results: T[]; next: string | null }>(url, {
      params: { ...params, page, page_size: MAX_PAGE_SIZE },
    });
    items.push(...data.results);
    if (!data.next) return items;
  }
}
