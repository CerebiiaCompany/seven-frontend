import { useCallback, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { Copy, Loader2, Plus, Tags, Trash2, Users, UserX } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { UserAvatar } from "@/components/UserAvatar";

// Color por rol (mismos tokens `--kpi-*` que usan los KPIs del dashboard),
// para poder identificar el rol de un vistazo en los chips y las filas.
const ROLE_COLOR_VAR: Record<string, string> = {
  admin: "--kpi-red",
  aux_admin: "--kpi-amber",
  coach: "--kpi-blue",
  psychologist: "--kpi-purple",
};
const roleColorVar = (role: string) => ROLE_COLOR_VAR[role] ?? "--primary";

interface AdminUser {
  id: string;
  full_name: string;
  email: string;
  role: string;
  role_display: string;
  is_active: boolean;
  initial: string;
  photo: string | null;
}

interface RoleOption {
  value: string;
  label: string;
}

interface NewUserCredentials {
  fullName: string;
  email: string;
  password: string;
}

interface CategoryGroupOption {
  id: string;
  name: string;
}

interface CategoryOption {
  id: string;
  name: string;
  groups: CategoryGroupOption[];
}

interface CoachAssignment {
  category_id: string;
  category_name: string;
  group_id: string | null;
  group_name: string | null;
  label: string;
}

// Clave de selección en el diálogo de asignación: "categoryId" (toda la
// categoría, sin grupo) o "categoryId:groupId" (un grupo puntual).
const assignmentKey = (categoryId: string, groupId?: string | null) =>
  groupId ? `${categoryId}:${groupId}` : categoryId;

const emptyInvite = { first_name: "", last_name: "", email: "", phone_number: "", role: "" };

// El registro público (`/auth/register/`) exige datos de deportista + acudiente
// cuando role === "player" — esta pantalla invita al resto de roles
// (entrenador, psicólogo, admin, aux. admin), no deportistas (esos se registran desde
// el flujo público con esos datos).
const INVITABLE_ROLES = new Set(["coach", "psychologist", "admin", "aux_admin"]);

// Los jugadores se gestionan en Deportistas, no aquí.
const isStaffRole = (role: string) => role !== "player";

const randomPassword = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);

/**
 * Usuarios y roles del sistema, persistidos en el backend (`/api/v1/users/`).
 * El rol es el mismo `User.Role` que usa el login/permisos — no se inventa
 * ninguno nuevo aquí.
 */
