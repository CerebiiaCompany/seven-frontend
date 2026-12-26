import { useCallback, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Plus, Trash2, X } from "lucide-react";

interface CategoryGroup {
  id: string;
  name: string;
}

interface CategoryRow {
  id: string;
  name: string;
  age_range: string;
  groups: CategoryGroup[];
}

const DEFAULT_NAME = "Nueva categoría";

/** El backend no admite nombres repetidos: "Nueva categoría", "Nueva categoría 2", ... */
const nextName = (rows: CategoryRow[]) => {
  const used = new Set(rows.map((r) => r.name.trim().toLowerCase()));
  let name = DEFAULT_NAME;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${DEFAULT_NAME} ${n}`;
  return name;
};

/**
 * Categorías del club, persistidas en el backend (`/api/v1/categories/`).
 * Cada categoría puede dividirse en grupos (A, B, C, ...) cuando tiene más
 * deportistas de los que caben en un solo equipo/horario.
 */
export function CategoriesPanel() {
  const [rows, setRows] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [groupDrafts, setGroupDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<CategoryRow[]>("/categories/");
      setDenied(false);
      setRows(data);
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 403) {
        setDenied(true);
      } else {
        toast({ title: "No se pudieron cargar las categorías", variant: "destructive" });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const persist = async (
    id: string,
    patch: Partial<{ name: string; age_range: string; groups: string[] }>,
  ) => {
    const current = rows.find((r) => r.id === id);
    if (!current) return;
    const payload = {
      name: patch.name ?? current.name,
      age_range: patch.age_range ?? current.age_range,
      groups: patch.groups ?? current.groups.map((g) => g.name),
    };
    try {
      const { data } = await api.put<CategoryRow>(`/categories/${id}/`, payload);
      setRows((prev) => prev.map((r) => (r.id === id ? data : r)));
    } catch (error) {
      toast({ title: apiErrorMessage(error, "No se pudo guardar la categoría"), variant: "destructive" });
      load();
    }
  };

  const setLocal = (id: string, patch: Partial<CategoryRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const createCategory = async () => {
    try {
      const { data } = await api.post<CategoryRow>("/categories/", {
        name: nextName(rows), age_range: "", groups: [],
      });
      setRows((prev) => [...prev, data]);
    } catch (error) {
      toast({ title: apiErrorMessage(error, "No se pudo crear la categoría"), variant: "destructive" });
    }
  };

  const deleteCategory = async ({ id, name }: CategoryRow) => {
    try {
      await api.delete(`/categories/${id}/`);
      setRows((prev) => prev.filter((r) => r.id !== id));
      toast({ title: `Categoría "${name}" eliminada` });
    } catch (error) {
      toast({ title: apiErrorMessage(error, "No se pudo eliminar la categoría"), variant: "destructive" });
    }
  };

  const addGroup = (row: CategoryRow) => {
    const draft = (groupDrafts[row.id] || "").trim().toUpperCase();
    if (!draft) return;
    if (row.groups.some((g) => g.name.toUpperCase() === draft)) {
      toast({ title: `El grupo "${draft}" ya existe en esta categoría`, variant: "destructive" });
      return;
    }
    persist(row.id, { groups: [...row.groups.map((g) => g.name), draft] });
    setGroupDrafts((prev) => ({ ...prev, [row.id]: "" }));
  };

  const removeGroup = (row: CategoryRow, groupName: string) => {
    persist(row.id, { groups: row.groups.filter((g) => g.name !== groupName).map((g) => g.name) });
  };

  if (denied) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Tu cuenta no tiene permiso para gestionar categorías. Pide al administrador del club que te asigne el rol de administrador.
      </Card>
    );
  }

  return (
    <Card className="p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h3 className="font-semibold">Categorías del club</h3>
          <p className="text-xs text-muted-foreground">
            Define los grupos por edad y sus divisiones (A, B, C...)
          </p>
        </div>
        <Button variant="outline" className="gap-2 w-full sm:w-auto" onClick={createCategory}>
          <Plus className="w-4 h-4" /> Añadir categoría
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground py-6 text-center">Cargando categorías...</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">Aún no hay categorías. Crea la primera.</p>
      ) : (
        <div className="space-y-3">
          {rows.map((c) => (
            <div key={c.id} className="p-3 rounded-lg border space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 sm:gap-3 sm:items-end">
                <div>
                  <Label className="text-xs">Nombre</Label>
                  <Input
                    value={c.name}
                    onChange={(e) => setLocal(c.id, { name: e.target.value })}
                    onBlur={() => persist(c.id, { name: c.name })}
                  />
                </div>
                <div>
                  <Label className="text-xs">Rango de edad</Label>
                  <Input
                    value={c.age_range}
                    placeholder="14-15 años"
                    onChange={(e) => setLocal(c.id, { age_range: e.target.value })}
                    onBlur={() => persist(c.id, { age_range: c.age_range })}
                  />
                </div>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="ghost" size="icon"
                      className="text-destructive justify-self-end"
                      aria-label={`Eliminar categoría ${c.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>¿Eliminar la categoría "{c.name}"?</AlertDialogTitle>
                      <AlertDialogDescription asChild>
                        <div className="space-y-2">
                          <p>Es definitivo: se borra con sus grupos y no se puede recuperar.</p>
                          <ul className="list-disc space-y-1 pl-5">
                            <li>Sus deportistas quedan sin categoría ni grupo. Conservan sus pagos, asistencias y evaluaciones.</li>
                            <li>Sus entrenadores dejan de tenerla asignada.</li>
                            <li>Sus eventos y pizarras se conservan sin categoría.</li>
                          </ul>
                        </div>
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        onClick={() => deleteCategory(c)}
                      >
                        Eliminar definitivamente
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>

              <div>
                <Label className="text-xs">Grupos (A, B, C...)</Label>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  {c.groups.map((g) => (
                    <Badge key={g.id} variant="secondary" className="gap-1 pl-2.5 pr-1 py-1">
                      {g.name}
                      <button
                        type="button"
                        onClick={() => removeGroup(c, g.name)}
                        className="ml-0.5 rounded-full hover:bg-muted-foreground/20 p-0.5"
                        aria-label={`Eliminar grupo ${g.name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </Badge>
                  ))}
                  <div className="flex items-center gap-1.5">
                    <Input
                      className="h-7 w-20 text-xs"
                      placeholder="Ej: A"
                      maxLength={10}
                      value={groupDrafts[c.id] || ""}
                      onChange={(e) => setGroupDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addGroup(c); } }}
                    />
                    <Button size="sm" variant="outline" className="h-7 px-2 gap-1" onClick={() => addGroup(c)}>
                      <Plus className="w-3 h-3" /> Grupo
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
