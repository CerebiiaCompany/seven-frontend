import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import api from "@/lib/api";
import type { CategoryGroupValue, CategoryOption } from "@/lib/categoryGroup";

interface CategoryGroupFieldsProps {
  value: CategoryGroupValue;
  onChange: (value: CategoryGroupValue) => void;
  disabled?: boolean;
  /** Para cambiar de categoría: propone una, omite la actual y muestra el rango de edad de cada una. */
  change?: { suggestedId: string | null; currentId: string };
}

/**
 * Selectores de categoría activa y grupo. Carga las categorías al montarse.
 *
 * Al elegir una opción por código, el Select de Radix avisa un valor vacío antes
 * de tenerla en la lista: se ignora, o borraría la elección.
 */
export function CategoryGroupFields({ value, onChange, disabled, change }: CategoryGroupFieldsProps) {
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const { category, groupId } = value;
  const suggestion = useRef(change?.suggestedId);
  const options = categories.filter((c) => c.id !== change?.currentId);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await api.get<CategoryOption[]>("/categories/");
      setCategories(data);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Solo al cargar: después manda lo que elija la persona.
  useEffect(() => {
    const suggested = categories.find((c) => c.id === suggestion.current);
    if (!suggested) return;
    suggestion.current = null;
    onChange({ category: suggested, groupId: suggested.groups.length === 1 ? suggested.groups[0].id : "" });
  }, [categories, onChange]);

  return (
    <>
      <div>
        <Label htmlFor="player-category">Categoría</Label>
        {failed ? (
          <div className="flex items-center justify-between gap-3 mt-1.5">
            <p className="text-xs text-destructive">No se pudieron cargar las categorías.</p>
            <Button type="button" size="sm" variant="outline" onClick={load}>Reintentar</Button>
          </div>
        ) : (
          <Select
            value={category?.id ?? ""}
            onValueChange={(id) => id && onChange({ category: categories.find((c) => c.id === id) ?? null, groupId: "" })}
            disabled={disabled || loading || options.length === 0}
          >
            <SelectTrigger id="player-category">
              <SelectValue
                placeholder={
                  loading
                    ? "Cargando categorías..."
                    : options.length === 0
                    ? change ? "No hay otras categorías" : "No hay categorías creadas"
                    : "Selecciona una categoría"
                }
              />
            </SelectTrigger>
            <SelectContent>
              {options.map((c) => (
                <SelectItem key={c.id} value={c.id}>{change && c.age_range ? `${c.name} (${c.age_range})` : c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <div>
        <Label htmlFor="player-group">Grupo</Label>
        {category && category.groups.length === 0 ? (
          <p className="text-xs text-muted-foreground mt-1.5">Esta categoría no tiene grupos creados.</p>
        ) : (
          <Select value={groupId} onValueChange={(id) => id && onChange({ category, groupId: id })} disabled={disabled || !category}>
            <SelectTrigger id="player-group">
              <SelectValue placeholder={category ? "Selecciona un grupo" : "Selecciona primero una categoría"} />
            </SelectTrigger>
            <SelectContent>
              {category?.groups.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>
    </>
  );
}