export function UsersPanel() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [roleFilter, setRoleFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState(emptyInvite);
  const [inviting, setInviting] = useState(false);
  const [credentials, setCredentials] = useState<NewUserCredentials | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [assignTarget, setAssignTarget] = useState<AdminUser | null>(null);
  const [assignSelected, setAssignSelected] = useState<Set<string>>(new Set());
  const [assignLoading, setAssignLoading] = useState(false);
  const [assignSaving, setAssignSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, rolesRes] = await Promise.all([
        api.get<AdminUser[]>("/users/"),
        api.get<RoleOption[]>("/users/roles/"),
      ]);
      setDenied(false);
      setUsers(usersRes.data.filter((u) => isStaffRole(u.role)));
      setRoles(rolesRes.data.filter((r) => isStaffRole(r.value)));
      try {
        const { data } = await api.get<CategoryOption[]>("/categories/");
        setCategories(data);
      } catch {
        /* si no puede cargar categorías, el botón de asignar simplemente no tendrá opciones */
      }
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 403) {
        setDenied(true);
      } else {
        toast({ title: "No se pudieron cargar los usuarios", variant: "destructive" });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const changeRole = async (user: AdminUser, role: string) => {
    const previous = user.role;
    setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, role } : u)));
    try {
      const { data } = await api.patch<AdminUser>(`/users/${user.id}/role/`, { role });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? data : u)));
      toast({ title: "Rol actualizado", description: `${user.full_name} ahora es ${data.role_display}.` });
    } catch (error) {
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, role: previous } : u)));
      toast({ title: "No se pudo actualizar el rol", description: apiErrorMessage(error, "Inténtalo de nuevo."), variant: "destructive" });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/users/${deleteTarget.id}/`);
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      toast({ title: "Usuario eliminado", description: `${deleteTarget.full_name} y toda su información fueron eliminados permanentemente.` });
      setDeleteTarget(null);
    } catch (error) {
      const detail = isAxiosError(error)
        ? (error.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : null;
      toast({ title: detail || "No se pudo eliminar el usuario", variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  const invite = async () => {
    const { first_name, last_name, email, phone_number, role } = inviteForm;
    if (!first_name.trim() || !last_name.trim() || !email.trim() || !phone_number.trim() || !role) {
      toast({ title: "Completa todos los campos", variant: "destructive" });
      return;
    }
    setInviting(true);
    const password = randomPassword();
    try {
      const { data } = await api.post("/auth/register/", {
        first_name: first_name.trim(),
        last_name: last_name.trim(),
        email: email.trim(),
        phone_number: phone_number.trim(),
        role,
        password,
        password_confirm: password,
      });
      setUsers((prev) => [
        {
          id: data.id,
          full_name: data.full_name,
          email: data.email,
          role: data.role,
          role_display: roles.find((r) => r.value === data.role)?.label ?? data.role,
          is_active: true,
          initial: (data.full_name?.[0] || data.email[0]).toUpperCase(),
          photo: null,
        },
        ...prev,
      ]);
      toast({ title: "Usuario creado correctamente." });
      setInviteOpen(false);
      setInviteForm(emptyInvite);
      setCredentials({ fullName: data.full_name || `${first_name} ${last_name}`.trim(), email: data.email, password });
    } catch (error) {
      const detail = isAxiosError(error)
        ? Object.values(error.response?.data?.error?.details ?? {})[0]?.[0]
        : null;
      toast({ title: typeof detail === "string" ? detail : "No se pudo invitar al usuario", variant: "destructive" });
    } finally {
      setInviting(false);
    }
  };

  const copyCredentials = async () => {
    if (!credentials) return;
    const text = `Bienvenido a Soccer Future Data.\n\nCorreo: ${credentials.email}\nContraseña temporal: ${credentials.password}\n\nInicia sesión y cambia tu contraseña cuando ingreses por primera vez.`;
    await navigator.clipboard.writeText(text);
    toast({ title: "Credenciales copiadas." });
  };

  const copyPasswordOnly = async () => {
    if (!credentials) return;
    await navigator.clipboard.writeText(credentials.password);
    toast({ title: "Contraseña copiada." });
  };

  const openAssign = async (user: AdminUser) => {
    setAssignTarget(user);
    setAssignSelected(new Set());
    setAssignLoading(true);
    try {
      const { data } = await api.get<CoachAssignment[]>(`/users/${user.id}/categories/`);
      const next = new Set<string>();
      for (const a of data) {
        if (a.group_id) {
          next.add(assignmentKey(a.category_id, a.group_id));
          continue;
        }
        // Asignación a "toda la categoría": si tiene grupos, se refleja
        // marcando cada uno (el checkbox de categoría es un agregado de sus grupos).
        const cat = categories.find((c) => c.id === a.category_id);
        if (cat && cat.groups.length > 0) {
          cat.groups.forEach((g) => next.add(assignmentKey(a.category_id, g.id)));
        } else {
          next.add(assignmentKey(a.category_id));
        }
      }
      setAssignSelected(next);
    } catch (error) {
      toast({ title: "No se pudieron cargar las categorías del entrenador", variant: "destructive" });
    } finally {
      setAssignLoading(false);
    }
  };

  // El checkbox de una categoría con grupos es solo un agregado: refleja si
  // todos sus grupos están marcados, nunca se guarda como selección propia.
  const isCategoryChecked = (cat: CategoryOption) =>
    cat.groups.length > 0
      ? cat.groups.every((g) => assignSelected.has(assignmentKey(cat.id, g.id)))
      : assignSelected.has(assignmentKey(cat.id));

  const toggleCategory = (cat: CategoryOption) => {
    setAssignSelected((prev) => {
      const next = new Set(prev);
      if (cat.groups.length === 0) {
        const key = assignmentKey(cat.id);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      }
      const allSelected = cat.groups.every((g) => next.has(assignmentKey(cat.id, g.id)));
      cat.groups.forEach((g) => {
        const key = assignmentKey(cat.id, g.id);
        if (allSelected) next.delete(key);
        else next.add(key);
      });
      return next;
    });
  };

  const toggleGroup = (cat: CategoryOption, group: CategoryGroupOption) => {
    setAssignSelected((prev) => {
      const next = new Set(prev);
      const key = assignmentKey(cat.id, group.id);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      // nunca coexiste una entrada de "toda la categoría" con selección por grupo
      next.delete(assignmentKey(cat.id));
      return next;
    });
  };

  const saveAssignments = async () => {
    if (!assignTarget) return;
    const items = Array.from(assignSelected).map((key) => {
      const [categoryId, groupId] = key.split(":");
      return groupId ? { category_id: categoryId, group_id: groupId } : { category_id: categoryId };
    });
    setAssignSaving(true);
    try {
      await api.put(`/users/${assignTarget.id}/categories/`, { items });
      toast({ title: "Categorías asignadas correctamente." });
      setAssignTarget(null);
    } catch (error) {
      toast({ title: "No se pudieron guardar las categorías", variant: "destructive" });
    } finally {
      setAssignSaving(false);
    }
  };

  const filteredUsers = roleFilter === "all" ? users : users.filter((u) => u.role === roleFilter);
  const roleCounts = roles.reduce<Record<string, number>>((acc, r) => {
    acc[r.value] = users.filter((u) => u.role === r.value).length;
    return acc;
  }, {});

  if (denied) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Tu cuenta no tiene permiso para administrar usuarios. Pide al administrador del club que te asigne el rol de administrador.
      </Card>
    );
  }

  return (
    <Card className="p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" />
            <h3 className="font-semibold">Usuarios y roles</h3>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">Quién puede acceder al panel y con qué permisos</p>
        </div>
        <Dialog open={inviteOpen} onOpenChange={(o) => { setInviteOpen(o); if (!o) setInviteForm(emptyInvite); }}>
          <Button variant="outline" className="gap-2 w-full sm:w-auto" onClick={() => setInviteOpen(true)}>
            <Plus className="w-4 h-4" /> Invitar usuario
          </Button>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Invitar usuario</DialogTitle>
              <DialogDescription>Crea la cuenta con una contraseña temporal que podrás compartir.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Nombre</Label>
                  <Input value={inviteForm.first_name} onChange={(e) => setInviteForm((f) => ({ ...f, first_name: e.target.value }))} />
                </div>
                <div>
                  <Label>Apellido</Label>
                  <Input value={inviteForm.last_name} onChange={(e) => setInviteForm((f) => ({ ...f, last_name: e.target.value }))} />
                </div>
              </div>
              <div>
                <Label>Correo</Label>
                <Input type="email" value={inviteForm.email} onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))} />
              </div>
              <div>
                <Label>Teléfono</Label>
                <Input value={inviteForm.phone_number} onChange={(e) => setInviteForm((f) => ({ ...f, phone_number: e.target.value }))} />
              </div>
              <div>
                <Label>Rol inicial</Label>
                <Select value={inviteForm.role} onValueChange={(v) => setInviteForm((f) => ({ ...f, role: v }))}>
                  <SelectTrigger><SelectValue placeholder="Selecciona un rol" /></SelectTrigger>
                  <SelectContent>
                    {roles.filter((r) => INVITABLE_ROLES.has(r.value)).map((r) => (
                      <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button className="w-full" onClick={invite} disabled={inviting}>
                {inviting ? "Invitando..." : "Invitar"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Dialog open={!!credentials} onOpenChange={(o) => { if (!o) setCredentials(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Usuario creado correctamente</DialogTitle>
            <DialogDescription>Comparte estas credenciales con el usuario para que pueda iniciar sesión.</DialogDescription>
          </DialogHeader>
          {credentials && (
            <div className="space-y-4 pt-1">
              <div>
                <Label>Nombre</Label>
                <p className="text-sm font-medium">{credentials.fullName}</p>
              </div>
              <div>
                <Label>Correo electrónico</Label>
                <p className="text-sm font-medium">{credentials.email}</p>
              </div>
              <div>
                <Label>Contraseña temporal</Label>
                <Input readOnly value={credentials.password} onFocus={(e) => e.target.select()} />
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button className="flex-1 gap-2" onClick={copyCredentials}>
                  <Copy className="w-4 h-4" /> Copiar credenciales
                </Button>
                <Button variant="outline" className="flex-1" onClick={copyPasswordOnly}>
                  Copiar solo contraseña
                </Button>
              </div>
              <Button variant="ghost" className="w-full" onClick={() => setCredentials(null)}>
                Cerrar
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {!loading && users.length > 0 && (
        <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1 themed-scroll">
          <button
            type="button"
            onClick={() => setRoleFilter("all")}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors flex-shrink-0",
              roleFilter === "all"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-transparent text-muted-foreground border-border hover:bg-muted",
            )}
          >
            Todos <span className="opacity-70">{users.length}</span>
          </button>
          {roles.map((r) => {
            const colorVar = roleColorVar(r.value);
            const active = roleFilter === r.value;
            return (
              <button
                key={r.value}
                type="button"
                onClick={() => setRoleFilter(r.value)}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors flex-shrink-0",
                  active ? "border-transparent" : "bg-transparent border-border text-muted-foreground hover:bg-muted",
                )}
                style={active ? { background: `hsl(var(${colorVar}) / 0.15)`, color: `hsl(var(${colorVar}))` } : undefined}
              >
                <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: `hsl(var(${colorVar}))` }} />
                {r.label} <span className="opacity-70">{roleCounts[r.value] ?? 0}</span>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground py-6 text-center">Cargando usuarios...</p>
      ) : users.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <div className="w-11 h-11 rounded-full bg-muted flex items-center justify-center">
            <Users className="w-5 h-5 text-muted-foreground" />
          </div>
          <p className="text-sm text-muted-foreground">Todavía no hay usuarios registrados.</p>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <div className="w-11 h-11 rounded-full bg-muted flex items-center justify-center">
            <UserX className="w-5 h-5 text-muted-foreground" />
          </div>
          <p className="text-sm text-muted-foreground">No hay usuarios con ese rol.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredUsers.map((u) => {
            const colorVar = roleColorVar(u.role);
            return (
              <div
                key={u.id}
                className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl border transition-all hover:shadow-sm hover:border-primary/30"
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <UserAvatar
                    photoUrl={u.photo}
                    name={u.full_name || u.email}
                    className="w-9 h-9 rounded-full text-sm"
                    style={{ background: `hsl(var(${colorVar}) / 0.15)`, color: `hsl(var(${colorVar}))` }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium truncate">{u.full_name || "Sin nombre"}</p>
                      {!u.is_active && <Badge variant="outline" className="text-[10px]">Inactivo</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: `hsl(var(${colorVar}))` }} />
                  <Select value={u.role} onValueChange={(v) => changeRole(u, v)}>
                    <SelectTrigger className="w-full sm:w-[170px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {roles.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {u.role === "coach" && (
                    <Button variant="outline" size="sm" className="gap-1.5 flex-shrink-0" onClick={() => openAssign(u)}>
                      <Tags className="w-3.5 h-3.5" /> Asignar categorías
                    </Button>
                  )}
                  {u.id !== currentUser?.id && (
                    <Button variant="ghost" size="icon" className="text-destructive" onClick={() => setDeleteTarget(u)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted-foreground mt-4">
        <Badge variant="outline" className="mr-2">Nota</Badge>
        Eliminar un usuario es permanente y no se puede deshacer.
      </p>

      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && !deleting && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Eliminar a {deleteTarget?.full_name || "este usuario"}?</DialogTitle>
            <DialogDescription>
              Esta acción no se puede revertir y se perderá toda la información de este usuario.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-2 gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" className="gap-2" onClick={confirmDelete} disabled={deleting}>
              {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
              {deleting ? "Eliminando..." : "Eliminar definitivamente"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!assignTarget} onOpenChange={(o) => !o && !assignSaving && setAssignTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Asignar categorías a {assignTarget?.full_name || "el entrenador"}</DialogTitle>
            <DialogDescription>
              Marca las categorías o grupos a cargo de este entrenador. Una misma categoría o grupo puede tener
              varios entrenadores asignados a la vez.
            </DialogDescription>
          </DialogHeader>
          {assignLoading ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Cargando categorías...</p>
          ) : categories.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              Todavía no hay categorías creadas. Créalas en "Equipos y categorías" primero.
            </p>
          ) : (
            <div className="space-y-4 pt-1 max-h-[50vh] overflow-y-auto themed-scroll pr-1">
              {categories.map((cat) => (
                <div key={cat.id} className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <Checkbox checked={isCategoryChecked(cat)} onCheckedChange={() => toggleCategory(cat)} />
                    {cat.name}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      {cat.groups.length > 0 ? "(todos los grupos)" : "(toda la categoría)"}
                    </span>
                  </label>
                  {cat.groups.length > 0 && (
                    <div className="pl-6 space-y-1.5">
                      {cat.groups.map((g) => (
                        <label key={g.id} className="flex items-center gap-2 text-sm cursor-pointer">
                          <Checkbox
                            checked={assignSelected.has(assignmentKey(cat.id, g.id))}
                            onCheckedChange={() => toggleGroup(cat, g)}
                          />
                          Grupo {g.name}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <DialogFooter className="pt-2 gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => setAssignTarget(null)} disabled={assignSaving}>
              Cancelar
            </Button>
            <Button type="button" className="gap-2" onClick={saveAssignments} disabled={assignSaving || assignLoading}>
              {assignSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              {assignSaving ? "Guardando..." : "Guardar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
