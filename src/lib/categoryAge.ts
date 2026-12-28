/**
 * Aviso de edad fuera del rango de la categoría. Lo calcula el backend, que solo
 * lo envía al administrador, al auxiliar y al entrenador a cargo; `null` = sin aviso.
 */
export interface CategoryAgeAlert {
  age: number;
  /** "13 a 14 años" */
  range_label: string;
  /** Categoría cuyo rango incluye la edad, si hay alguna. */
  suggested_category_id: string | null;
}

export interface OutOfRangePlayer {
  id: string;
  name: string;
  categoryId: string;
  /** Categoría y grupo: "Sub-15 A". */
  team: string;
  alert: CategoryAgeAlert;
}

interface PlayerRow {
  id: string;
  full_name: string;
  category: { id: string; name: string } | null;
  group: { name: string } | null;
  category_age_alert?: CategoryAgeAlert | null;
}

export const outOfRange = ({ id, full_name, category, group, category_age_alert: alert }: PlayerRow): OutOfRangePlayer | null =>
  alert && category
    ? { id, name: full_name || "Sin nombre", categoryId: category.id, team: [category.name, group?.name].filter(Boolean).join(" "), alert }
    : null;

/** "17 años · Sub-15 A (14 a 15 años)" */
export const outOfRangeDetail = ({ alert, team }: OutOfRangePlayer) =>
  `${alert.age} ${alert.age === 1 ? "año" : "años"} · ${team} (${alert.range_label})`;
