import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { isAxiosError } from "axios";
import { DashboardLayout } from "@/components/DashboardLayout";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  UserCog, Plus, Search, BookOpen, Dumbbell,
  Clock, Users, ChevronRight, Target, Layers,
  GraduationCap, Flame, Shield, UserPlus, Brain, Copy, IdCard
} from "lucide-react";
import api from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import { toast as notify } from "sonner";
import { UserAvatar } from "@/components/UserAvatar";
import { AssignMethodologyStaffDialog } from "@/components/AssignMethodologyStaffDialog";
import { ProfessionalCardViewer } from "@/components/ProfessionalCardViewer";
import { ExerciseDetailDialog } from "@/components/ExerciseDetailDialog";
import { useAuth } from "@/contexts/AuthContext";
import {
  ApiExercise, EXERCISE_CATEGORIES, INTENSITIES, categoryLabel, intensityLabel, intensityColor,
  PSYCHOLOGICAL_CATEGORY, allowedMethodologiesFor, staffRoleForMethodology,
} from "@/lib/exercises";

type StaffRole = "coach" | "psychologist";

// Cuerpo técnico (`/api/v1/coaches/`): entrenadores y psicólogos, cada uno con su `role`.
interface ApiCoach {
  id: string;
  full_name: string;
  email: string;
  photo: string | null;
  /** Solo psicólogos y solo visible para admin: URL de su tarjeta profesional. */
  professional_card?: string | null;
  role: StaffRole;
  categories: string[];
}

const STAFF_ROLE_LABEL: Record<StaffRole, string> = { coach: "Entrenador", psychologist: "Psicólogo" };
const STAFF_ROLE_COLOR: Record<StaffRole, string> = { coach: "hsl(var(--primary))", psychologist: "hsl(var(--kpi-purple))" };

const emptyStaffForm = { first_name: "", last_name: "", email: "", phone_number: "", role: "coach" as StaffRole };

const randomPassword = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);

interface MethodologyCoachInfo {
  id: string;
  full_name: string;
  email: string;
  photo: string | null;
}

// --- Mock Data (metodologías: aún no hay módulo real en el backend; los ejercicios sí se persisten en /api/v1/exercises/) ---

const methodologies = [
  { id: 1, name: "Técnica", phases: 6, category: "tecnica", color: "hsl(var(--primary))", description: "Fundamentos y gesto técnico" },
  { id: 2, name: "Físico", phases: 3, category: "fisico", color: "hsl(var(--kpi-amber))", description: "Fuerza · Velocidad · Resistencia" },
  { id: 3, name: "Psicológico", phases: 3, category: "psicologico", color: "hsl(var(--kpi-green))", description: "Mentalidad, foco y emociones" },
  { id: 4, name: "Competencia (Táctico)", phases: 4, category: "competencia_tactico", color: "hsl(var(--kpi-blue))", description: "Modelo de juego y competencia" },
];

const emptyExerciseForm = (category: string = EXERCISE_CATEGORIES[0].value) => ({
  name: "",
  category,
  intensity: INTENSITIES[0].value,
  duration_minutes: "",
  players: "",
  description: "",
});

