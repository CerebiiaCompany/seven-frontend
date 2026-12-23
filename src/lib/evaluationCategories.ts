import api from "@/lib/api";

interface NamedRef {
  id: string;
  name: string;
}

interface CatalogCategory extends NamedRef {
  groups: NamedRef[];
}

/** Fila de `/coaches/me/categories/`: `group_id` nulo = toda la categoría. */
export interface CoachCategoryAssignment {
  category_id: string;
  group_id: string | null;
}

export interface EvaluationCategory extends CatalogCategory {
  /** Tiene la categoría completa (también a los deportistas sin grupo). */
  whole: boolean;
}

/**
 * Catálogo limitado a lo que el entrenador tiene a cargo, con la misma regla
 * del backend (`CoachAssignmentService`): tener todos los grupos equivale a
 * tener la categoría completa.
 */
export const categoriesInCharge = (
  assignments: CoachCategoryAssignment[],
  catalog: CatalogCategory[],
): EvaluationCategory[] =>
  catalog.flatMap((category) => {
    const own = assignments.filter((a) => a.category_id === category.id);
    if (own.length === 0) return [];
    const groups = category.groups.filter((g) => own.some((a) => a.group_id === g.id));
    const whole = own.some((a) => a.group_id === null) || (groups.length > 0 && groups.length === category.groups.length);
    return [{ ...category, groups: whole ? category.groups : groups, whole }];
  });

/** Un entrenador solo evalúa sus categorías/grupos; los demás roles ven el catálogo completo. */
export const fetchEvaluationCategories = async (role: string | undefined): Promise<EvaluationCategory[]> => {
  if (role !== "coach") {
    const { data } = await api.get<CatalogCategory[]>("/categories/");
    return data.map((c) => ({ ...c, whole: true }));
  }
  const [assignments, catalog] = await Promise.all([
    api.get<CoachCategoryAssignment[]>("/coaches/me/categories/"),
    api.get<CatalogCategory[]>("/categories/"),
  ]);
  return categoriesInCharge(assignments.data, catalog.data);
};

export const isPlayerInCharge = (
  player: { category: NamedRef | null; group: NamedRef | null },
  categories: EvaluationCategory[],
): boolean => {
  const category = categories.find((c) => c.id === player.category?.id);
  return !!category && (category.whole || category.groups.some((g) => g.id === player.group?.id));
};
