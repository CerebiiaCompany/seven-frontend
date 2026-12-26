import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  Trophy, Calendar, MessageSquare, Bell, CreditCard,
  Star, Target, Activity, ChevronRight, CheckCircle2, Clock, Plus, Trash2, Loader2, MapPin,
  AlertTriangle, ExternalLink, UserCheck, UserX, GraduationCap
} from "lucide-react";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { BirthdayCelebration, BirthdayChip } from "@/components/BirthdayCelebration";
import { MyEvolution } from "@/components/player/MyEvolution";
import { MyObservations } from "@/components/player/MyObservations";
import { MyPsychologicalEvaluation } from "@/components/PsychologicalTests";
import { NotificationItem, NotificationsDialog, UnreadBadge } from "@/components/Notifications";
import { useNotifications, type NotificationDto } from "@/hooks/use-notifications";
import { getBirthdayInfo, isBirthdayDevForced, markCelebrationSeen, wasCelebrationSeen } from "@/lib/birthday";

interface PlayerProfile {
  full_name: string;
  birth_date: string | null;
  status: "pending" | "confirmed" | "rejected";
  category: { id: string; name: string } | null;
  group: { id: string; name: string } | null;
  position: string;
}

interface TrainingEvent {
  id: string;
  title: string;
  event_type: "training" | "match" | "evaluation" | "meeting";
  scheduled_at: string;
  location: string;
  venue_maps_url: string | null;
  category: string | null;
  group: string | null;
  coach_name: string | null;
  status: "scheduled" | "completed" | "cancelled";
  notes: string;
  /** Solo partidos con convocatoria: estado del propio deportista. */
  my_call_up?: "convocado" | "no_convocado" | null;
  /** Partido al que el club todavía no le hizo la convocatoria. */
  call_up_pending?: boolean;
}

const CALL_UP_UI = {
  convocado: { label: "Convocado", className: "bg-primary/15 text-primary border-0", icon: UserCheck },
  no_convocado: { label: "No convocado", className: "bg-muted text-muted-foreground border-0", icon: UserX },
} as const;

const EVENT_TYPE_LABELS: Record<TrainingEvent["event_type"], string> = {
  training: "Entrenamiento",
  match: "Partido",
  evaluation: "Evaluación",
  meeting: "Reunión",
};

const EVENT_STATUS_LABELS: Record<TrainingEvent["status"], string> = {
  scheduled: "Programado",
  completed: "Completado",
  cancelled: "Cancelado",
};

const MONTH_ABBR = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

function eventDayMonth(iso: string) {
  const d = new Date(iso);
  return { day: String(d.getDate()).padStart(2, "0"), month: MONTH_ABBR[d.getMonth()] };
}

function eventTime(iso: string) {
  return new Date(iso).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function eventFullDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
}

type Goal = { label: string; current: number; total: number };

type PaymentState = "al_dia" | "pendiente" | "atrasado" | "por_activar";

/** Respuesta de GET /payments/me/status/ (reglas calculadas en el backend) */
interface PaymentStatusDto {
  state: PaymentState;
  /** Por qué está inactivo; vacío si está activo */
  reason: string;
  currency: string;
  monthly_fee_in_cents: number;
  amount_due_in_cents: number;
  due_window_days: number;
  due_periods: { period: string; due_date: string; overdue: boolean }[];
  next_due: { period: string; due_date: string } | null;
  last_payment: {
    id: string; concept: string; period: string; amount_in_cents: number; paid_at: string | null;
    method?: PaymentMethod;
  } | null;
  pending_enrollment?: PendingCharge | null;
  pending_custom?: PendingCharge[];
}

/**
 * Cobro por pagar; `in_progress` = Wompi aún no lo confirma. `id` es null en una
 * matrícula que ya toca y el club no ha enviado: el cobro se crea al pagarla.
 */
interface PendingCharge {
  id: string | null; concept: string; period: string; amount_in_cents: number;
  status: OwnPaymentDto["status"]; in_progress: boolean;
}

type PaymentMethod = "wompi" | "cash" | "transfer";

const METHOD_LABEL: Record<PaymentMethod, string> = { wompi: "Pago en línea", cash: "Efectivo", transfer: "Transferencia" };

/** Cobro propio (GET /payments/me/) para el historial */
interface OwnPaymentDto {
  id: string;
  concept: string;
  period: string;
  amount_in_cents: number;
  status: "pending" | "approved" | "declined" | "voided" | "error";
  status_display: string;
  paid_at: string | null;
  method?: PaymentMethod;
  recorded_by?: { id: string; full_name: string } | null;
  created_at: string;
}

const moneyFromCents = (cents: number) => `$${Math.round(cents / 100).toLocaleString("es-CO")}`;

function paymentDate(value: string) {
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return d.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
}

function periodName(period: string) {
  const [year, month] = period.split("-").map(Number);
  if (!month) return period;
  return new Date(year, month - 1, 1).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
}

const PAYMENT_STATE_UI: Record<PaymentState, { label: string; box: string; text: string; icon: typeof CheckCircle2 }> = {
  al_dia: { label: "Al día", box: "bg-primary/10 border-primary/20", text: "text-primary", icon: CheckCircle2 },
  pendiente: { label: "Pago pendiente", box: "bg-[hsl(var(--kpi-amber))]/10 border-[hsl(var(--kpi-amber))]/30", text: "text-[hsl(var(--kpi-amber))]", icon: Clock },
  por_activar: { label: "Por activar", box: "bg-[hsl(var(--kpi-amber))]/10 border-[hsl(var(--kpi-amber))]/30", text: "text-[hsl(var(--kpi-amber))]", icon: Clock },
  atrasado: { label: "Atrasado", box: "bg-destructive/10 border-destructive/30", text: "text-destructive", icon: AlertTriangle },
};

interface PlayerMatchStat {
  id: string;
  event_title: string;
  scheduled_at: string;
  location: string;
  venue_maps_url: string | null;
  score_for: number;
  score_against: number;
  goals: number;
  assists: number;
  rating: string;
}

/** Resumen real de asistencia del propio deportista (`/training-sessions/my-attendance/`). */
interface MyAttendanceDto {
  sessions_recorded: number;
  attended: number;
  attendance_rate: number | null;
}

interface TrainingCommentDto {
  id: string;
  training_session_id: string;
  event_title: string;
  scheduled_at: string;
  coach_name: string | null;
  rating: number;
  text: string;
  created_at: string;
}

const initialGoals: Goal[] = [
  { label: "Goles", current: 4, total: 5 },
  { label: "Entrenamientos", current: 12, total: 14 },
  { label: "Pases completados", current: 87, total: 100 },
];

/** Lo que se muestra como pendiente en "Estado de pago": las mensualidades juntas y cada cobro aparte. */
interface PendingItem {
  key: string;
  type: "Mensualidad" | "Matrícula" | "Personalizado";
  concept: string;
  amount: number;
  note: string;
  alert: boolean;
  /** Tarjeta donde se paga; las mensualidades se pagan en "Estado de pago". */
  cardId?: string;
}

