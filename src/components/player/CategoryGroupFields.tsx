import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import api from "@/lib/api";
import type { CategoryGroupValue, CategoryOption } from "@/lib/categoryGroup";

interface CategoryGroupFieldsProps {
  value: CategoryGroupValue;
  onChange: (value: CategoryGroupValue) => void;
  disabled?: boolean;
}

/** Selectores de categoría activa y grupo. Carga las categorías al montarse. */
export function CategoryGroupFields({ value, onChange, disabled }: CategoryGroupFieldsProps) {
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const { category, groupId } = value;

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
            onValueChange={(id) => onChange({ category: categories.find((c) => c.id === id) ?? null, groupId: "" })}
            disabled={disabled || loading || categories.length === 0}
          >
            <SelectTrigger id="player-category">
              <SelectValue
                placeholder={
                  loading
                    ? "Cargando categorías..."
                    : categories.length === 0
                    ? "No hay categorías creadas"
                    : "Selecciona una categoría"
                }
              />
            </SelectTrigger>
            <SelectContent>
              {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      <div>
        <Label htmlFor="player-group">Grupo</Label>
        {category && category.groups.length === 0 ? (
          <p className="text-xs text-muted-foreground mt-1.5">Esta categoría no tiene grupos creados.</p>
        ) : (
          <Select value={groupId} onValueChange={(id) => onChange({ category, groupId: id })} disabled={disabled || !category}>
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
