interface NamedRef {
  id: string;
  name: string;
}

export interface CategoryOption extends NamedRef {
  groups: NamedRef[];
  age_range?: string;
}

export interface CategoryGroupValue {
  category: CategoryOption | null;
  groupId: string;
}

export const NO_CATEGORY_GROUP: CategoryGroupValue = { category: null, groupId: "" };

/** Una categoría con grupos exige elegir uno. */
export const needsGroup = ({ category, groupId }: CategoryGroupValue) => Boolean(category?.groups.length) && !groupId;