const Coaches = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isPsychologist = user?.role === "psychologist";
  // Metodologías visibles para este rol: el psicólogo solo la psicológica,
  // el entrenador las otras tres, el admin todas (misma regla que el backend).
  const allowedMethodologies = useMemo(() => allowedMethodologiesFor(user?.role), [user?.role]);
  const allowedExerciseCategories = EXERCISE_CATEGORIES.filter((c) => allowedMethodologies.includes(c.value));
  // La metodología psicológica tiene una batería fija de 4 pruebas (TEP +
  // habilidades cognitivas): no se crean ejercicios psicológicos (el backend
  // lo rechaza), así que no se ofrece en "Nuevo Ejercicio".
  const creatableExerciseCategories = allowedExerciseCategories.filter((c) => c.value !== PSYCHOLOGICAL_CATEGORY);
  const canCreateExercises = creatableExerciseCategories.length > 0;
  const defaultExerciseCategory = creatableExerciseCategories[0]?.value ?? EXERCISE_CATEGORIES[0].value;
  const [staff, setStaff] = useState<ApiCoach[]>([]);
  const [cardViewerId, setCardViewerId] = useState<string | null>(null);
  const cardViewerOwner = staff.find((s) => s.id === cardViewerId) ?? null;
  const [exercises, setExercises] = useState<ApiExercise[]>([]);
  // Ejercicio abierto en el detalle ("Ver más info").
  const [detailExercise, setDetailExercise] = useState<ApiExercise | null>(null);
  const [search, setSearch] = useState("");
  const [showNewMethodology, setShowNewMethodology] = useState(false);
  const [showNewExercise, setShowNewExercise] = useState(false);
  const [exerciseForm, setExerciseForm] = useState(() => emptyExerciseForm(defaultExerciseCategory));
  const [savingExercise, setSavingExercise] = useState(false);
  const [activeTab, setActiveTab] = useState("methodologies");
  // Entrenadores a cargo de cada metodología, por categoría (`/api/v1/methodology-coaches/`).
  const [methodologyCoaches, setMethodologyCoaches] = useState<Record<string, MethodologyCoachInfo[]>>({});
  const [assignDialogFor, setAssignDialogFor] = useState<string | null>(null);
  const [selectedCoachIds, setSelectedCoachIds] = useState<string[]>([]);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [showNewStaff, setShowNewStaff] = useState(false);
  const [staffForm, setStaffForm] = useState(emptyStaffForm);
  const [savingStaff, setSavingStaff] = useState(false);
  const [staffCredentials, setStaffCredentials] = useState<{ fullName: string; email: string; password: string; role: StaffRole } | null>(null);

  const coaches = staff.filter((s) => s.role === "coach");
  const psychologists = staff.filter((s) => s.role === "psychologist");
  // Candidatos a cargo de la metodología abierta en el diálogo: psicólogos
  // para la psicológica, entrenadores para las otras tres.
  const assignRole: StaffRole = assignDialogFor ? (staffRoleForMethodology(assignDialogFor) as StaffRole) : "coach";
  const assignCandidates = assignRole === "psychologist" ? psychologists : coaches;

  const loadExercises = useCallback(() => {
    return api
      .get<ApiExercise[]>("/exercises/")
      .then(({ data }) => setExercises(data))
      .catch(() => { /* deja la lista vacía si falla */ });
  }, []);

  const loadMethodologyCoaches = useCallback(() => {
    return api
      .get<Record<string, MethodologyCoachInfo[]>>("/methodology-coaches/")
      .then(({ data }) => setMethodologyCoaches(data))
      .catch(() => { /* deja la lista vacía si falla */ });
  }, []);

  const loadStaff = useCallback(() => {
    return api
      .get<ApiCoach[]>("/coaches/")
      .then(({ data }) => setStaff(data))
      .catch(() => { /* deja la lista vacía si falla */ });
  }, []);

  useEffect(() => {
    loadStaff();
    loadExercises();
    loadMethodologyCoaches();
  }, [loadStaff, loadExercises, loadMethodologyCoaches]);

  const createStaff = async () => {
    const { first_name, last_name, email, phone_number, role } = staffForm;
    if (!first_name.trim() || !last_name.trim() || !email.trim() || !phone_number.trim()) {
      toast({ title: "Completa todos los campos", variant: "destructive" });
      return;
    }
    setSavingStaff(true);
    const password = randomPassword();
    try {
      // Mismo flujo que "Configuración > Usuarios": cuenta con contraseña
      // temporal que el usuario debe cambiar en su primer ingreso.
      const { data } = await api.post("/auth/register/", {
        first_name: first_name.trim(),
        last_name: last_name.trim(),
        email: email.trim(),
        phone_number: phone_number.trim(),
        role,
        password,
        password_confirm: password,
      });
      await loadStaff();
      setShowNewStaff(false);
      setStaffForm(emptyStaffForm);
      setStaffCredentials({ fullName: data.full_name || `${first_name} ${last_name}`.trim(), email: data.email, password, role });
      toast({ title: `${STAFF_ROLE_LABEL[role]} creado correctamente.` });
    } catch (error) {
      const detail = isAxiosError(error)
        ? Object.values(error.response?.data?.error?.details ?? {})[0]?.[0]
        : null;
      toast({ title: typeof detail === "string" ? detail : "No se pudo crear la cuenta", variant: "destructive" });
    } finally {
      setSavingStaff(false);
    }
  };

  const copyStaffCredentials = async () => {
    if (!staffCredentials) return;
    const text = `Bienvenido a Soccer Future.\n\nCorreo: ${staffCredentials.email}\nContraseña temporal: ${staffCredentials.password}\n\nInicia sesión y cambia tu contraseña cuando ingreses por primera vez.`;
    await navigator.clipboard.writeText(text);
    toast({ title: "Credenciales copiadas." });
  };

  const openAssignDialog = (category: string) => {
    setAssignDialogFor(category);
    setSelectedCoachIds((methodologyCoaches[category] ?? []).map((c) => c.id));
  };

  const toggleSelectedCoach = (coachId: string) => {
    setSelectedCoachIds((prev) =>
      prev.includes(coachId) ? prev.filter((id) => id !== coachId) : [...prev, coachId]
    );
  };

  const saveMethodologyCoaches = async () => {
    if (!assignDialogFor) return;
    setSavingAssignment(true);
    try {
      const { data } = await api.put<{ methodology: string; coaches: MethodologyCoachInfo[] }>(
        `/methodology-coaches/${assignDialogFor}/`,
        // Solo personal elegible: descarta asignaciones antiguas de otro rol
        // (el backend responde 400 si se envían).
        { coach_ids: selectedCoachIds.filter((id) => assignCandidates.some((c) => c.id === id)) }
      );
      setMethodologyCoaches((prev) => ({ ...prev, [data.methodology]: data.coaches }));
      setAssignDialogFor(null);
      notify.success("Asignación actualizada");
    } catch {
      toast({ title: "No se pudo guardar la asignación", variant: "destructive" });
    } finally {
      setSavingAssignment(false);
    }
  };

  const createExercise = async () => {
    if (!exerciseForm.name.trim() || !exerciseForm.players.trim() || !exerciseForm.duration_minutes) {
      toast({ title: "Completa nombre, duración y jugadores", variant: "destructive" });
      return;
    }
    setSavingExercise(true);
    try {
      await api.post("/exercises/", {
        name: exerciseForm.name.trim(),
        category: exerciseForm.category,
        intensity: exerciseForm.intensity,
        duration_minutes: Number(exerciseForm.duration_minutes),
        players: exerciseForm.players.trim(),
        description: exerciseForm.description.trim(),
      });
      await loadExercises();
      setShowNewExercise(false);
      setExerciseForm(emptyExerciseForm(defaultExerciseCategory));
      toast({ title: "Ejercicio creado" });
    } catch (error) {
      const detail = isAxiosError(error)
        ? Object.values(error.response?.data?.error?.details ?? {})[0]?.[0]
        : null;
      toast({ title: typeof detail === "string" ? detail : "No se pudo crear el ejercicio", variant: "destructive" });
    } finally {
      setSavingExercise(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px]">
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-display font-bold text-foreground">Entrenadores</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {isPsychologist ? "Metodología psicológica y sus pruebas" : "Cuerpo técnico, metodologías y ejercicios"}
            </p>
          </div>
          {isAdmin && (
            <Button size="sm" className="gap-1.5 text-xs w-full sm:w-auto" onClick={() => setShowNewStaff(true)}>
              <UserPlus className="w-3.5 h-3.5" />Nuevo entrenador / psicólogo
            </Button>
          )}
        </motion.div>

        {/* Staff cards: entrenadores y psicólogos en secciones separadas */}
        {([
          { role: "coach" as StaffRole, title: "Entrenadores", icon: UserCog, items: coaches, empty: "No hay entrenadores registrados todavía." },
          { role: "psychologist" as StaffRole, title: "Psicólogos", icon: Brain, items: psychologists, empty: "No hay psicólogos registrados todavía." },
        ]).map((section, sectionIndex) => (
          <motion.section
            key={section.role}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.05 + sectionIndex * 0.05 }}
            className="mb-6"
            aria-label={section.title}
          >
            <div className="flex items-center gap-2 mb-3">
              <section.icon className="w-4 h-4" style={{ color: STAFF_ROLE_COLOR[section.role] }} />
              <h2 className="text-sm font-semibold text-foreground">{section.title}</h2>
              <span className="text-xs text-muted-foreground">{section.items.length}</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {section.items.length === 0 ? (
                <p className="text-sm text-muted-foreground md:col-span-3">{section.empty}</p>
              ) : (
                section.items.map((c) => (
                  <div key={c.id} className="glass-card p-5 flex items-start gap-4">
                    <UserAvatar
                      photoUrl={c.photo}
                      name={c.full_name}
                      className="w-11 h-11 rounded-full text-sm text-primary-foreground"
                      style={{ background: STAFF_ROLE_COLOR[c.role] }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <p className="font-semibold text-sm text-foreground truncate">{c.full_name}</p>
                        <span
                          className="text-[10px] font-medium px-1.5 py-0.5 rounded-full flex-shrink-0"
                          style={{ color: STAFF_ROLE_COLOR[c.role], background: `color-mix(in srgb, ${STAFF_ROLE_COLOR[c.role]} 15%, transparent)` }}
                        >
                          {STAFF_ROLE_LABEL[c.role]}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{c.email}</p>
                      {c.role === "coach" && (
                        <div className="flex gap-1.5 mt-2 flex-wrap">
                          {c.categories.length > 0 ? (
                            c.categories.map((cat) => (
                              <Badge key={cat} variant="secondary" className="text-[10px]">{cat}</Badge>
                            ))
                          ) : (
                            <span className="text-[11px] text-muted-foreground">Sin categoría/grupo a cargo aún</span>
                          )}
                        </div>
                      )}
                      {isAdmin && c.role === "psychologist" && c.professional_card && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 -ml-2 mt-1 gap-1.5 text-xs text-primary"
                          onClick={() => setCardViewerId(c.id)}
                        >
                          <IdCard className="w-3.5 h-3.5" /> Ver tarjeta profesional
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.section>
        ))}

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <TabsList className="bg-muted/60">
              <TabsTrigger value="methodologies" className="text-xs gap-1.5"><BookOpen className="w-3.5 h-3.5" />Metodologías</TabsTrigger>
              <TabsTrigger value="exercises" className="text-xs gap-1.5"><Dumbbell className="w-3.5 h-3.5" />Ejercicios</TabsTrigger>
            </TabsList>
            <div className="flex gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar..." className="pl-9 pr-3 py-2 rounded-lg border border-border bg-card text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 w-48" />
              </div>
            </div>
          </div>

          {/* Methodologies */}
          <TabsContent value="methodologies">
            <div className="flex justify-end mb-4">
              <Button size="sm" className="gap-1.5 text-xs" onClick={() => setShowNewMethodology(true)}>
                <Plus className="w-3.5 h-3.5" />Nueva Metodología
              </Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {methodologies
                .filter((m) => allowedMethodologies.includes(m.category))
                .filter((m) => m.name.toLowerCase().includes(search.toLowerCase()))
                .map((m, i) => {
                const assigned = methodologyCoaches[m.category] ?? [];
                return (
                  <motion.div key={m.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
                    onClick={() => navigate(`/coaches/methodologies/${m.category}`)}
                    className="glass-card p-5 h-full flex flex-col hover:shadow-md transition-shadow cursor-pointer group">
                    <div className="flex items-start justify-between mb-3">
                      <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: `color-mix(in srgb, ${m.color} 12%, transparent)` }}>
                        <Target className="w-4 h-4" style={{ color: m.color }} />
                      </div>
                      <Badge variant="secondary" className="text-[10px]">{categoryLabel(m.category)}</Badge>
                    </div>
                    <h3 className="font-semibold text-sm text-foreground mb-1 group-hover:text-primary transition-colors">{m.name}</h3>
                    <p className="text-xs text-muted-foreground mb-3">{m.description}</p>
                    <div className="flex gap-4 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1"><Layers className="w-3 h-3" />{m.phases} fases</span>
                      <span className="flex items-center gap-1"><Dumbbell className="w-3 h-3" />{exercises.filter((e) => e.category === m.category).length}{" "}{m.category === PSYCHOLOGICAL_CATEGORY ? "pruebas" : "ejercicios"}</span>
                    </div>
                    <div className="mt-auto pt-3">
                      <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          {assigned.length === 0 ? (
                            <span className="text-[11px] text-muted-foreground">
                              {staffRoleForMethodology(m.category) === "psychologist" ? "Sin psicólogo asignado" : "Sin entrenador asignado"}
                            </span>
                          ) : (
                            assigned.map((c) => (
                              <span key={c.id} className="flex items-center gap-1 text-[11px] text-foreground" title={c.full_name}>
                                <UserAvatar
                                  photoUrl={c.photo}
                                  name={c.full_name}
                                  className="w-5 h-5 rounded-full text-[9px] font-bold text-primary-foreground"
                                  style={{ background: "hsl(var(--primary))" }}
                                />
                                {c.full_name.split(" ")[0]}
                              </span>
                            ))
                          )}
                        </div>
                        {isAdmin && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px] gap-1 flex-shrink-0"
                            onClick={(e) => { e.stopPropagation(); openAssignDialog(m.category); }}
                          >
                            <UserCog className="w-3 h-3" />Asignar
                          </Button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </TabsContent>

          {/* Exercises */}
          <TabsContent value="exercises">
            {canCreateExercises && (
              <div className="flex justify-end mb-4">
                <Button size="sm" className="gap-1.5 text-xs" onClick={() => setShowNewExercise(true)}>
                  <Plus className="w-3.5 h-3.5" />Nuevo Ejercicio
                </Button>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {exercises.length === 0 && (
                <p className="text-sm text-muted-foreground md:col-span-4">Todavía no hay ejercicios registrados.</p>
              )}
              {exercises
                .filter((e) => allowedMethodologies.includes(e.category))
                .filter((e) => e.name.toLowerCase().includes(search.toLowerCase()))
                .map((e, i) => (
                <motion.div key={e.id} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.03 }}
                  role="button"
                  tabIndex={0}
                  aria-label={`Ver más info de ${e.name}`}
                  onClick={() => setDetailExercise(e)}
                  onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setDetailExercise(e); } }}
                  className="glass-card p-4 h-full flex flex-col hover:shadow-md transition-shadow cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <div className="flex items-center justify-between mb-2">
                    <Badge variant="secondary" className="text-[10px]">{categoryLabel(e.category)}</Badge>
                    <span className={`text-[10px] font-semibold ${intensityColor(e.intensity)}`}>{intensityLabel(e.intensity)}</span>
                  </div>
                  <h4 className="font-semibold text-sm text-foreground mb-1 group-hover:text-primary transition-colors">{e.name}</h4>
                  <p className="text-[11px] text-muted-foreground mb-3 line-clamp-2">{e.description}</p>
                  <div className="flex gap-3 text-[10px] text-muted-foreground">
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{e.duration_minutes} min</span>
                    <span className="flex items-center gap-1"><Users className="w-3 h-3" />{e.players}</span>
                  </div>
                  <span className="mt-auto pt-3 flex items-center gap-0.5 text-[11px] font-medium text-primary">
                    Ver más info<ChevronRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </motion.div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* New Methodology Dialog */}
      <Dialog open={showNewMethodology} onOpenChange={setShowNewMethodology}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><BookOpen className="w-5 h-5 text-primary" />Nueva Metodología</DialogTitle>
            <DialogDescription>Define la estructura de tu plan de entrenamiento</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div><label className="text-xs font-medium text-foreground mb-1 block">Nombre</label><Input placeholder="Ej: Periodización Táctica Avanzada" /></div>
            <div><label className="text-xs font-medium text-foreground mb-1 block">Categoría</label>
              <select className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground">
                {allowedExerciseCategories.map((c) => <option key={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div><label className="text-xs font-medium text-foreground mb-1 block">Descripción</label><Textarea placeholder="Objetivos y enfoque de la metodología..." rows={3} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium text-foreground mb-1 block">Fases</label><Input type="number" placeholder="4" /></div>
              <div><label className="text-xs font-medium text-foreground mb-1 block">Ejercicios estimados</label><Input type="number" placeholder="24" /></div>
            </div>
            <Button className="w-full gap-2" onClick={() => setShowNewMethodology(false)}><Plus className="w-4 h-4" />Crear Metodología</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* New Exercise Dialog */}
      <Dialog open={showNewExercise} onOpenChange={(open) => { setShowNewExercise(open); if (!open) setExerciseForm(emptyExerciseForm(defaultExerciseCategory)); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Dumbbell className="w-5 h-5 text-primary" />Nuevo Ejercicio</DialogTitle>
            <DialogDescription>Añade un ejercicio a tu biblioteca</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div>
              <label className="text-xs font-medium text-foreground mb-1 block">Nombre</label>
              <Input
                placeholder="Ej: Rondo 5v3 con transición"
                value={exerciseForm.name}
                onChange={(e) => setExerciseForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-foreground mb-1 block">Categoría</label>
                <select
                  className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
                  value={exerciseForm.category}
                  onChange={(e) => setExerciseForm((f) => ({ ...f, category: e.target.value }))}
                >
                  {creatableExerciseCategories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-foreground mb-1 block">Intensidad</label>
                <select
                  className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
                  value={exerciseForm.intensity}
                  onChange={(e) => setExerciseForm((f) => ({ ...f, intensity: e.target.value }))}
                >
                  {INTENSITIES.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-foreground mb-1 block">Duración (min)</label>
                <Input
                  type="number"
                  placeholder="15"
                  value={exerciseForm.duration_minutes}
                  onChange={(e) => setExerciseForm((f) => ({ ...f, duration_minutes: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground mb-1 block">Jugadores</label>
                <Input
                  placeholder="6-8"
                  value={exerciseForm.players}
                  onChange={(e) => setExerciseForm((f) => ({ ...f, players: e.target.value }))}
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-foreground mb-1 block">Descripción</label>
              <Textarea
                placeholder="Describe el ejercicio..."
                rows={3}
                value={exerciseForm.description}
                onChange={(e) => setExerciseForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            <Button className="w-full gap-2" disabled={savingExercise} onClick={createExercise}>
              <Plus className="w-4 h-4" />{savingExercise ? "Creando..." : "Crear Ejercicio"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Assign Coaches to Methodology Dialog (solo admin) */}
      <AssignMethodologyStaffDialog
        open={assignDialogFor !== null}
        onOpenChange={(open) => { if (!open) setAssignDialogFor(null); }}
        methodologyName={methodologies.find((m) => m.category === assignDialogFor)?.name ?? ""}
        role={assignRole}
        candidates={assignCandidates}
        selectedIds={selectedCoachIds}
        onToggle={toggleSelectedCoach}
        onSave={saveMethodologyCoaches}
        saving={savingAssignment}
      />
      {/* New Coach / Psychologist Dialog (solo admin) */}
      <Dialog open={showNewStaff} onOpenChange={(open) => { setShowNewStaff(open); if (!open) setStaffForm(emptyStaffForm); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><UserPlus className="w-5 h-5 text-primary" />Nuevo integrante del cuerpo técnico</DialogTitle>
            <DialogDescription>Crea la cuenta con una contraseña temporal que podrás compartir.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div>
              <label className="text-xs font-medium text-foreground mb-1 block">Perfil</label>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Perfil">
                {(["coach", "psychologist"] as StaffRole[]).map((role) => {
                  const active = staffForm.role === role;
                  const Icon = role === "coach" ? UserCog : Brain;
                  return (
                    <button
                      key={role}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setStaffForm((f) => ({ ...f, role }))}
                      className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                        active ? "border-primary/50 bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:bg-accent/10"
                      }`}
                    >
                      <Icon className="w-4 h-4" style={{ color: STAFF_ROLE_COLOR[role] }} />{STAFF_ROLE_LABEL[role]}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground mt-1.5">
                {staffForm.role === "psychologist"
                  ? "Solo verá la metodología y las pruebas psicológicas."
                  : "Verá las metodologías técnica, física y competencia (no la psicológica)."}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-foreground mb-1 block">Nombre</label>
                <Input value={staffForm.first_name} onChange={(e) => setStaffForm((f) => ({ ...f, first_name: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground mb-1 block">Apellido</label>
                <Input value={staffForm.last_name} onChange={(e) => setStaffForm((f) => ({ ...f, last_name: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-foreground mb-1 block">Correo</label>
              <Input type="email" value={staffForm.email} onChange={(e) => setStaffForm((f) => ({ ...f, email: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-medium text-foreground mb-1 block">Teléfono</label>
              <Input value={staffForm.phone_number} onChange={(e) => setStaffForm((f) => ({ ...f, phone_number: e.target.value }))} />
            </div>
            <Button className="w-full gap-2" disabled={savingStaff} onClick={createStaff}>
              <Plus className="w-4 h-4" />{savingStaff ? "Creando..." : `Crear ${STAFF_ROLE_LABEL[staffForm.role].toLowerCase()}`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Credenciales temporales del integrante recién creado */}
      <Dialog open={!!staffCredentials} onOpenChange={(open) => { if (!open) setStaffCredentials(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{staffCredentials ? `${STAFF_ROLE_LABEL[staffCredentials.role]} creado correctamente` : ""}</DialogTitle>
            <DialogDescription>Comparte estas credenciales para que pueda iniciar sesión. Deberá cambiar la contraseña al ingresar.</DialogDescription>
          </DialogHeader>
          {staffCredentials && (
            <div className="space-y-4 pt-1">
              <div>
                <p className="text-xs text-muted-foreground">Nombre</p>
                <p className="text-sm font-medium">{staffCredentials.fullName}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Correo electrónico</p>
                <p className="text-sm font-medium">{staffCredentials.email}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Contraseña temporal</p>
                <Input readOnly value={staffCredentials.password} onFocus={(e) => e.target.select()} />
              </div>
              <Button className="w-full gap-2" onClick={copyStaffCredentials}>
                <Copy className="w-4 h-4" /> Copiar credenciales
              </Button>
              <Button variant="ghost" className="w-full" onClick={() => setStaffCredentials(null)}>
                Cerrar
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ExerciseDetailDialog
        exercise={detailExercise}
        onOpenChange={(open) => { if (!open) setDetailExercise(null); }}
        onGoToMethodology={(category) => { setDetailExercise(null); navigate(`/coaches/methodologies/${category}`); }}
      />

      <ProfessionalCardViewer
        open={cardViewerOwner !== null}
        onOpenChange={(open) => { if (!open) setCardViewerId(null); }}
        url={cardViewerOwner?.professional_card ?? null}
        ownerName={cardViewerOwner?.full_name}
        onRefresh={loadStaff}
      />
    </DashboardLayout>
  );
};

export default Coaches;