const chargeItem = (type: PendingItem["type"], charge: PendingCharge): PendingItem => ({
  key: chargeCardId(charge.id),
  type,
  concept: charge.concept,
  amount: charge.amount_in_cents,
  note: charge.in_progress ? "En proceso: aún no se ha confirmado"
    : charge.status === "pending" ? "Por pagar" : "El pago no fue aprobado",
  alert: charge.status !== "pending",
  cardId: chargeCardId(charge.id),
});

const pendingItems = (status: PaymentStatusDto): PendingItem[] => {
  const [firstDue] = status.due_periods;
  const months = status.due_periods.length;
  return [
    ...(status.pending_enrollment ? [chargeItem("Matrícula", status.pending_enrollment)] : []),
    ...(firstDue ? [{
      key: "monthly",
      type: "Mensualidad" as const,
      concept: months > 1 ? `${months} mensualidades` : `Mensualidad de ${periodName(firstDue.period)}`,
      amount: status.amount_due_in_cents,
      note: `${firstDue.overdue ? "Venció" : "Vence"} el ${paymentDate(firstDue.due_date)}`,
      alert: firstDue.overdue,
    }] : []),
    ...(status.pending_custom ?? []).map((charge) => chargeItem("Personalizado", charge)),
  ];
};

const chargeCardId = (paymentId?: string | null) => `cobro-${paymentId}`;

