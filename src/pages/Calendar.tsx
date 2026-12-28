import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { isAxiosError } from "axios";
import {
  addMonths, format, getDate, getDay, getDaysInMonth, isSameDay, isSameMonth, parseISO, startOfMonth,
} from "date-fns";
import { es } from "date-fns/locale";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ChevronLeft, ChevronRight, Plus, MapPin, Clock, Users,
  Trophy, Dumbbell, ClipboardCheck, Pencil, Trash2, CalendarDays, Cake, UserCheck, Loader2,
} from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { MatchCallUpPicker, type CallUpPlayer } from "@/components/MatchCallUpPicker";

interface EventItem {
  id: string;
  day: number;
  type: string;
  title: string;
  time: string;
  /** Fecha corta con mes propio del evento ("Dic 4"); no depende del mes visible. */
  dateLabel: string;
  /** Instante del evento (ms) para filtrar y ordenar "Próximos". */
  timestamp: number;
  location: string;
  coach: string;
  category?: string;
  group?: string;
  notes?: string;
  /** Partido sin convocatoria todavía. */
  callUpPending: boolean;
  /** Permisos que calcula el backend; sin el dato se ofrecen y decide el servidor. */
  canDelete: boolean;
  canTakeAttendance: boolean;
}

interface CallUpDetail {
  /** `false` para un entrenador que no tiene la categoría/grupo a cargo. */
  can_edit?: boolean;
  has_call_up: boolean;
  selected_count: number;
  players: CallUpPlayer[];
}

const apiErrorMessage = (error: unknown) => {
  if (!isAxiosError(error)) return null;
  const data = error.response?.data as { error?: { message?: string; details?: Record<string, unknown> } } | undefined;
  const details = data?.error?.details;
  const convocados = details?.convocados;
  if (Array.isArray(convocados) && typeof convocados[0] === "string") return convocados[0];
  if (typeof convocados === "string") return convocados;
  return data?.error?.message ?? null;
};

interface ApiTrainingSession {
  id: string;
  title: string;
  event_type: string;
  scheduled_at: string;
  location: string;
  category: string | null;
  group: string | null;
  coach_name: string | null;
  status: string;
  notes: string;
  call_up_pending?: boolean;
  can_delete?: boolean;
  can_take_attendance?: boolean;
}

interface NamedRef {
  id: string;
  name: string;
}

interface CategoryOption {
  id: string;
  name: string;
  groups: NamedRef[];
}

interface VenueOption {
  id: string;
  name: string;
  site: string;
}

/** Entrenador que puede ser responsable (GET /training-sessions/eligible-coaches/). */
interface CoachOption {
  id: string;
  full_name: string;
}

const NO_VENUE = "none";

const venueLabel = (v: VenueOption) => (v.site ? `${v.name} — ${v.site}` : v.name);

interface CoachCategoryAssignment {
  category_id: string;
  category_name: string;
  group_id: string | null;
  group_name: string | null;
  label: string;
}

// Agrupa las asignaciones del entrenador (una fila por grupo) en el mismo
// formato de `/categories/`, para reusar el mismo selector de categoría/grupo
// pero limitado a lo que tiene a cargo.
const categoriesFromAssignments = (assignments: CoachCategoryAssignment[]): CategoryOption[] => {
  const byCategory = new Map<string, CategoryOption>();
  for (const a of assignments) {
    if (!byCategory.has(a.category_id)) {
      byCategory.set(a.category_id, { id: a.category_id, name: a.category_name, groups: [] });
    }
    if (a.group_id && a.group_name) {
      byCategory.get(a.category_id)!.groups.push({ id: a.group_id, name: a.group_name });
    }
  }
  return Array.from(byCategory.values());
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const mapEvent = (r: ApiTrainingSession): EventItem => {
  const dt = parseISO(r.scheduled_at);
  return {
    id: r.id,
    day: getDate(dt),
    type: r.event_type,
    title: r.title,
    time: format(dt, "HH:mm"),
    dateLabel: capitalize(format(dt, "MMM d", { locale: es })),
    timestamp: dt.getTime(),
    location: r.location || "Sin ubicación",
    coach: r.coach_name || "Sin asignar",
    category: r.category || undefined,
    group: r.group || undefined,
    notes: r.notes || undefined,
    callUpPending: !!r.call_up_pending,
    canDelete: r.can_delete !== false,
    canTakeAttendance: r.can_take_attendance !== false,
  };
};

interface ApiPlayerBirthday {
  id: string;
  full_name: string;
  birth_date: string | null;
  status: "pending" | "confirmed" | "rejected";
  category: { id: string; name: string } | null;
}

interface BirthdayPlayer {
  id: string;
  name: string;
  category: string;
  birthYear: number;
  birthMonth: number; // 0-11
  birthDay: number;
}

interface BirthdayItem extends BirthdayPlayer {
  day: number;
  age: number;
  /** Fecha corta de la ocurrencia mostrada ("Dic 11"); la edad corresponde a esta fecha. */
  dateLabel: string;
  /** Inicio del día de la ocurrencia en Bogotá (ms), para ordenar junto a los eventos. */
  timestamp: number;
}

// Lee `YYYY-MM-DD` como fecha local (sin pasar por UTC) y descarta fechas imposibles.
const parseBirthDate = (value: string | null) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return { year, month: month - 1, day };
};

const mapBirthdayPlayer = (r: ApiPlayerBirthday): BirthdayPlayer | null => {
  const birth = r.status === "confirmed" ? parseBirthDate(r.birth_date) : null;
  if (!birth) return null;
  return {
    id: r.id,
    name: r.full_name || "Sin nombre",
    category: r.category?.name || "Sin categoría",
    birthYear: birth.year,
    birthMonth: birth.month,
    birthDay: birth.day,
  };
};

// El club opera en Bogotá (UTC-5 fijo, sin horario de verano).
const CLUB_TIME_ZONE = "America/Bogota";
const CLUB_UTC_OFFSET_HOURS = 5;
// Ventana de la pestaña "Próximos": eventos y cumpleaños de los próximos N días.
const UPCOMING_DAYS = 30;