function PendingChargeCard({ charge, icon: Icon, hint, paying, disabled, onPay }: {
  charge: PendingCharge;
  icon: typeof CreditCard;
  /** Inicio de "… en línea, o en efectivo o por transferencia con el club." */
  hint: string;
  paying: boolean;
  disabled: boolean;
  onPay: () => void;
}) {
  return (
    <Card
      id={chargeCardId(charge.id)}
      className="p-5 border-[hsl(var(--kpi-amber))]/40 bg-[hsl(var(--kpi-amber))]/10 flex flex-col sm:flex-row sm:items-center gap-4"
    >
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <Icon className="w-6 h-6 shrink-0 text-[hsl(var(--kpi-amber))]" />
        <div className="min-w-0">
          <p className="font-semibold break-words">{charge.concept} · Pendiente de pago</p>
          <p className="text-2xl font-display font-bold">{moneyFromCents(charge.amount_in_cents)}</p>
          <p className={cn("text-xs", charge.status === "pending" ? "text-muted-foreground" : "text-destructive")}>
            {charge.in_progress
              ? "Pago en proceso: aún no se ha confirmado."
              : charge.status === "pending"
                ? `${hint} en línea, o en efectivo o por transferencia con el club.`
                : "El pago no fue aprobado. Puedes intentarlo de nuevo o pagar con el club."}
          </p>
        </div>
      </div>
      {!charge.in_progress && (
        <Button className="gap-2" onClick={onPay} disabled={disabled}>
          {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
          Pagar
        </Button>
      )}
    </Card>
  );
}

export default function Family() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState(false);
  const [photoZoomOpen, setPhotoZoomOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setProfileLoading(true);
    api.get<PlayerProfile>("/players/me/")
      .then(({ data }) => { if (!cancelled) setProfile(data); })
      .catch((error) => {
        if (cancelled) return;
        // 404 = la cuenta no tiene perfil de deportista (ej. cuenta de
        // padre/tutor sin ficha propia todavía): no es un error a mostrar.
        if (!(isAxiosError(error) && error.response?.status === 404)) {
          setProfileError(true);
        }
      })
      .finally(() => { if (!cancelled) setProfileLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // ---- cumpleaños: celebración automática una vez al día (hora de Bogotá) ----
  const birthday = useMemo(() => getBirthdayInfo(profile?.birth_date), [profile?.birth_date]);
  const [celebrationOpen, setCelebrationOpen] = useState(false);
  const closeCelebration = useCallback(() => setCelebrationOpen(false), []);

  useEffect(() => {
    if (!profile || !birthday.isBirthday) return;
    // La simulación de desarrollo (?birthday=1) siempre abre y no marca el día como visto.
    if (isBirthdayDevForced()) {
      setCelebrationOpen(true);
      return;
    }
    if (wasCelebrationSeen(birthday.todayKey)) return;
    markCelebrationSeen(birthday.todayKey);
    setCelebrationOpen(true);
  }, [profile, birthday.isBirthday, birthday.todayKey]);

  // ---- estado de pago real (backend) ----
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatusDto | null>(null);
  const [paymentStatusLoading, setPaymentStatusLoading] = useState(true);
  const [paymentStatusError, setPaymentStatusError] = useState(false);
  /** Lo que se está pagando: "monthly", "enrollment" o el id del cobro */
  const [paying, setPaying] = useState<string | null>(null);
  const pendingEnrollment = paymentStatus?.pending_enrollment;
  const pendingCustom = paymentStatus?.pending_custom ?? [];
  const pendingEnrollmentIdRef = useRef<string | null>();
  pendingEnrollmentIdRef.current = pendingEnrollment?.id;
  const paymentCardRef = useRef<HTMLDivElement>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<OwnPaymentDto[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  /** Resultado de la verificación en Wompi al volver del checkout */
  const [wompiReturn, setWompiReturn] = useState<"verifying" | "pending" | "failed" | null>(null);

  const loadPaymentStatus = useCallback(() => {
    setPaymentStatusError(false);
    return api.get<PaymentStatusDto>("/payments/me/status/")
      .then(({ data }) => setPaymentStatus(data))
      .catch((error) => {
        // 404 = cuenta sin perfil de deportista: no hay estado de pago que mostrar
        if (isAxiosError(error) && error.response?.status === 404) setPaymentStatus(null);
        else setPaymentStatusError(true);
      })
      .finally(() => setPaymentStatusLoading(false));
  }, []);

  useEffect(() => {
    loadPaymentStatus();
    // Wompi vuelve a /family?id=<transacción>: el backend consulta la
    // transacción en Wompi (no se confía en la URL) y, si está aprobada,
    // marca el cobro como pagado. Luego refrescamos el estado.
    const params = new URLSearchParams(window.location.search);
    const transactionId = params.get("id");
    if (transactionId) {
      window.history.replaceState(null, "", window.location.pathname);
      setWompiReturn("verifying");
      api.post<{ status: OwnPaymentDto["status"] }>("/payments/me/verify/", { transaction_id: transactionId })
        .then(({ data }) => {
          if (data.status === "approved") {
            setWompiReturn(null);
            toast({ title: "¡Pago aprobado!", description: "Tu pago quedó registrado." });
          } else if (data.status === "pending") {
            setWompiReturn("pending");
            toast({ title: "Pago en proceso", description: "Aún no se confirma la transacción." });
          } else {
            setWompiReturn("failed");
            toast({ title: "El pago no fue aprobado", description: "Puedes intentarlo de nuevo.", variant: "destructive" });
          }
        })
        .catch((error) => {
          setWompiReturn("pending");
          const message = isAxiosError(error) && error.response?.data?.error?.message;
          toast({ title: "No pudimos verificar el pago", description: message || "Lo confirmaremos en unos momentos.", variant: "destructive" });
        })
        .finally(() => loadPaymentStatus());
    }
    // El checkout se abre en otra pestaña: al volver a esta (o al enfocar la
    // ventana) refrescamos el estado, p. ej. tras un pago registrado en la sede.
    const onVisible = () => { if (document.visibilityState === "visible") loadPaymentStatus(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [loadPaymentStatus]);

  const pay = async (what: string, checkoutUrl: string, body?: { payment_id: string }) => {
    // Abrimos la pestaña antes del await para que el navegador no la bloquee.
    const tab = window.open("", "_blank");
    setPaying(what);
    try {
      const { data } = await api.post<{ checkout_url: string }>(checkoutUrl, body);
      if (tab) {
        tab.location.href = data.checkout_url;
        toast({ title: "Se abrió el pago en una nueva pestaña", description: "El pago se confirma automáticamente." });
      } else {
        window.location.href = data.checkout_url;
      }
    } catch (error) {
      tab?.close();
      const message = isAxiosError(error) && error.response?.data?.error?.message;
      toast({ title: "No se pudo iniciar el pago", description: message || "Inténtalo de nuevo más tarde.", variant: "destructive" });
      loadPaymentStatus();
    } finally {
      setPaying(null);
    }
  };

  const openHistory = () => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    api.get<OwnPaymentDto[]>("/payments/me/")
      .then(({ data }) => setHistory(data))
      .catch(() => setHistory([]))
      .finally(() => setHistoryLoading(false));
  };

  const [events, setEvents] = useState<TrainingEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<TrainingEvent | null>(null);

  // Solo tiene sentido pedir eventos una vez el jugador tiene categoría y
  // grupo asignados (los eventos se filtran por esos dos en el backend).
  const hasCategory = !!profile?.category;
  const hasGroup = !!profile?.group;

  useEffect(() => {
    if (!hasCategory || !hasGroup) return;
    let cancelled = false;
    setEventsLoading(true);
    setEventsError(false);
    api.get<TrainingEvent[]>("/training-sessions/me/")
      .then(({ data }) => { if (!cancelled) setEvents(data); })
      .catch(() => { if (!cancelled) setEventsError(true); })
      .finally(() => { if (!cancelled) setEventsLoading(false); });
    return () => { cancelled = true; };
  }, [hasCategory, hasGroup]);

  // ---- notificaciones in-app (backend) ----
  const notificationState = useNotifications();
  const {
    notifications, unreadCount, loading: notificationsLoading, error: notificationsError,
    reload: loadNotifications, markRead: markNotificationRead,
  } = notificationState;
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [tab, setTab] = useState("progress");
  const tabsRef = useRef<HTMLDivElement>(null);
  const [observationsKey, setObservationsKey] = useState(0);

  const openNotification = (n: NotificationDto) => {
    markNotificationRead(n);
    // Un partido cancelado ya no está en el calendario: solo se marca como leída.
    if (n.kind === "match_cancelled") return;
    if (n.kind === "payment_received") {
      loadPaymentStatus();
      return;
    }
    if (n.kind === "payment_due") {
      setNotificationsOpen(false);
      // Tras refrescar: a la tarjeta de ese cobro (la matrícula puede tener ya otro
      // cobro del mismo año) o, si ya se pagó, al estado de pago.
      loadPaymentStatus().then(() => setTimeout(() => {
        const card = document.getElementById(chargeCardId(n.data.payment_id))
          ?? (n.data.period ? document.getElementById(chargeCardId(pendingEnrollmentIdRef.current)) : null)
          ?? paymentCardRef.current;
        card?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 100));
      return;
    }
    if (n.kind === "observation_shared") {
      setNotificationsOpen(false);
      setTab("comments");
      // Remonta la lista: la observación pudo compartirse después de abrir la página.
      setObservationsKey((key) => key + 1);
      setTimeout(() => tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
      return;
    }
    const event = n.training_session_id ? events.find((e) => e.id === n.training_session_id) : undefined;
    if (event) {
      setNotificationsOpen(false);
      setSelectedEvent(event);
    }
  };

  const [goals, setGoals] = useState<Goal[]>(initialGoals);

  const [goalOpen, setGoalOpen] = useState(false);
  const [newGoal, setNewGoal] = useState({ label: "", current: "0", total: "" });

  const [matchStats, setMatchStats] = useState<PlayerMatchStat[]>([]);
  const [matchStatsLoading, setMatchStatsLoading] = useState(true);
  const [selectedMatchStat, setSelectedMatchStat] = useState<PlayerMatchStat | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.get<PlayerMatchStat[]>("/player-match-stats/")
      .then(({ data }) => { if (!cancelled) setMatchStats(data); })
      .catch(() => { /* sin historial todavía o sin perfil de deportista: no es un error a mostrar */ })
      .finally(() => { if (!cancelled) setMatchStatsLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // Temporada = año calendario en curso (el modelo no tiene un concepto de
  // temporada): goles y asistencias salen del historial que el propio
  // deportista registra en "Partidos", filtrado por la fecha del partido.
  const seasonYear = new Date().getFullYear();
  const seasonMatchStats = matchStats.filter((m) => new Date(m.scheduled_at).getFullYear() === seasonYear);
  const seasonGoals = seasonMatchStats.reduce((sum, m) => sum + m.goals, 0);
  const seasonAssists = seasonMatchStats.reduce((sum, m) => sum + m.assists, 0);

  const [myAttendance, setMyAttendance] = useState<MyAttendanceDto | null>(null);
  const [myAttendanceLoading, setMyAttendanceLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api.get<MyAttendanceDto>("/training-sessions/my-attendance/")
      .then(({ data }) => { if (!cancelled) setMyAttendance(data); })
      .catch(() => { /* sin perfil de deportista: se muestra "Sin registros" */ })
      .finally(() => { if (!cancelled) setMyAttendanceLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const [trainingComments, setTrainingComments] = useState<TrainingCommentDto[]>([]);
  const [trainingCommentsLoading, setTrainingCommentsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api.get<TrainingCommentDto[]>("/training-comments/")
      .then(({ data }) => { if (!cancelled) setTrainingComments(data); })
      .catch(() => { /* sin comentarios todavía o sin perfil de deportista: no es un error a mostrar */ })
      .finally(() => { if (!cancelled) setTrainingCommentsLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const [matchOpen, setMatchOpen] = useState(false);
  const [availableMatches, setAvailableMatches] = useState<TrainingEvent[]>([]);
  const [availableMatchesLoading, setAvailableMatchesLoading] = useState(false);
  const [savingMatch, setSavingMatch] = useState(false);
  const [newMatch, setNewMatch] = useState({
    training_session_id: "", scoreFor: "", scoreAgainst: "", goals: "0", assists: "0", rating: "7.0",
  });

  const openMatchDialog = () => {
    setMatchOpen(true);
    setAvailableMatchesLoading(true);
    api.get<TrainingEvent[]>("/training-sessions/my-matches/")
      .then(({ data }) => setAvailableMatches(data))
      .catch(() => setAvailableMatches([]))
      .finally(() => setAvailableMatchesLoading(false));
  };

  const selectedMatch = availableMatches.find((e) => e.id === newMatch.training_session_id) || null;

  const handleAddGoal = () => {
    if (!newGoal.label.trim() || !newGoal.total) {
      toast({ title: "Campos incompletos", description: "Indica un nombre y meta.", variant: "destructive" });
      return;
    }
    setGoals([...goals, {
      label: newGoal.label.trim(),
      current: Number(newGoal.current) || 0,
      total: Number(newGoal.total),
    }]);
    setNewGoal({ label: "", current: "0", total: "" });
    setGoalOpen(false);
    toast({ title: "Objetivo añadido", description: `"${newGoal.label}" registrado.` });
  };

  const handleRemoveGoal = (idx: number) => {
    setGoals(goals.filter((_, i) => i !== idx));
  };

  const resetMatchForm = () => {
    setNewMatch({ training_session_id: "", scoreFor: "", scoreAgainst: "", goals: "0", assists: "0", rating: "7.0" });
  };

  const handleAddMatch = async () => {
    if (!newMatch.training_session_id || !newMatch.scoreFor || !newMatch.scoreAgainst) {
      toast({ title: "Campos incompletos", description: "Selecciona el partido y completa el marcador.", variant: "destructive" });
      return;
    }
    if ((Number(newMatch.goals) || 0) > Number(newMatch.scoreFor)) {
      toast({
        title: "Goles inválidos",
        description: `No puedes anotar más goles de los que hizo tu equipo (${newMatch.scoreFor}).`,
        variant: "destructive",
      });
      return;
    }
    setSavingMatch(true);
    try {
      const { data } = await api.post<PlayerMatchStat>("/player-match-stats/", {
        training_session_id: newMatch.training_session_id,
        score_for: Number(newMatch.scoreFor),
        score_against: Number(newMatch.scoreAgainst),
        goals: Number(newMatch.goals) || 0,
        assists: Number(newMatch.assists) || 0,
        rating: newMatch.rating,
      });
      setMatchStats((prev) => [data, ...prev]);
      setAvailableMatches((prev) => prev.filter((e) => e.id !== newMatch.training_session_id));
      resetMatchForm();
      setMatchOpen(false);
      toast({ title: "Partido registrado", description: data.event_title });
    } catch (error) {
      const detail = isAxiosError(error)
        ? (error.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : null;
      toast({ title: detail || "No se pudo registrar el partido", variant: "destructive" });
    } finally {
      setSavingMatch(false);
    }
  };

  const [commentOpen, setCommentOpen] = useState(false);
  const [availableTrainings, setAvailableTrainings] = useState<TrainingEvent[]>([]);
  const [availableTrainingsLoading, setAvailableTrainingsLoading] = useState(false);
  const [savingComment, setSavingComment] = useState(false);
  const [newComment, setNewComment] = useState({ training_session_id: "", rating: 0, text: "" });

  const openCommentDialog = () => {
    setCommentOpen(true);
    setAvailableTrainingsLoading(true);
    api.get<TrainingEvent[]>("/training-sessions/my-trainings/")
      .then(({ data }) => setAvailableTrainings(data))
      .catch(() => setAvailableTrainings([]))
      .finally(() => setAvailableTrainingsLoading(false));
  };

  const selectedTraining = availableTrainings.find((e) => e.id === newComment.training_session_id) || null;

  const resetCommentForm = () => {
    setNewComment({ training_session_id: "", rating: 0, text: "" });
  };

  const handleAddComment = async () => {
    if (!newComment.training_session_id) {
      toast({ title: "Selecciona un entrenamiento", variant: "destructive" });
      return;
    }
    if (newComment.rating < 1) {
      toast({ title: "Selecciona una calificación de 1 a 5 estrellas", variant: "destructive" });
      return;
    }
    if (!newComment.text.trim()) {
      toast({ title: "Escribe un comentario", variant: "destructive" });
      return;
    }
    setSavingComment(true);
    try {
      const { data } = await api.post<TrainingCommentDto>("/training-comments/", {
        training_session_id: newComment.training_session_id,
        rating: newComment.rating,
        text: newComment.text.trim(),
      });
      setTrainingComments((prev) => [data, ...prev]);
      setAvailableTrainings((prev) => prev.filter((e) => e.id !== newComment.training_session_id));
      resetCommentForm();
      setCommentOpen(false);
      toast({ title: "Comentario registrado", description: data.event_title });
    } catch (error) {
      const detail = isAxiosError(error)
        ? (error.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : null;
      toast({ title: detail || "No se pudo registrar el comentario", variant: "destructive" });
    } finally {
      setSavingComment(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold">Bienvenido, {user?.full_name || "Futbolista"}</h1>
          </div>
          <Button variant="outline" className="gap-2 relative self-start sm:self-auto" onClick={() => setNotificationsOpen(true)}>
            <Bell className="w-4 h-4" />
            Notificaciones
            <UnreadBadge count={unreadCount} />
          </Button>
        </div>

        {/* Player Hero Card */}
        <Card className="p-6 bg-gradient-to-br from-primary/10 via-card to-card border-primary/20">
          {profileLoading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Cargando datos del deportista...
            </div>
          ) : profileError ? (
            <p className="text-sm text-muted-foreground text-center py-6">No se pudieron cargar los datos del deportista.</p>
          ) : !profile ? (
            <p className="text-sm text-muted-foreground text-center py-6">Esta cuenta no tiene un perfil de deportista asociado.</p>
          ) : (
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-6 min-w-0">
              <Avatar
                className={cn("w-20 h-20 border-4 border-primary/20 shrink-0", user?.photo && "cursor-pointer")}
                onClick={() => user?.photo && setPhotoZoomOpen(true)}
              >
                {user?.photo && <AvatarImage src={user.photo} alt={profile.full_name} className="object-cover" />}
                <AvatarFallback className="bg-primary/20 text-primary text-2xl font-bold">
                  {profile.full_name.split(" ").filter(Boolean).slice(0, 2).map((n) => n[0]).join("").toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 className="text-2xl font-display font-bold break-words min-w-0">{profile.full_name}</h2>
                  {birthday.isBirthday && <BirthdayChip onClick={() => setCelebrationOpen(true)} />}
                  {profile.category ? (
                    <Badge className="bg-primary/15 text-primary border-0">{profile.category.name}</Badge>
                  ) : (
                    <Badge variant="outline" className="text-muted-foreground">Aún no tiene categoría asignada</Badge>
                  )}
                  {profile.group && <Badge variant="outline">Grupo {profile.group.name}</Badge>}
                  {profile.position && <Badge variant="outline">{profile.position}</Badge>}
                </div>
                <p className="text-sm text-muted-foreground mt-1">
                  {profile.status === "pending"
                    ? "Inscripción pendiente de revisión por un administrador o entrenador"
                    : profile.status === "rejected"
                      ? "Inscripción rechazada"
                      : "Deportista confirmado"}
                </p>
                <div className="grid grid-cols-[auto_auto_auto] sm:flex gap-x-3 sm:gap-x-6 mt-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Goles temporada</p>
                    {matchStatsLoading ? (
                      <Loader2 className="w-5 h-5 my-1 animate-spin text-muted-foreground" aria-label="Cargando goles" />
                    ) : (
                      <p className="text-xl font-bold">{seasonGoals}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Asistencias</p>
                    {matchStatsLoading ? (
                      <Loader2 className="w-5 h-5 my-1 animate-spin text-muted-foreground" aria-label="Cargando asistencias" />
                    ) : (
                      <p className="text-xl font-bold">{seasonAssists}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Asistencia</p>
                    {myAttendanceLoading ? (
                      <Loader2 className="w-5 h-5 my-1 animate-spin text-muted-foreground" aria-label="Cargando asistencia" />
                    ) : myAttendance?.attendance_rate != null ? (
                      <p
                        className="text-xl font-bold"
                        title={`${myAttendance.attended} de ${myAttendance.sessions_recorded} sesiones con registro`}
                      >
                        {myAttendance.attendance_rate}%
                      </p>
                    ) : (
                      <p className="text-xl font-bold text-muted-foreground" title="Sin registros de asistencia">
                        —<span className="ml-1 text-[11px] font-normal">Sin registros</span>
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </Card>

        {/* Matrícula y cobros personalizados por pagar */}
        {pendingEnrollment && (
          <PendingChargeCard
            charge={pendingEnrollment} icon={GraduationCap} hint="Págala"
            paying={paying === "enrollment"} disabled={!!paying}
            onPay={() => pay("enrollment", "/payments/me/enrollment-checkout/")}
          />
        )}
        {pendingCustom.map((charge) => (
          <PendingChargeCard
            key={charge.id} charge={charge} icon={CreditCard} hint="Puedes pagarlo"
            paying={paying === charge.id} disabled={!!paying}
            onPay={() => pay(charge.id, "/payments/me/custom-checkout/", { payment_id: charge.id })}
          />
        ))}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Main column */}
          <div className="col-span-2 space-y-4">
            <Tabs ref={tabsRef} value={tab} onValueChange={setTab} className="scroll-mt-20">
              <TabsList>
                <TabsTrigger value="progress">Progreso</TabsTrigger>
                <TabsTrigger value="matches">Partidos</TabsTrigger>
                <TabsTrigger value="comments">Comentarios</TabsTrigger>
              </TabsList>

              <TabsContent value="progress" className="space-y-4">
                <MyEvolution />

                {/* Resultados psicológicos propios: confidenciales (solo el deportista y su psicólogo). */}
                <Card className="p-6">
                  <MyPsychologicalEvaluation />
                </Card>

                <Card className="p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-semibold flex items-center gap-2">
                      <Target className="w-4 h-4 text-primary" /> Objetivos del mes
                    </h3>
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setGoalOpen(true)}>
                      <Plus className="w-3.5 h-3.5" /> Registrar objetivo
                    </Button>
                  </div>
                  <div className="space-y-4">
                    {goals.length === 0 && (
                      <p className="text-sm text-muted-foreground text-center py-4">Aún no hay objetivos registrados.</p>
                    )}
                    {goals.map((g, idx) => (
                      <div key={idx} className="group">
                        <div className="flex justify-between items-center text-sm mb-1.5">
                          <span className="font-medium">{g.label}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground">{g.current} / {g.total}</span>
                            <button
                              onClick={() => handleRemoveGoal(idx)}
                              className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                              aria-label="Eliminar objetivo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <Progress value={Math.min((g.current / g.total) * 100, 100)} />
                      </div>
                    ))}
                  </div>
                </Card>
              </TabsContent>

              <TabsContent value="matches">
                <Card className="p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-semibold">Estadísticas por partido</h3>
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={openMatchDialog}>
                      <Plus className="w-3.5 h-3.5" /> Registrar partido
                    </Button>
                  </div>
                  {matchStatsLoading ? (
                    <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" /> Cargando historial...
                    </div>
                  ) : matchStats.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-6">Aún no has registrado ningún partido.</p>
                  ) : (
                    <div className="space-y-2">
                      {matchStats.map((m) => {
                        const { day, month } = eventDayMonth(m.scheduled_at);
                        const outcome = m.score_for > m.score_against ? "V" : m.score_for === m.score_against ? "E" : "D";
                        return (
                          <div
                            key={m.id}
                            onClick={() => setSelectedMatchStat(m)}
                            className="flex items-center gap-4 p-3 rounded-lg border hover:bg-muted/40 transition-colors cursor-pointer"
                          >
                            <div className="text-center w-14">
                              <p className="text-xs text-muted-foreground">{day} {month}</p>
                              <Badge variant={outcome === "V" ? "default" : "outline"} className="mt-1 text-xs">
                                {outcome} {m.score_for}-{m.score_against}
                              </Badge>
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-sm truncate">{m.event_title}</p>
                              <div className="flex gap-3 text-xs text-muted-foreground mt-0.5">
                                <span>⚽ {m.goals}</span>
                                <span>🅰️ {m.assists}</span>
                              </div>
                            </div>
                            <Badge className="bg-primary/15 text-primary border-0">⭐ {m.rating}</Badge>
                            <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              </TabsContent>

              <TabsContent value="comments" className="space-y-4">
                <MyObservations key={observationsKey} />
                <Card className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">Mis comentarios de entrenamiento</h3>
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={openCommentDialog}>
                      <Plus className="w-3.5 h-3.5" /> Registrar comentario
                    </Button>
                  </div>
                  {trainingCommentsLoading ? (
                    <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" /> Cargando comentarios...
                    </div>
                  ) : trainingComments.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-6">Aún no has registrado comentarios de entrenamiento.</p>
                  ) : (
                    trainingComments.map((c) => (
                      <div key={c.id} className="p-4 rounded-lg border bg-muted/30">
                        <div className="flex items-center justify-between mb-2 gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar className="w-7 h-7 flex-shrink-0">
                              <AvatarFallback className="text-xs bg-primary/15 text-primary font-semibold">
                                {(c.coach_name || "?").split(" ").filter(Boolean).slice(0, 2).map((n) => n[0]).join("")}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{c.coach_name || "Entrenador"}</p>
                              <p className="text-xs text-muted-foreground truncate">{c.event_title} · {eventFullDate(c.scheduled_at)}</p>
                            </div>
                          </div>
                          <div className="flex flex-shrink-0">
                            {Array.from({ length: c.rating }).map((_, j) => (
                              <Star key={j} className="w-3.5 h-3.5 fill-[hsl(var(--kpi-amber))] text-[hsl(var(--kpi-amber))]" />
                            ))}
                          </div>
                        </div>
                        <p className="text-sm text-foreground/80">{c.text}</p>
                      </div>
                    ))
                  )}
                </Card>
              </TabsContent>
            </Tabs>
          </div>

          {/* Sidebar column */}
          <div className="space-y-4">
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3 gap-2">
                <h3 className="font-semibold flex items-center gap-2">
                  <Bell className="w-4 h-4 text-primary" /> Notificaciones
                </h3>
                {notifications.length > 0 && (
                  <button type="button" className="text-xs text-primary hover:underline" onClick={() => setNotificationsOpen(true)}>
                    Ver todas
                  </button>
                )}
              </div>
              {notificationsLoading ? (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cargando notificaciones...
                </div>
              ) : notificationsError ? (
                <p className="text-xs text-muted-foreground py-4 text-center">
                  No se pudieron cargar las notificaciones.{" "}
                  <button type="button" className="underline" onClick={loadNotifications}>Reintentar</button>
                </p>
              ) : notifications.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">No tienes notificaciones por ahora.</p>
              ) : (
                <div className="space-y-1">{notifications.slice(0, 4).map((n) => (
                  <NotificationItem key={n.id} notification={n} onOpen={openNotification} />
                ))}</div>
              )}
            </Card>

            <Card ref={paymentCardRef} role="region" aria-label="Estado de pago" className="p-5">
              <h3 className="font-semibold mb-3 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-primary" /> Estado de pago
              </h3>
              {paymentStatusLoading ? (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cargando estado de pago...
                </div>
              ) : paymentStatusError ? (
                <p className="text-xs text-muted-foreground py-4 text-center">No se pudo cargar el estado de pago.</p>
              ) : !paymentStatus ? (
                <p className="text-xs text-muted-foreground py-4 text-center">Esta cuenta no tiene cobros asociados.</p>
              ) : (() => {
                const items = pendingItems(paymentStatus);
                // El backend solo mira lo que afecta a estar activo; aquí cuenta todo lo que falta por pagar.
                const state = paymentStatus.state === "al_dia" && items.length > 0 ? "pendiente" : paymentStatus.state;
                const ui = PAYMENT_STATE_UI[state];
                const StateIcon = ui.icon;
                return (
                  <>
                    <div className={cn("p-3 rounded-lg border", ui.box)}>
                      <div className="flex items-center gap-2 mb-1">
                        <StateIcon className={cn("w-4 h-4", ui.text)} />
                        <span className={cn("text-sm font-semibold", ui.text)}>{ui.label}</span>
                      </div>
                      {paymentStatus.reason && <p className="mb-1 text-xs">{paymentStatus.reason}</p>}
                      {items.length > 0 && (
                        <>
                          <ul className="mt-2 divide-y divide-border/60 border-y border-border/60">
                            {items.map((item) => (
                              <li key={item.key} className="flex items-start justify-between gap-3 py-2 text-xs">
                                <div className="min-w-0">
                                  <p className="text-[11px] text-muted-foreground">{item.type}</p>
                                  <p className="break-words font-medium">{item.concept}</p>
                                  <p className={item.alert ? "text-destructive" : "text-muted-foreground"}>{item.note}</p>
                                </div>
                                <div className="shrink-0 text-right">
                                  <p className="font-semibold">{moneyFromCents(item.amount)}</p>
                                  {item.cardId && (
                                    <Button
                                      variant="link" size="sm" className="h-8 px-0 text-xs"
                                      aria-label={`Ver cobro: ${item.concept}`}
                                      onClick={() => document.getElementById(item.cardId!)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                                    >
                                      Ver cobro
                                    </Button>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                          <p className="flex justify-between gap-3 py-2 text-sm font-semibold">
                            <span>Total por pagar</span>
                            <span>{moneyFromCents(items.reduce((sum, item) => sum + item.amount, 0))}</span>
                          </p>
                        </>
                      )}
                      {paymentStatus.next_due ? (
                        <p className="text-xs text-muted-foreground">
                          Próxima mensualidad: {paymentDate(paymentStatus.next_due.due_date)} • {moneyFromCents(paymentStatus.monthly_fee_in_cents)}
                        </p>
                      ) : items.length === 0 && (
                        <p className="text-xs text-muted-foreground">
                          {state === "al_dia" ? "No tienes pagos pendientes."
                            : state === "por_activar" ? "El club te asignará la fecha y los valores de pago."
                            : "El club debe definir el valor a pagar."}
                        </p>
                      )}
                      <p className="text-[11px] text-muted-foreground mt-1.5">
                        Último pago:{" "}
                        {paymentStatus.last_payment
                          ? `${paymentStatus.last_payment.paid_at ? paymentDate(paymentStatus.last_payment.paid_at) : "—"} • ${moneyFromCents(paymentStatus.last_payment.amount_in_cents)}${paymentStatus.last_payment.method ? ` • ${METHOD_LABEL[paymentStatus.last_payment.method]}` : ""}`
                          : "sin pagos registrados"}
                      </p>
                    </div>
                    {wompiReturn && state !== "al_dia" && (
                      <p
                        role="status"
                        className={cn(
                          "mt-2 text-xs flex items-center gap-1.5",
                          wompiReturn === "failed" ? "text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {wompiReturn === "verifying" ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          : wompiReturn === "failed" ? <AlertTriangle className="w-3.5 h-3.5" />
                          : <Clock className="w-3.5 h-3.5" />}
                        {wompiReturn === "verifying" ? "Verificando tu pago..."
                          : wompiReturn === "failed" ? "El pago no fue aprobado. Puedes intentarlo de nuevo."
                          : "Pago en proceso: aún no se ha confirmado."}
                      </p>
                    )}
                    {paymentStatus.amount_due_in_cents > 0 && (
                      <Button
                        className="w-full mt-3 gap-2"
                        size="sm"
                        variant={paymentStatus.state === "atrasado" ? "destructive" : "default"}
                        onClick={() => pay("monthly", "/payments/me/checkout/")}
                        disabled={!!paying}
                      >
                        {paying === "monthly" ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
                        {paymentStatus.due_periods.length > 1 ? "Pagar mensualidades" : "Pagar mensualidad"}
                      </Button>
                    )}
                  </>
                );
              })()}
              <Button className="w-full mt-2" size="sm" variant="outline" onClick={openHistory}>Ver historial</Button>
            </Card>

            <Card className="p-5">
              <h3 className="font-semibold mb-3 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-primary" /> Próximos eventos
              </h3>
              {!hasCategory ? (
                <p className="text-xs text-muted-foreground py-4 text-center">Aún no tiene categoría asignada.</p>
              ) : !hasGroup ? (
                <p className="text-xs text-muted-foreground py-4 text-center">
                  Esperando que le asignen un grupo dentro de {profile?.category?.name}.
                </p>
              ) : eventsLoading ? (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cargando eventos...
                </div>
              ) : eventsError ? (
                <p className="text-xs text-muted-foreground py-4 text-center">No se pudieron cargar los eventos.</p>
              ) : events.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">No hay eventos programados por ahora.</p>
              ) : (
                <div className="space-y-2">
                  {events.map((e) => {
                    const { day, month } = eventDayMonth(e.scheduled_at);
                    return (
                      <div
                        key={e.id}
                        onClick={() => setSelectedEvent(e)}
                        className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/50 transition-colors cursor-pointer"
                      >
                        <div className="w-11 h-11 rounded-lg bg-primary/10 flex flex-col items-center justify-center flex-shrink-0">
                          <span className="text-sm font-bold text-primary leading-none">{day}</span>
                          <span className="text-[9px] text-primary uppercase">{month}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium truncate">{e.title}</p>
                          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" /> {eventTime(e.scheduled_at)}
                            {e.my_call_up && (
                              <span className={cn(
                                "ml-1 font-medium",
                                e.my_call_up === "convocado" ? "text-primary" : "text-muted-foreground",
                              )}>
                                · {CALL_UP_UI[e.my_call_up].label}
                              </span>
                            )}
                            {!e.my_call_up && e.call_up_pending && (
                              <span className="ml-1 font-medium">· Convocatoria pendiente</span>
                            )}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-muted-foreground" />
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>

      {/* Notifications Dialog */}
      <NotificationsDialog
        open={notificationsOpen}
        onOpenChange={setNotificationsOpen}
        state={notificationState}
        onOpen={openNotification}
      />

      {/* Payment history Dialog */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Historial de pagos</DialogTitle>
            <DialogDescription>Cobros registrados para el deportista.</DialogDescription>
          </DialogHeader>
          {historyLoading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Cargando historial...
            </div>
          ) : history.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Aún no hay pagos registrados.</p>
          ) : (
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {history.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 p-3 rounded-lg border text-sm">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{p.concept}</p>
                    <p className="text-xs text-muted-foreground">
                      {paymentDate(p.paid_at || p.created_at)}
                      {p.method && ` • ${METHOD_LABEL[p.method]}`}
                      {p.recorded_by && ` • Registrado por ${p.recorded_by.full_name}`}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="font-semibold">{moneyFromCents(p.amount_in_cents)}</p>
                    <Badge
                      variant={p.status === "approved" ? "default" : p.status === "declined" || p.status === "error" ? "destructive" : "outline"}
                      className="text-[10px] capitalize"
                    >
                      {p.status_display}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Goal Dialog */}
      <Dialog open={goalOpen} onOpenChange={setGoalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar objetivo del mes</DialogTitle>
            <DialogDescription>Define un objetivo medible y su meta para el mes.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="goal-label">Objetivo</Label>
              <Input
                id="goal-label"
                placeholder="Ej. Tiros al arco"
                value={newGoal.label}
                onChange={(e) => setNewGoal({ ...newGoal, label: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="goal-current">Actual</Label>
                <Input
                  id="goal-current"
                  type="number"
                  min="0"
                  value={newGoal.current}
                  onChange={(e) => setNewGoal({ ...newGoal, current: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="goal-total">Meta</Label>
                <Input
                  id="goal-total"
                  type="number"
                  min="1"
                  placeholder="10"
                  value={newGoal.total}
                  onChange={(e) => setNewGoal({ ...newGoal, total: e.target.value })}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGoalOpen(false)}>Cancelar</Button>
            <Button onClick={handleAddGoal}>Guardar objetivo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Match Dialog */}
      <Dialog open={matchOpen} onOpenChange={(o) => { setMatchOpen(o); if (!o) resetMatchForm(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar datos del partido</DialogTitle>
            <DialogDescription>Elige el partido y captura tus estadísticas individuales.</DialogDescription>
          </DialogHeader>

          {availableMatchesLoading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Cargando partidos...
            </div>
          ) : availableMatches.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No tienes partidos pendientes por registrar. Un nuevo partido aparecerá aquí en cuanto tu entrenador lo agende.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="m-event">Partido</Label>
                <select
                  id="m-event"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={newMatch.training_session_id}
                  onChange={(e) => setNewMatch({ ...newMatch, training_session_id: e.target.value })}
                >
                  <option value="">Selecciona un partido</option>
                  {availableMatches.map((e) => (
                    <option key={e.id} value={e.id}>
                      {eventFullDate(e.scheduled_at)} — {e.title}
                    </option>
                  ))}
                </select>
              </div>

              {selectedMatch && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label>Fecha</Label>
                    <Input disabled value={eventFullDate(selectedMatch.scheduled_at)} className="capitalize" />
                  </div>
                  <div className="space-y-2">
                    <Label>Rival</Label>
                    <Input disabled value={selectedMatch.title} />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="m-sf">Goles a favor</Label>
                  <Input
                    id="m-sf"
                    type="number"
                    min="0"
                    value={newMatch.scoreFor}
                    onChange={(e) => {
                      const scoreFor = e.target.value;
                      const goals = scoreFor && Number(newMatch.goals) > Number(scoreFor) ? scoreFor : newMatch.goals;
                      setNewMatch({ ...newMatch, scoreFor, goals });
                    }}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="m-sa">Goles en contra</Label>
                  <Input
                    id="m-sa"
                    type="number"
                    min="0"
                    value={newMatch.scoreAgainst}
                    onChange={(e) => setNewMatch({ ...newMatch, scoreAgainst: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="m-g">Goles ⚽</Label>
                  <Input
                    id="m-g"
                    type="number"
                    min="0"
                    max={newMatch.scoreFor || undefined}
                    value={newMatch.goals}
                    onChange={(e) => {
                      let value = e.target.value;
                      if (newMatch.scoreFor && Number(value) > Number(newMatch.scoreFor)) {
                        value = newMatch.scoreFor;
                      }
                      setNewMatch({ ...newMatch, goals: value });
                    }}
                  />
                  {newMatch.scoreFor && (
                    <p className="text-[10px] text-muted-foreground">Máximo {newMatch.scoreFor} (goles de tu equipo)</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="m-a">Asistencias 🅰️</Label>
                  <Input
                    id="m-a"
                    type="number"
                    min="0"
                    value={newMatch.assists}
                    onChange={(e) => setNewMatch({ ...newMatch, assists: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="m-r">Rating ⭐</Label>
                  <Input
                    id="m-r"
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={newMatch.rating}
                    onChange={(e) => setNewMatch({ ...newMatch, rating: e.target.value })}
                  />
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setMatchOpen(false)}>Cancelar</Button>
            <Button onClick={handleAddMatch} disabled={savingMatch || availableMatches.length === 0} className="gap-2">
              {savingMatch && <Loader2 className="w-4 h-4 animate-spin" />}
              {savingMatch ? "Guardando..." : "Guardar partido"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Comment Dialog */}
      <Dialog open={commentOpen} onOpenChange={(o) => { setCommentOpen(o); if (!o) resetCommentForm(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar comentario de entrenamiento</DialogTitle>
            <DialogDescription>Elige el entrenamiento y cuéntale a tu entrenador cómo te fue.</DialogDescription>
          </DialogHeader>

          {availableTrainingsLoading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Cargando entrenamientos...
            </div>
          ) : availableTrainings.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No tienes entrenamientos pendientes por comentar. Un nuevo entrenamiento aparecerá aquí en cuanto tu entrenador lo agende.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="c-event">Entrenamiento</Label>
                <select
                  id="c-event"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={newComment.training_session_id}
                  onChange={(e) => setNewComment({ ...newComment, training_session_id: e.target.value })}
                >
                  <option value="">Selecciona un entrenamiento</option>
                  {availableTrainings.map((e) => (
                    <option key={e.id} value={e.id}>
                      {eventFullDate(e.scheduled_at)} — {e.title}
                    </option>
                  ))}
                </select>
              </div>

              {selectedTraining && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label>Fecha</Label>
                    <Input disabled value={eventFullDate(selectedTraining.scheduled_at)} className="capitalize" />
                  </div>
                  <div className="space-y-2">
                    <Label>Entrenador</Label>
                    <Input disabled value={selectedTraining.coach_name || "Sin asignar"} />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label>Calificación</Label>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setNewComment({ ...newComment, rating: n })}
                      aria-label={`${n} estrella${n > 1 ? "s" : ""}`}
                      className="p-0.5"
                    >
                      <Star
                        className={cn(
                          "w-6 h-6 transition-colors",
                          n <= newComment.rating ? "fill-[hsl(var(--kpi-amber))] text-[hsl(var(--kpi-amber))]" : "text-muted-foreground",
                        )}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="c-text">Comentario</Label>
                <Textarea
                  id="c-text"
                  rows={4}
                  placeholder="Ej. Sentí que mejoré el control bajo presión..."
                  value={newComment.text}
                  onChange={(e) => setNewComment({ ...newComment, text: e.target.value })}
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setCommentOpen(false)}>Cancelar</Button>
            <Button onClick={handleAddComment} disabled={savingComment || availableTrainings.length === 0} className="gap-2">
              {savingComment && <Loader2 className="w-4 h-4 animate-spin" />}
              {savingComment ? "Guardando..." : "Guardar comentario"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {profile && birthday.isBirthday && (
        <BirthdayCelebration
          open={celebrationOpen}
          onClose={closeCelebration}
          fullName={profile.full_name}
          age={birthday.age}
        />
      )}

      {/* Player Photo Zoom */}
      <Dialog open={photoZoomOpen} onOpenChange={setPhotoZoomOpen}>
        <DialogContent className="max-w-md p-2">
          {user?.photo && (
            <img src={user.photo} alt={profile?.full_name || "Foto de perfil"} className="w-full h-full rounded-md object-contain" />
          )}
        </DialogContent>
      </Dialog>

      {/* Event Detail Dialog */}
      <Dialog open={!!selectedEvent} onOpenChange={(o) => !o && setSelectedEvent(null)}>
        <DialogContent>
          {selectedEvent && (
            <>
              <DialogHeader>
                <DialogTitle>{selectedEvent.title}</DialogTitle>
                <DialogDescription className="capitalize">{eventFullDate(selectedEvent.scheduled_at)}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Tipo</span>
                  <Badge variant="outline">{EVENT_TYPE_LABELS[selectedEvent.event_type]}</Badge>
                </div>
                {selectedEvent.my_call_up && (() => {
                  const ui = CALL_UP_UI[selectedEvent.my_call_up];
                  const CallUpIcon = ui.icon;
                  return (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Convocatoria</span>
                      <Badge className={cn("gap-1", ui.className)}>
                        <CallUpIcon className="w-3 h-3" /> {ui.label}
                      </Badge>
                    </div>
                  );
                })()}
                {!selectedEvent.my_call_up && selectedEvent.call_up_pending && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Convocatoria</span>
                    <Badge variant="outline">Pendiente</Badge>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Hora</span>
                  <span className="font-medium">{eventTime(selectedEvent.scheduled_at)}</span>
                </div>
                {selectedEvent.location && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground flex-shrink-0">Lugar</span>
                    <span className="font-medium text-right flex items-center gap-1.5">
                      {selectedEvent.location}
                      {selectedEvent.venue_maps_url && (
                        <button
                          type="button"
                          aria-label="Ver ubicación en Google Maps"
                          title="Ver ubicación en Google Maps"
                          onClick={() => window.open(selectedEvent.venue_maps_url!, "_blank", "noopener,noreferrer")}
                          className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-primary/30 text-primary hover:bg-primary/10 transition-colors"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </span>
                  </div>
                )}
                {selectedEvent.category && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Categoría</span>
                    <span className="font-medium">{selectedEvent.category}{selectedEvent.group ? ` • Grupo ${selectedEvent.group}` : ""}</span>
                  </div>
                )}
                {selectedEvent.coach_name && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Entrenador</span>
                    <span className="font-medium">{selectedEvent.coach_name}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Estado</span>
                  <Badge className="bg-primary/15 text-primary border-0">{EVENT_STATUS_LABELS[selectedEvent.status]}</Badge>
                </div>
                {selectedEvent.notes && (
                  <div>
                    <span className="text-muted-foreground block mb-1">Notas</span>
                    <p className="text-foreground/80">{selectedEvent.notes}</p>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Match Stat Detail Dialog */}
      <Dialog open={!!selectedMatchStat} onOpenChange={(o) => !o && setSelectedMatchStat(null)}>
        <DialogContent>
          {selectedMatchStat && (
            <>
              <DialogHeader>
                <DialogTitle>{selectedMatchStat.event_title}</DialogTitle>
                <DialogDescription className="capitalize">{eventFullDate(selectedMatchStat.scheduled_at)}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Hora</span>
                  <span className="font-medium">{eventTime(selectedMatchStat.scheduled_at)}</span>
                </div>
                {selectedMatchStat.location && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground flex-shrink-0">Lugar</span>
                    <span className="font-medium text-right flex items-center gap-1.5">
                      {selectedMatchStat.location}
                      {selectedMatchStat.venue_maps_url && (
                        <button
                          type="button"
                          aria-label="Ver ubicación en Google Maps"
                          title="Ver ubicación en Google Maps"
                          onClick={() => window.open(selectedMatchStat.venue_maps_url!, "_blank", "noopener,noreferrer")}
                          className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-primary/30 text-primary hover:bg-primary/10 transition-colors"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Resultado del equipo</span>
                  <Badge
                    variant={selectedMatchStat.score_for > selectedMatchStat.score_against ? "default" : "outline"}
                  >
                    {selectedMatchStat.score_for > selectedMatchStat.score_against
                      ? "Victoria"
                      : selectedMatchStat.score_for === selectedMatchStat.score_against
                        ? "Empate"
                        : "Derrota"}{" "}
                    {selectedMatchStat.score_for}-{selectedMatchStat.score_against}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Goles ⚽</span>
                  <span className="font-medium">{selectedMatchStat.goals}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Asistencias 🅰️</span>
                  <span className="font-medium">{selectedMatchStat.assists}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Calificación</span>
                  <Badge className="bg-primary/15 text-primary border-0">⭐ {selectedMatchStat.rating}</Badge>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