// Fecha de hoy (año, mes 0-11, día) en la zona del club, sin importar la zona del navegador.
const clubToday = (now = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CLUB_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month") - 1, day: get("day") };
};

// Hoy en hora local como `YYYY-MM-DD` (toISOString adelantaría el día en la noche).
const todayInputValue = () => format(new Date(), "yyyy-MM-dd");

// Medianoche de Bogotá de una fecha de calendario, en ms.
const clubDayStart = (year: number, month: number, day: number) =>
  Date.UTC(year, month, day, CLUB_UTC_OFFSET_HOURS);

const birthdayOn = (p: BirthdayPlayer, year: number, month: number, day: number): BirthdayItem => ({
  ...p,
  day,
  age: year - p.birthYear,
  dateLabel: capitalize(format(new Date(year, month, day), "MMM d", { locale: es })),
  timestamp: clubDayStart(year, month, day),
});

// Un 29 de febrero cae el 28 en años no bisiestos.
const birthdayDayIn = (p: BirthdayPlayer, year: number) =>
  Math.min(p.birthDay, getDaysInMonth(new Date(year, p.birthMonth, 1)));

// Se calcula por mes visible; nunca se guarda.
const birthdaysInMonth = (players: BirthdayPlayer[], monthDate: Date): BirthdayItem[] => {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  return players
    .filter((p) => p.birthMonth === month && year > p.birthYear)
    .map((p) => birthdayOn(p, year, month, birthdayDayIn(p, year)))
    .sort((a, b) => a.day - b.day || a.name.localeCompare(b.name, "es"));
};

// Próxima ocurrencia de cada cumpleaños (hoy cuenta; si ya pasó este año, la del
// siguiente) que caiga dentro de la ventana de "Próximos". La edad es la de esa ocurrencia.
const upcomingBirthdays = (players: BirthdayPlayer[], now: Date, days: number): BirthdayItem[] => {
  const today = clubToday(now);
  const todayStart = clubDayStart(today.year, today.month, today.day);
  const windowEnd = todayStart + days * 24 * 60 * 60 * 1000;
  const items: BirthdayItem[] = [];
  for (const p of players) {
    let year = today.year;
    let start = clubDayStart(year, p.birthMonth, birthdayDayIn(p, year));
    if (start < todayStart) {
      year += 1;
      start = clubDayStart(year, p.birthMonth, birthdayDayIn(p, year));
    }
    if (start >= windowEnd || year <= p.birthYear) continue;
    items.push(birthdayOn(p, year, p.birthMonth, birthdayDayIn(p, year)));
  }
  return items;
};

type UpcomingItem = { kind: "birthday"; item: BirthdayItem } | { kind: "event"; item: EventItem };

const emptyForm = { type: "training", title: "", date: "", time: "", venueId: "", categoryId: "", groupId: "", coachId: "" };

const CallUpPendingBadge = () => (
  <Badge variant="outline" className="text-xs border-[hsl(var(--kpi-amber)/0.5)] text-[hsl(var(--kpi-amber))]">
    Convocatoria pendiente
  </Badge>
);

export default function CalendarPage() {
  const { user } = useAuth();
  const isCoach = user?.role === "coach";
  const [monthDate, setMonthDate] = useState(() => startOfMonth(new Date()));
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  // "Próximos" no depende del mes visible: lo sirve el backend (`?upcoming=true`, ahora del servidor).
  const [upcomingEvents, setUpcomingEvents] = useState<EventItem[]>([]);
  const [upcomingLoading, setUpcomingLoading] = useState(true);
  // Reloj para que un evento que ya empezó salga de "Próximos" sin recargar.
  const [now, setNow] = useState(() => new Date());
  const [denied, setDenied] = useState(false);
  // Fecha real de hoy (zona local). Se refresca a medianoche para que el resaltado no quede en el día anterior.
  const [today, setToday] = useState(() => new Date());
  const [selected, setSelected] = useState<EventItem | null>(null);
  const [birthdayPlayers, setBirthdayPlayers] = useState<BirthdayPlayer[]>([]);
  const [selectedBirthday, setSelectedBirthday] = useState<BirthdayItem | null>(null);
  const [dayOpen, setDayOpen] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesError, setCategoriesError] = useState(false);
  const [venues, setVenues] = useState<VenueOption[]>([]);
  const [venuesLoading, setVenuesLoading] = useState(false);
  const [venuesError, setVenuesError] = useState(false);
  // Responsable (solo si no crea un entrenador): entrenadores a cargo de la categoría/grupo elegidos.
  const [coaches, setCoaches] = useState<CoachOption[]>([]);
  const [coachesLoading, setCoachesLoading] = useState(false);
  const [coachesError, setCoachesError] = useState(false);
  const [coachesAttempt, setCoachesAttempt] = useState(0);
  // Convocatoria (solo partidos): deportistas de la categoría/grupo elegidos.
  const [callUpPlayers, setCallUpPlayers] = useState<CallUpPlayer[]>([]);
  const [callUpLoading, setCallUpLoading] = useState(false);
  const [callUpError, setCallUpError] = useState(false);
  const [convocados, setConvocados] = useState<Set<string>>(new Set());
  // Convocatoria en el detalle de un partido ya creado.
  const [detailCallUp, setDetailCallUp] = useState<CallUpDetail | null>(null);
  const [detailCallUpLoading, setDetailCallUpLoading] = useState(false);
  const [detailCallUpError, setDetailCallUpError] = useState(false);
  const [editingCallUp, setEditingCallUp] = useState(false);
  const [editConvocados, setEditConvocados] = useState<Set<string>>(new Set());
  const [savingCallUp, setSavingCallUp] = useState(false);

  // Mismo catálogo de sedes que Configuración del club > Sedes (`/venues/`).
  const loadVenues = useCallback(async () => {
    setVenuesLoading(true);
    setVenuesError(false);
    try {
      const { data } = await api.get<VenueOption[]>("/venues/");
      setVenues(data);
    } catch {
      setVenuesError(true);
      toast.error("No se pudieron cargar las sedes");
    } finally {
      setVenuesLoading(false);
    }
  }, []);

  // Un entrenador solo puede crear eventos para sus propias categorías/grupos
  // a cargo (`/coaches/me/categories/`); admin/aux ven el catálogo completo
  // (`/categories/`), igual que en Configuración del club > Categorías.
  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true);
    setCategoriesError(false);
    try {
      if (isCoach) {
        const { data } = await api.get<CoachCategoryAssignment[]>("/coaches/me/categories/");
        setCategories(categoriesFromAssignments(data));
      } else {
        const { data } = await api.get<CategoryOption[]>("/categories/");
        setCategories(data);
      }
    } catch {
      setCategoriesError(true);
      toast.error("No se pudieron cargar las categorías");
    } finally {
      setCategoriesLoading(false);
    }
  }, [isCoach]);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === form.categoryId) ?? null,
    [categories, form.categoryId]
  );

  const isMatch = form.type === "match";
  // Con grupos, la convocatoria y el responsable esperan a que se elija el grupo.
  const scopeReady = !!selectedCategory && (selectedCategory.groups.length === 0 || !!form.groupId);
  const callUpReady = isMatch && scopeReady;

  // Al cambiar de categoría/grupo se conserva el responsable solo si sigue
  // siendo válido; si hay un único entrenador posible, queda elegido.
  useEffect(() => {
    setCoaches([]);
    setCoachesError(false);
    setCoachesLoading(false);
    if (isCoach || !createOpen || !scopeReady) return;
    let cancelled = false;
    setCoachesLoading(true);
    api
      .get<CoachOption[]>("/training-sessions/eligible-coaches/", {
        params: { category: form.categoryId, group: form.groupId || undefined },
      })
      .then(({ data }) => {
        if (cancelled) return;
        setCoaches(data);
        setForm((f) => ({
          ...f,
          coachId: data.length === 1 ? data[0].id : data.some((c) => c.id === f.coachId) ? f.coachId : "",
        }));
      })
      .catch(() => { if (!cancelled) setCoachesError(true); })
      .finally(() => { if (!cancelled) setCoachesLoading(false); });
    return () => { cancelled = true; };
  }, [isCoach, createOpen, scopeReady, form.categoryId, form.groupId, coachesAttempt]);

  const noCoaches = !isCoach && scopeReady && !coachesLoading && !coachesError && coaches.length === 0;

  const loadCallUpPlayers = useCallback(async () => {
    if (!callUpReady) return;
    setCallUpLoading(true);
    setCallUpError(false);
    try {
      const { data } = await api.get<CallUpPlayer[]>("/training-sessions/eligible-players/", {
        params: { category: form.categoryId, group: form.groupId || undefined },
      });
      setCallUpPlayers(data);
    } catch {
      setCallUpError(true);
      setCallUpPlayers([]);
    } finally {
      setCallUpLoading(false);
    }
  }, [callUpReady, form.categoryId, form.groupId]);

  // Cambiar de categoría/grupo (o de tipo) limpia la selección y recarga el roster.
  useEffect(() => {
    setConvocados(new Set());
    setCallUpPlayers([]);
    if (createOpen && callUpReady) loadCallUpPlayers();
  }, [createOpen, callUpReady, loadCallUpPlayers]);

  const loadDetailCallUp = useCallback(async (id: string) => {
    setDetailCallUpLoading(true);
    setDetailCallUpError(false);
    try {
      const { data } = await api.get<CallUpDetail>(`/training-sessions/${id}/call-up/`);
      setDetailCallUp(data);
    } catch {
      setDetailCallUpError(true);
    } finally {
      setDetailCallUpLoading(false);
    }
  }, []);

  useEffect(() => {
    setDetailCallUp(null);
    setEditingCallUp(false);
    if (selected?.type === "match") loadDetailCallUp(selected.id);
  }, [selected, loadDetailCallUp]);

  // `/calendar?event=<id>`: lo abre un aviso de responsable. Se quita el
  // parámetro para que recargar o volver a tocar el aviso funcione bien.
  const [searchParams, setSearchParams] = useSearchParams();
  const eventParam = searchParams.get("event");
  useEffect(() => {
    if (!eventParam) return;
    setSearchParams({}, { replace: true });
    api
      .get<ApiTrainingSession>(`/training-sessions/${encodeURIComponent(eventParam)}/`)
      .then(({ data }) => setSelected(mapEvent(data)))
      .catch((error) => {
        const gone = isAxiosError(error) && error.response?.status === 404;
        toast.error(gone ? "Este evento ya no está en el calendario" : "No se pudo abrir el evento");
      });
  }, [eventParam, setSearchParams]);

  const startEditCallUp = () => {
    if (!detailCallUp) return;
    setEditConvocados(new Set(detailCallUp.players.filter((p) => p.selected).map((p) => p.player_id)));
    setEditingCallUp(true);
  };

  const saveCallUp = async () => {
    if (!selected) return;
    if (editConvocados.size === 0) {
      toast.error("Selecciona al menos un convocado");
      return;
    }
    setSavingCallUp(true);
    try {
      const { data } = await api.put<CallUpDetail>(`/training-sessions/${selected.id}/call-up/`, {
        convocados: Array.from(editConvocados),
      });
      setDetailCallUp(data);
      setEditingCallUp(false);
      const markDone = (e: EventItem) => (e.id === selected.id ? { ...e, callUpPending: false } : e);
      setEvents((prev) => prev.map(markDone));
      setUpcomingEvents((prev) => prev.map(markDone));
      toast.success("Convocatoria actualizada", { description: "Se notificó a los deportistas cuyo estado cambió." });
    } catch (error) {
      toast.error(apiErrorMessage(error) || "No se pudo guardar la convocatoria");
    } finally {
      setSavingCallUp(false);
    }
  };

  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = window.setTimeout(() => setToday(new Date()), nextMidnight.getTime() - now.getTime() + 1000);
    return () => window.clearTimeout(timer);
  }, [today]);

  const daysInMonth = getDaysInMonth(monthDate);
  const firstDay = getDay(startOfMonth(monthDate));
  const isCurrentMonth = isSameMonth(monthDate, today);
  const monthLabel = capitalize(format(monthDate, "MMMM yyyy", { locale: es }));
  const monthShortLabel = capitalize(format(monthDate, "MMM", { locale: es }));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ results: ApiTrainingSession[] }>("/training-sessions/", {
        params: { year: monthDate.getFullYear(), month: monthDate.getMonth() + 1, page_size: 100 },
      });
      setDenied(false);
      setEvents(data.results.map(mapEvent));
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 403) {
        setDenied(true);
      } else {
        toast.error("No se pudieron cargar los eventos del calendario");
      }
    } finally {
      setLoading(false);
    }
  }, [monthDate]);

  useEffect(() => { load(); }, [load]);

  const loadUpcoming = useCallback(async () => {
    setUpcomingLoading(true);
    try {
      const { data } = await api.get<{ results: ApiTrainingSession[] }>("/training-sessions/", {
        params: { upcoming: true, days: UPCOMING_DAYS, page_size: 100 },
      });
      setUpcomingEvents(data.results.map(mapEvent));
    } catch (error) {
      if (!(isAxiosError(error) && error.response?.status === 403)) {
        toast.error("No se pudieron cargar los próximos eventos");
      }
    } finally {
      setUpcomingLoading(false);
    }
  }, []);

  // Se recarga también al cambiar de día para que la ventana de N días avance.
  useEffect(() => { loadUpcoming(); }, [loadUpcoming, today]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Independiente de los eventos: si falla o el rol no tiene permiso, el calendario sigue igual.
  useEffect(() => {
    let cancelled = false;
    const loadBirthdays = async () => {
      const players = new Map<string, BirthdayPlayer>();
      try {
        for (let page = 1; !cancelled; page += 1) {
          const { data } = await api.get<{ next: string | null; results: ApiPlayerBirthday[] }>("/players/", {
            params: { status: "confirmed", page_size: 100, page },
          });
          for (const r of data.results) {
            const player = mapBirthdayPlayer(r);
            if (player) players.set(player.id, player);
          }
          if (!data.next) break;
        }
      } catch (error) {
        if (!cancelled && !(isAxiosError(error) && error.response?.status === 403)) {
          toast.error("No se pudieron cargar los cumpleaños");
        }
      }
      if (!cancelled) setBirthdayPlayers(Array.from(players.values()));
    };
    loadBirthdays();
    return () => { cancelled = true; };
  }, [user?.id]);

  const birthdays = useMemo(() => birthdaysInMonth(birthdayPlayers, monthDate), [birthdayPlayers, monthDate]);

  // Solo lo que aún no ocurre (eventos >= ahora; cumpleaños desde hoy), en orden cronológico.
  const upcomingItems = useMemo<UpcomingItem[]>(() => {
    const nowMs = now.getTime();
    const items: UpcomingItem[] = [
      ...upcomingBirthdays(birthdayPlayers, now, UPCOMING_DAYS).map((item) => ({ kind: "birthday" as const, item })),
      ...upcomingEvents.filter((e) => e.timestamp >= nowMs).map((item) => ({ kind: "event" as const, item })),
    ];
    return items.sort((a, b) => a.item.timestamp - b.item.timestamp || a.item.id.localeCompare(b.item.id));
  }, [birthdayPlayers, upcomingEvents, now]);

  // Solo se avisa en partidos por jugar: a los ya jugados no les falta nada.
  const isCallUpPending = (e: EventItem) => e.callUpPending && e.timestamp >= now.getTime();

  const getEventForDay = (day: number) => events.filter((e) => e.day === day);
  const getBirthdaysForDay = (day: number) => birthdays.filter((b) => b.day === day);

  const removeEvent = async (event: EventItem) => {
    try {
      await api.delete(`/training-sessions/${event.id}/`);
      setEvents((prev) => prev.filter((e) => e.id !== event.id));
      setUpcomingEvents((prev) => prev.filter((e) => e.id !== event.id));
      setSelected(null);
      toast.success(event.type === "match" ? "Partido cancelado: se avisó a los deportistas" : "Evento eliminado");
    } catch (error) {
      toast.error(apiErrorMessage(error) || "No se pudo eliminar el evento");
    }
  };

  const createEvent = async () => {
    if (!form.title.trim() || !form.date || !form.time) {
      toast.error("Completa título, fecha y hora");
      return;
    }
    // Escribir la fecha a mano se salta el `min` del campo.
    if (form.date < todayInputValue()) {
      toast.error("La fecha del evento no puede ser anterior a hoy");
      return;
    }
    if (!form.categoryId) {
      toast.error("Selecciona la categoría del evento");
      return;
    }
    if (selectedCategory && selectedCategory.groups.length > 0 && !form.groupId) {
      toast.error("Selecciona el grupo del evento");
      return;
    }
    if (!isCoach && !coaches.some((c) => c.id === form.coachId)) {
      toast.error("Selecciona el entrenador responsable del evento");
      return;
    }
    if (isCoach && isMatch && convocados.size === 0) {
      toast.error("Selecciona al menos un deportista convocado para el partido");
      return;
    }
    setSaving(true);
    try {
      const scheduledAt = new Date(`${form.date}T${form.time}`).toISOString();
      const { data } = await api.post<ApiTrainingSession>("/training-sessions/", {
        title: form.title.trim(),
        event_type: form.type,
        scheduled_at: scheduledAt,
        venue_id: form.venueId || null,
        category_id: form.categoryId,
        group_id: form.groupId || null,
        ...(isCoach ? {} : { coach_id: form.coachId }),
        ...(isMatch && convocados.size > 0 ? { convocados: Array.from(convocados) } : {}),
      });
      const created = mapEvent(data);
      const createdMonth = parseISO(data.scheduled_at);
      if (isSameMonth(createdMonth, monthDate)) {
        setEvents((prev) => [...prev, created]);
      }
      loadUpcoming();
      const notices = [
        !isCoach && "Se notificó al entrenador responsable.",
        isMatch && (convocados.size > 0
          ? "Se notificó a los deportistas de la categoría si fueron convocados o no."
          : "La convocatoria queda pendiente."),
      ].filter(Boolean).join(" ");
      toast.success("Evento creado", notices ? { description: notices } : undefined);
      setCreateOpen(false);
      setForm(emptyForm);
    } catch (error) {
      toast.error(apiErrorMessage(error) || "No se pudo crear el evento");
    } finally {
      setSaving(false);
    }
  };

  if (denied) {
    return (
      <DashboardLayout>
        <div className="p-4 sm:p-6 lg:p-8">
          <Card className="p-6 text-sm text-muted-foreground">
            Tu cuenta no tiene permiso para ver el calendario del club. Pide al administrador que te asigne el rol de entrenador o administrador.
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold">Calendario</h1>
            <p className="text-muted-foreground mt-1">Entrenamientos y partidos del club</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="gap-2" asChild>
              <Link to="/attendance"><ClipboardCheck className="w-4 h-4" /> Asistencia</Link>
            </Button>
            <Dialog
              open={createOpen}
              onOpenChange={(o) => {
                setCreateOpen(o);
                if (o) {
                  loadCategories();
                  loadVenues();
                } else {
                  setForm(emptyForm);
                }
              }}
            >
              <DialogTrigger asChild>
                <Button className="gap-2">
                  <Plus className="w-4 h-4" /> Nuevo evento
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Crear evento</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-2">
                  <div>
                    <Label>Tipo</Label>
                    <Select value={form.type} onValueChange={(v) => setForm((f) => ({ ...f, type: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="training">Entrenamiento</SelectItem>
                        <SelectItem value="match">Partido</SelectItem>
                        <SelectItem value="evaluation">Evaluación</SelectItem>
                        <SelectItem value="meeting">Reunión</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Título</Label>
                    <Input
                      placeholder="Ej. Entrenamiento Sub-15"
                      value={form.title}
                      onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    />
                  </div>
                  <div>
                    <Label>Categoría</Label>
                    <Select
                      value={form.categoryId}
                      onValueChange={(v) => setForm((f) => ({ ...f, categoryId: v, groupId: "" }))}
                      disabled={categoriesLoading || categories.length === 0}
                    >
                      <SelectTrigger>
                        <SelectValue
                          placeholder={categoriesLoading ? "Cargando categorías..." : "Selecciona una categoría"}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {categoriesError ? (
                      <p className="text-xs text-destructive mt-1">
                        No se pudieron cargar las categorías.{" "}
                        <button type="button" className="underline" onClick={loadCategories}>
                          Reintentar
                        </button>
                      </p>
                    ) : !categoriesLoading && categories.length === 0 ? (
                      <p className="text-xs text-muted-foreground mt-1">
                        {isCoach
                          ? "No tienes categorías o grupos asignados. Pide al administrador que te los asigne en Usuarios y roles."
                          : "No hay categorías creadas. Crea una desde Configuración del club."}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <Label>Grupo</Label>
                    {!selectedCategory ? (
                      <Select disabled value="">
                        <SelectTrigger><SelectValue placeholder="Selecciona primero una categoría" /></SelectTrigger>
                        <SelectContent />
                      </Select>
                    ) : selectedCategory.groups.length === 0 ? (
                      <p className="text-xs text-muted-foreground mt-1.5">Esta categoría no tiene grupos creados.</p>
                    ) : (
                      <Select value={form.groupId} onValueChange={(v) => setForm((f) => ({ ...f, groupId: v }))}>
                        <SelectTrigger><SelectValue placeholder="Selecciona un grupo" /></SelectTrigger>
                        <SelectContent>
                          {selectedCategory.groups.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div>
                    <Label htmlFor="event-coach">Responsable</Label>
                    {isCoach ? (
                      <Input id="event-coach" value={user?.full_name ?? ""} readOnly disabled />
                    ) : (
                      <Select
                        value={coaches.some((c) => c.id === form.coachId) ? form.coachId : ""}
                        onValueChange={(v) => setForm((f) => ({ ...f, coachId: v }))}
                        disabled={coaches.length === 0}
                      >
                        <SelectTrigger id="event-coach">
                          <SelectValue
                            placeholder={
                              !selectedCategory ? "Selecciona primero una categoría"
                                : !scopeReady ? "Selecciona primero un grupo"
                                  : coachesLoading ? "Cargando entrenadores..."
                                    : noCoaches ? "Sin entrenadores a cargo"
                                      : "Selecciona un entrenador"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {coaches.map((c) => <SelectItem key={c.id} value={c.id}>{c.full_name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                    {coachesError ? (
                      <p className="text-xs text-destructive mt-1">
                        No se pudieron cargar los entrenadores.{" "}
                        <button type="button" className="underline" onClick={() => setCoachesAttempt((n) => n + 1)}>
                          Reintentar
                        </button>
                      </p>
                    ) : noCoaches ? (
                      <p className="text-xs text-destructive mt-1">
                        {form.groupId ? "Este grupo" : "Esta categoría"} no tiene un entrenador a cargo. Asígnale uno en Usuarios y roles para poder crear el evento.
                      </p>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>Fecha</Label>
                      <Input type="date" min={todayInputValue()} value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
                    </div>
                    <div>
                      <Label>Hora</Label>
                      <Input type="time" value={form.time} onChange={(e) => setForm((f) => ({ ...f, time: e.target.value }))} />
                    </div>
                  </div>
                  <div>
                    <Label>Ubicación</Label>
                    <Select
                      value={form.venueId || NO_VENUE}
                      onValueChange={(v) => setForm((f) => ({ ...f, venueId: v === NO_VENUE ? "" : v }))}
                      disabled={venuesLoading}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={venuesLoading ? "Cargando sedes..." : "Selecciona una sede"} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_VENUE}>Sin sede específica</SelectItem>
                        {venues.map((v) => (
                          <SelectItem key={v.id} value={v.id}>{venueLabel(v)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {venuesError ? (
                      <p className="text-xs text-destructive mt-1">
                        No se pudieron cargar las sedes.{" "}
                        <button type="button" className="underline" onClick={loadVenues}>
                          Reintentar
                        </button>
                      </p>
                    ) : !venuesLoading && venues.length === 0 ? (
                      <p className="text-xs text-muted-foreground mt-1">
                        No hay sedes creadas. Créalas desde Configuración del club.
                      </p>
                    ) : null}
                  </div>
                  {isMatch && (
                    <div className="space-y-2 rounded-lg border border-[hsl(var(--kpi-amber)/0.35)] bg-[hsl(var(--kpi-amber)/0.05)] p-3">
                      <div>
                        <Label className="flex items-center gap-1.5">
                          <UserCheck className="w-4 h-4 text-[hsl(var(--kpi-amber))]" /> Convocatoria
                          {!isCoach && <span className="font-normal text-muted-foreground">(opcional)</span>}
                        </Label>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {!isCoach && "Puedes dejarla pendiente: el entrenador responsable la puede hacer después. "}
                          Elige los convocados de la categoría. Cada deportista recibirá una notificación indicando si fue convocado o no.
                        </p>
                      </div>
                      {!callUpReady ? (
                        <p className="text-xs text-muted-foreground">
                          {selectedCategory ? "Selecciona el grupo para ver sus deportistas." : "Selecciona primero una categoría."}
                        </p>
                      ) : (
                        <MatchCallUpPicker
                          players={callUpPlayers}
                          loading={callUpLoading}
                          error={callUpError}
                          onRetry={loadCallUpPlayers}
                          selected={convocados}
                          onChange={setConvocados}
                        />
                      )}
                    </div>
                  )}
                  <Button
                    className="w-full"
                    onClick={createEvent}
                    disabled={saving || categoriesLoading || categories.length === 0 || coachesLoading || noCoaches}
                  >
                    {saving ? "Creando..." : "Crear evento"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <Tabs defaultValue="calendar" className="space-y-4">
          <TabsList>
            <TabsTrigger value="calendar">Calendario</TabsTrigger>
            <TabsTrigger value="upcoming">Próximos</TabsTrigger>
          </TabsList>

          <TabsContent value="calendar">
            <Card className="p-4 sm:p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-semibold">{monthLabel}</h2>
                <div className="flex gap-1">
                  <Button variant="outline" size="icon" aria-label="Mes anterior" onClick={() => setMonthDate((d) => addMonths(d, -1))}>
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isCurrentMonth}
                    title={isCurrentMonth ? "Ya estás en el mes actual" : "Ir al mes actual"}
                    onClick={() => setMonthDate(startOfMonth(new Date()))}
                  >
                    Hoy
                  </Button>
                  <Button variant="outline" size="icon" aria-label="Mes siguiente" onClick={() => setMonthDate((d) => addMonths(d, 1))}>
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 mb-2">
                {["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"].map((d) => (
                  <div key={d} className="text-center text-xs font-semibold text-muted-foreground py-2">{d}</div>
                ))}
              </div>

              {loading ? (
                <p className="text-sm text-muted-foreground text-center py-10">Cargando calendario...</p>
              ) : (
                <div className="grid grid-cols-7 gap-1">
                  {Array.from({ length: firstDay }).map((_, i) => (
                    <div key={`empty-${i}`} className="aspect-square" />
                  ))}
                  {Array.from({ length: daysInMonth }).map((_, i) => {
                    const day = i + 1;
                    const dayEvents = getEventForDay(day);
                    const dayBirthdays = getBirthdaysForDay(day);
                    // Con eventos y cumpleaños el mismo día, se ve al menos uno de cada tipo.
                    const visibleBirthdays = dayBirthdays.slice(0, dayEvents.length ? 1 : 2);
                    const visibleEvents = dayEvents.slice(0, 2 - visibleBirthdays.length);
                    const totalItems = dayEvents.length + dayBirthdays.length;
                    const hiddenItems = totalItems - visibleBirthdays.length - visibleEvents.length;
                    // Comparación completa (año, mes y día): solo se resalta la fecha real de hoy, nunca el mismo número en otro mes.
                    const isToday = isSameDay(new Date(monthDate.getFullYear(), monthDate.getMonth(), day), today);
                    return (
                      <motion.div
                        key={`${monthDate.getFullYear()}-${monthDate.getMonth()}-${day}`}
                        aria-current={isToday ? "date" : undefined}
                        data-today={isToday || undefined}
                        whileHover={{ scale: 1.02 }}
                        onClick={() => {
                          if (totalItems > 1) setDayOpen(day);
                          else if (dayBirthdays.length) setSelectedBirthday(dayBirthdays[0]);
                          else if (dayEvents.length) setSelected(dayEvents[0]);
                        }}
                        className={`aspect-square rounded-lg border p-1.5 cursor-pointer transition-all flex flex-col ${
                          isToday ? "bg-primary/10 border-primary" : "bg-card border-border hover:border-primary/40"
                        }`}
                      >
                        <span className={`text-xs font-semibold ${isToday ? "text-primary" : ""}`}>{day}</span>
                        <div className="flex-1 space-y-0.5 mt-0.5 overflow-hidden">
                          {visibleBirthdays.map((b) => (
                            <div
                              key={`birthday-${b.id}`}
                              title={`Cumpleaños de ${b.name}`}
                              className="text-[9px] px-1 py-0.5 rounded font-medium flex items-center gap-0.5 bg-[hsl(var(--chart-4)/0.2)] text-[hsl(var(--chart-4))]"
                            >
                              <Cake className="w-2.5 h-2.5 flex-shrink-0" />
                              <span className="truncate">{b.name}</span>
                            </div>
                          ))}
                          {visibleEvents.map((e) => (
                            <div
                              key={e.id}
                              className={`text-[9px] px-1 py-0.5 rounded truncate font-medium ${
                                e.type === "match"
                                  ? "bg-[hsl(var(--kpi-amber)/0.2)] text-[hsl(var(--kpi-amber))]"
                                  : "bg-primary/15 text-primary"
                              }`}
                            >
                              {e.time} {e.title.split(" ")[0]}
                            </div>
                          ))}
                          {hiddenItems > 0 && (
                            <div className="text-[9px] text-muted-foreground">+{hiddenItems}</div>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap gap-4 mt-6 text-xs">
                <div className="flex items-center gap-2"><div className="w-3 h-3 rounded bg-primary/30" /> Entrenamiento</div>
                <div className="flex items-center gap-2"><div className="w-3 h-3 rounded bg-[hsl(var(--kpi-amber)/0.4)]" /> Partido</div>
                <div className="flex items-center gap-2"><Cake className="w-3 h-3 text-[hsl(var(--chart-4))]" /> Cumpleaños</div>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="upcoming">
            {upcomingLoading ? (
              <p className="text-sm text-muted-foreground text-center py-10">Cargando eventos...</p>
            ) : upcomingItems.length === 0 ? (
              <Card className="p-8 sm:p-10 flex flex-col items-center text-center gap-3">
                <div className="w-12 h-12 rounded-xl flex items-center justify-center bg-primary/10">
                  <CalendarDays className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h4 className="font-semibold">Sin eventos próximos</h4>
                  <p className="text-sm text-muted-foreground mt-1">
                    No hay entrenamientos, partidos ni cumpleaños en los próximos {UPCOMING_DAYS} días.
                  </p>
                </div>
              </Card>
            ) : (
              <div className="space-y-3">
                {upcomingItems.map(({ kind, item }) => kind === "birthday" ? (
                  <Card key={`birthday-${item.id}`} className="p-4 hover:shadow-md transition-shadow">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                      <div className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 bg-[hsl(var(--chart-4)/0.15)]">
                        <Cake className="w-5 h-5 text-[hsl(var(--chart-4))]" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-semibold">{item.name}</h4>
                          <Badge variant="outline" className="text-xs">Cumpleaños</Badge>
                        </div>
                        <div className="flex gap-4 text-xs text-muted-foreground mt-1 flex-wrap">
                          <span className="flex items-center gap-1"><CalendarDays className="w-3 h-3" /> {item.dateLabel}</span>
                          <span className="flex items-center gap-1"><Cake className="w-3 h-3" /> Cumple {item.age} {item.age === 1 ? "año" : "años"}</span>
                          <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {item.category}</span>
                        </div>
                      </div>
                      <Button variant="outline" size="sm" onClick={() => setSelectedBirthday(item)}>Ver detalle</Button>
                    </div>
                  </Card>
                ) : (
                  <Card key={item.id} className="p-4 hover:shadow-md transition-shadow">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${
                        item.type === "match" ? "bg-[hsl(var(--kpi-amber)/0.15)]" : "bg-primary/10"
                      }`}>
                        {item.type === "match" ? <Trophy className="w-5 h-5 text-[hsl(var(--kpi-amber))]" /> : <Dumbbell className="w-5 h-5 text-primary" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-semibold">{item.title}</h4>
                          <Badge variant="outline" className="text-xs">{item.type === "match" ? "Partido" : "Entrenamiento"}</Badge>
                          {isCallUpPending(item) && <CallUpPendingBadge />}
                        </div>
                        <div className="flex gap-4 text-xs text-muted-foreground mt-1 flex-wrap">
                          <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {item.dateLabel} • {item.time}</span>
                          <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {item.location}</span>
                          <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {item.coach}</span>
                        </div>
                      </div>
                      <Button variant="outline" size="sm" onClick={() => setSelected(item)}>Ver detalle</Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Day events popup */}
      <Dialog open={dayOpen !== null} onOpenChange={(o) => !o && setDayOpen(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><CalendarDays className="w-5 h-5 text-primary" /> {monthShortLabel} {dayOpen}</DialogTitle>
            <DialogDescription>Eventos programados para este día</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {dayOpen !== null && getBirthdaysForDay(dayOpen).map((b) => (
              <button key={`birthday-${b.id}`} onClick={() => { setSelectedBirthday(b); setDayOpen(null); }}
                className="w-full text-left p-3 rounded-lg border hover:border-primary/50 hover:bg-muted/40 transition-colors">
                <p className="text-sm font-medium flex items-center gap-1.5">
                  <Cake className="w-3.5 h-3.5 flex-shrink-0 text-[hsl(var(--chart-4))]" /> {b.name}
                </p>
                <p className="text-xs text-muted-foreground">Cumple {b.age} {b.age === 1 ? "año" : "años"} • {b.category}</p>
              </button>
            ))}
            {dayOpen !== null && getEventForDay(dayOpen).map((e) => (
              <button key={e.id} onClick={() => { setSelected(e); setDayOpen(null); }}
                className="w-full text-left p-3 rounded-lg border hover:border-primary/50 hover:bg-muted/40 transition-colors">
                <p className="text-sm font-medium">{e.title}</p>
                <p className="text-xs text-muted-foreground">{e.time} • {e.location}</p>
                {isCallUpPending(e) && <div className="mt-1.5"><CallUpPendingBadge /></div>}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Birthday detail popup (solo lectura) */}
      <Dialog open={!!selectedBirthday} onOpenChange={(o) => !o && setSelectedBirthday(null)}>
        <DialogContent className="sm:max-w-md">
          {selectedBirthday && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center bg-[hsl(var(--chart-4)/0.15)]">
                    <Cake className="w-5 h-5 text-[hsl(var(--chart-4))]" />
                  </div>
                  <div className="text-left">
                    <DialogTitle>{selectedBirthday.name}</DialogTitle>
                    <DialogDescription>Cumpleaños · {selectedBirthday.category}</DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3 text-sm pt-1">
                <div className="p-3 rounded-lg border">
                  <p className="text-xs text-muted-foreground flex items-center gap-1"><CalendarDays className="w-3 h-3" /> Fecha</p>
                  <p className="font-medium mt-1">{selectedBirthday.dateLabel}</p>
                </div>
                <div className="p-3 rounded-lg border">
                  <p className="text-xs text-muted-foreground flex items-center gap-1"><Cake className="w-3 h-3" /> Edad que cumple</p>
                  <p className="font-medium mt-1">{selectedBirthday.age} {selectedBirthday.age === 1 ? "año" : "años"}</p>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Event detail popup */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${
                    selected.type === "match" ? "bg-[hsl(var(--kpi-amber)/0.15)]" : "bg-primary/10"
                  }`}>
                    {selected.type === "match" ? <Trophy className="w-5 h-5 text-[hsl(var(--kpi-amber))]" /> : <Dumbbell className="w-5 h-5 text-primary" />}
                  </div>
                  <div className="text-left">
                    <DialogTitle>{selected.title}</DialogTitle>
                    <DialogDescription>
                      {selected.type === "match" ? "Partido" : "Entrenamiento"} · {selected.category}
                      {selected.group ? ` ${selected.group}` : ""}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="p-3 rounded-lg border">
                    <p className="text-xs text-muted-foreground flex items-center gap-1"><CalendarDays className="w-3 h-3" /> Fecha</p>
                    <p className="font-medium mt-1">{selected.dateLabel} • {selected.time}</p>
                  </div>
                  <div className="p-3 rounded-lg border">
                    <p className="text-xs text-muted-foreground flex items-center gap-1"><MapPin className="w-3 h-3" /> Lugar</p>
                    <p className="font-medium mt-1">{selected.location}</p>
                  </div>
                  <div className="p-3 rounded-lg border col-span-2">
                    <p className="text-xs text-muted-foreground flex items-center gap-1"><Users className="w-3 h-3" /> Responsable</p>
                    <p className="font-medium mt-1">{selected.coach}</p>
                  </div>
                </div>
                {selected.notes && (
                  <div className="p-3 rounded-lg bg-muted/40 text-sm text-muted-foreground">{selected.notes}</div>
                )}
                {selected.type === "match" && (
                  <div className="p-3 rounded-lg border space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <UserCheck className="w-3 h-3" /> Convocatoria
                        {detailCallUp?.has_call_up && (
                          <span className="ml-1 font-semibold text-foreground">
                            {detailCallUp.selected_count} de {detailCallUp.players.length}
                          </span>
                        )}
                      </p>
                      {detailCallUp && detailCallUp.can_edit !== false && !editingCallUp && detailCallUp.players.length > 0 && (
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs gap-1" onClick={startEditCallUp}>
                          <Pencil className="w-3 h-3" /> {detailCallUp.has_call_up ? "Editar" : "Convocar"}
                        </Button>
                      )}
                    </div>
                    {detailCallUpLoading ? (
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <Loader2 className="w-3 h-3 animate-spin" /> Cargando convocatoria...
                      </p>
                    ) : detailCallUpError ? (
                      <p className="text-xs text-destructive">
                        No se pudo cargar la convocatoria.{" "}
                        <button type="button" className="underline" onClick={() => loadDetailCallUp(selected.id)}>Reintentar</button>
                      </p>
                    ) : !detailCallUp ? null : editingCallUp ? (
                      <div className="space-y-2">
                        <MatchCallUpPicker
                          players={detailCallUp.players}
                          loading={false}
                          error={false}
                          onRetry={() => loadDetailCallUp(selected.id)}
                          selected={editConvocados}
                          onChange={setEditConvocados}
                          lockedIn={new Set(detailCallUp.players.filter((p) => p.selected).map((p) => p.player_id))}
                        />
                        <div className="flex gap-2">
                          <Button size="sm" className="flex-1" onClick={saveCallUp} disabled={savingCallUp}>
                            {savingCallUp ? "Guardando..." : "Guardar convocatoria"}
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setEditingCallUp(false)} disabled={savingCallUp}>
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    ) : !detailCallUp.has_call_up ? (
                      isCallUpPending(selected) ? (
                        <div className="space-y-1.5">
                          <CallUpPendingBadge />
                          <p className="text-xs text-muted-foreground">
                            {detailCallUp.players.length === 0
                              ? "La categoría no tiene deportistas confirmados para convocar."
                              : detailCallUp.can_edit === false
                                ? "Aún no se han seleccionado los deportistas."
                                : 'Toca "Convocar" para seleccionar a los deportistas.'}
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">Este partido no tiene convocatoria.</p>
                      )
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {detailCallUp.players.filter((p) => p.selected).map((p) => (
                          <Badge key={p.player_id} variant="outline" className="text-xs font-normal">{p.full_name}</Badge>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {selected.canTakeAttendance && (
                    <Button size="sm" className="gap-2 flex-1" asChild>
                      <Link to={`/attendance?session=${selected.id}`}><ClipboardCheck className="w-4 h-4" /> Pasar asistencia</Link>
                    </Button>
                  )}
                  <Button size="sm" variant="outline" className="gap-2" onClick={() => toast.info("Edición de evento próximamente")}>
                    <Pencil className="w-4 h-4" /> Editar
                  </Button>
                  {selected.canDelete && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button size="sm" variant="destructive" className="gap-2">
                          <Trash2 className="w-4 h-4" /> Eliminar
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            {selected.type === "match" ? "¿Eliminar y cancelar este partido?" : "¿Eliminar este evento?"}
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            {selected.type === "match"
                              ? `"${selected.title}" se quitará del calendario. Los deportistas convocados de la categoría recibirán una notificación de "Partido cancelado".`
                              : `"${selected.title}" se quitará del calendario.`}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Volver</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => removeEvent(selected)}
                          >
                            {selected.type === "match" ? "Eliminar y avisar" : "Eliminar"}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
