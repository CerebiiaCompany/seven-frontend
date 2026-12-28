import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ListPagination } from "@/components/ListPagination";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertTriangle, CalendarCog, CheckCircle2, DollarSign,
  Banknote, Ban, FileDown, GraduationCap, History, Loader2, Mail, MessageCircle, Plus,
  Search, Send, Wallet,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { downloadExcelReport, type ExcelReport } from "@/lib/excelReport";
import { buildSchedule, enrollmentOwed, hasBillingGaps, isDueSoon, pad, type PlayerBilling } from "@/lib/billing";
import { fetchAllPages } from "@/lib/pagination";
import { canAccessPath } from "@/lib/access";
import { outOfRange, type CategoryAgeAlert } from "@/lib/categoryAge";
import { CategoryAgeNotice } from "@/components/player/CategoryAgeNotice";
import { EMAIL_AVAILABLE } from "@/lib/notifyChannels";
import { formatMobile, NotifyRecipients, toRecipient, type NotifyRecipient } from "@/components/NotifyRecipients";
import { PlayerBillingDialog } from "@/components/PlayerBillingDialog";
import { WhatsappRemindersPanel } from "@/components/WhatsappRemindersPanel";
import { WhatsappSettlementsDialog } from "@/components/WhatsappSettlements";
import { WhatsappUsageBar } from "@/components/WhatsappUsageBar";
import { describeResult, fetchWhatsappSummary, sendReminders, updateGuardianPhone, type WhatsappSummary } from "@/lib/whatsapp";
import { useAuth } from "@/contexts/AuthContext";
import type { ApiPaymentStanding } from "@/pages/Players";
import { usePagination, type PaginationState } from "@/hooks/use-pagination";

// ---------------------------------------------------------------------------
// Tipos que coinciden con el backend
// ---------------------------------------------------------------------------

export type PaymentType = "monthly" | "enrollment" | "custom" | "premium";
export type PaymentStatus = "pending" | "approved" | "declined" | "voided" | "error";
export type PaymentMethod = "wompi" | "cash" | "transfer";
type MembershipState = "al_dia" | "pendiente" | "mora" | "por_activar";

/** Categoría embebida en el jugador */
interface PlayerCategory {
  id: string;
  name: string;
  age_range?: string;
}

/** Jugador confirmado del backend */
export interface ApiPlayer {
  id: string;         // UUID
  slug: string;
  full_name: string;
  email: string;
  phone_number: string;
  photo: string | null;
  document_id: string;
  document_type: string;
  birth_date: string;
  city: string;
  guardian_name: string;
  guardian_phone: string;
  guardian_email: string;
  category: PlayerCategory | null;
  group: { id: string; name: string } | null;
  position: string;
  status: string;
  created_at: string;
  /** Fecha y valores de cobro; los calcula y valida el backend */
  billing: PlayerBilling | null;
  payment_standing: ApiPaymentStanding | null;
  category_age_alert?: CategoryAgeAlert | null;
}

/** Pago del backend */
export interface Payment {
  id: string;
  player: {
    id: string;
    full_name: string;
    document_id: string;
    document_type: string;
    photo: string | null;
    category: PlayerCategory | null;
  };
  type: PaymentType;
  type_display: string;
  concept: string;
  period: string;
  amount_in_cents: number;
  amount: number;
  reference: string;
  wompi_id: string;
  wompi_status: string;
  wompi_payment_method_type: string;
  status: PaymentStatus;
  status_display: string;
  paid_at: string | null;
  notes: string;
  months: string[];
  method: PaymentMethod;
  method_display: string;
  transfer_reference: string;
  admin_note: string;
  recorded_by: { id: string; full_name: string } | null;
  voided_at: string | null;
  created_at: string;
}

/** Destino del diálogo "Registrar pago" (efectivo / transferencia) */
interface ManualTarget {
  player: ApiPlayer;
  /** Cobro pendiente existente (matrícula / personalizado) que se marca como pagado */
  payment?: Payment;
  /** Matrícula que toca pagar y aún no tiene cobro: el backend lo crea y lo marca pagado */
  enrollment?: { period: string; amount: number };
}

/** Cobro enviado al deportista; `notified` es false si su cuenta está desactivada */
type SentCharge = Payment & { notified: boolean };

/** Un bloque del aviso de mora */
interface DebtGroup {
  label: "Mensualidades" | "Matrículas" | "Personalizados";
  tab: "memberships" | "enrollments" | "custom";
  players: number;
  amount: number;
  /** Cobros enviados que se deben; las mensualidades y las matrículas sin cobrar no tienen */
  charges: Payment[];
}

interface NotifyResult {
  total: number;
  queued: number;
  skipped: number;
  failed: number;
}

/** A quiénes escribe WhatsApp: el backend omite a quien no tiene mensualidades vencidas */
const canWhatsapp = (r: NotifyRecipient) => r.overdue > 0 && !!r.phone;

const DEFAULT_NOTIFY_MESSAGE =
  "Hola {acudiente}, te recordamos que {deportista} tiene un saldo pendiente de mensualidades por {saldo} con Seven Soccer Club. ¡Gracias!";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const PAGE_SIZE = 10;
const now = new Date();
const currentYear = now.getFullYear();

const money = (n: number) =>
  `$${Math.round(n).toLocaleString("es-CO")}`;

const formatDate = (value: string | Date) =>
  new Date(typeof value === "string" && value.length === 10 ? `${value}T00:00:00` : value)
    .toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });

const periodLabel = (period: string) => {
  const [year, month] = period.split("-").map(Number);
  if (!month) return period;
  return new Date(year, month - 1, 1).toLocaleDateString("es-CO", { month: "short", year: "numeric" });
};

const typeLabels: Record<PaymentType, string> = {
  monthly: "Mensualidad",
  enrollment: "Matrícula",
  custom: "Personalizado",
  premium: "Contenido Premium",
};

const methodLabels: Record<PaymentMethod, string> = {
  wompi: "Wompi",
  cash: "Efectivo",
  transfer: "Transferencia",
};

const methodBadge = (method: PaymentMethod | undefined) => (
  <Badge
    variant="outline"
    className={`text-[10px] ${method === "cash" ? "border-[hsl(var(--kpi-green))]/40 text-[hsl(var(--kpi-green))]" : method === "transfer" ? "border-[hsl(var(--kpi-blue))]/40 text-[hsl(var(--kpi-blue))]" : "text-muted-foreground"}`}
  >
    {methodLabels[method ?? "wompi"]}
  </Badge>
);

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const apiErrorMessage = (error: unknown) =>
  (isAxiosError(error) && (error.response?.data?.error?.message as string | undefined)) || "";

const statusColors: Record<PaymentStatus, string> = {
  approved: "bg-primary/15 text-primary border-0",
  pending: "bg-muted text-muted-foreground",
  declined: "bg-destructive/15 text-destructive border-0",
  voided: "bg-muted text-muted-foreground",
  error: "bg-destructive/15 text-destructive border-0",
};

const isFailed = (p: Payment) => p.status === "declined" || p.status === "error";

/** Por pagar y sin un pago en línea en curso: se puede registrar en el club o avisar */
const isPayable = (p: Payment) => (p.status === "pending" && !p.wompi_id) || isFailed(p);

const newestFirst = (a: Payment, b: Payment) => b.created_at.localeCompare(a.created_at);

/** Matrícula que debe el deportista: misma regla que `EnrollmentChargeService.open_charge` del backend */
const openEnrollment = (own: Payment[]): Payment | undefined => {
  const charges = own.filter((p) => p.type === "enrollment").sort(newestFirst);
  const paid = new Set(charges.filter((p) => p.status === "approved").map((p) => p.period));
  const unpaid = charges.filter((p) => !paid.has(p.period));
  return unpaid.find((p) => p.status === "pending") ?? unpaid.slice(0, 1).find(isFailed);
};

/** Personalizados que debe: misma regla que `CustomChargeService.open_charges` (un reintento anula el anterior) */
const openCustom = (own: Payment[]) =>
  own.filter((p) => p.type === "custom" && (p.status === "pending" || isFailed(p)));

const sumAmount = (charges: Payment[]) => charges.reduce((sum, p) => sum + p.amount, 0);

const playersLabel = (n: number) => `${n} ${n === 1 ? "deportista" : "deportistas"}`;

const stateLabels: Record<MembershipState, string> = {
  al_dia: "Al día", pendiente: "Pago pendiente", mora: "En mora", por_activar: "Por activar",
};

const paymentStateBadge = (state: MembershipState) =>
  state === "mora"
    ? <Badge variant="destructive">{stateLabels.mora}</Badge>
    : state === "por_activar"
    ? <Badge variant="outline" className="border-[hsl(var(--kpi-amber))]/40 text-[hsl(var(--kpi-amber))]">{stateLabels.por_activar}</Badge>
    : state === "pendiente"
    ? <Badge className="whitespace-nowrap bg-[hsl(var(--kpi-amber))]/15 text-[hsl(var(--kpi-amber))] border-0">{stateLabels.pendiente}</Badge>
    : <Badge className="bg-primary/15 text-primary border-0">{stateLabels.al_dia}</Badge>;

/** Qué debe, sin repetir lo que ya dice el motivo del backend ("En mora: 2 mensualidades vencidas") */
const owedNote = (owes: string[], reason: string) => {
  const missing = owes.filter((type) => !reason.toLowerCase().includes(type));
  return missing.length ? `${reason ? "También debe" : "Debe"}: ${missing.join(", ").replace(/, ([^,]*)$/, " y $1")}` : "";
};

const enrollmentBadge = (active: boolean) =>
  active
    ? <Badge variant="outline" className="border-primary/40 text-primary">Al día</Badge>
    : <Badge variant="outline" className="text-muted-foreground">Pendiente</Badge>;

/** Vacío = sin definir (falta que el club lo fije); 0 = no paga ese concepto */
const feeLabel = (fee: number | null | undefined) =>
  fee == null ? <span className="font-normal text-[hsl(var(--kpi-amber))]">Sin definir</span>
  : fee === 0 ? <span className="font-normal text-muted-foreground">No paga</span>
  : money(fee);

// ---------------------------------------------------------------------------
// Componente principal
// ---------------------------------------------------------------------------

const NO_PLAYERS: ApiPlayer[] = [];
const NO_PAYMENTS: Payment[] = [];

export default function Payments() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  // ---- datos del backend ----
  // `null` hasta que cargan completos: con una lista a medias, los totales y la mora serían falsos
  const [loadedPlayers, setPlayers] = useState<ApiPlayer[] | null>(null);
  const [loadedPayments, setPayments] = useState<Payment[] | null>(null);
  const players = loadedPlayers ?? NO_PLAYERS;
  const payments = loadedPayments ?? NO_PAYMENTS;
  const [loadingPlayers, setLoadingPlayers] = useState(true);
  const [loadingPayments, setLoadingPayments] = useState(true);

  // ---- filtros ----
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tab, setTab] = useState("memberships");
  const tabsRef = useRef<HTMLDivElement>(null);

  // ---- diálogos ----
  const [historyPlayer, setHistoryPlayer] = useState<ApiPlayer | null>(null);
  const [renewPlayer, setRenewPlayer] = useState<ApiPlayer | null>(null);
  const [renewLoading, setRenewLoading] = useState(false);

  const [billingPlayer, setBillingPlayer] = useState<ApiPlayer | null>(null);

  const [customOpen, setCustomOpen] = useState(false);
  const [customForm, setCustomForm] = useState({
    playerId: "", concept: "", amount: "", notes: "",
  });
  const [customLoading, setCustomLoading] = useState(false);
  const [notifyingId, setNotifyingId] = useState<string | null>(null);

  const [notifyTarget, setNotifyTarget] = useState<{ recipients: NotifyRecipient[]; ids: string[] } | null>(null);
  const [chargesNotice, setChargesNotice] = useState<DebtGroup | null>(null);
  const [notifyMessage, setNotifyMessage] = useState("");
  const [channels, setChannels] = useState({ email: false, whatsapp: false });
  const [whatsapp, setWhatsapp] = useState<WhatsappSummary | null>(null);
  const [settlementsOpen, setSettlementsOpen] = useState(false);
  const [notifyLoading, setNotifyLoading] = useState(false);
  const [editingPhone, setEditingPhone] = useState(false);

  const [manualTarget, setManualTarget] = useState<ManualTarget | null>(null);
  const [manualPickerOpen, setManualPickerOpen] = useState(false);
  const [manualMonths, setManualMonths] = useState<string[]>([]);
  const [manualForm, setManualForm] = useState({
    method: "cash" as "cash" | "transfer", reference: "", date: todayISO(), note: "",
  });
  const [manualLoading, setManualLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [voidingId, setVoidingId] = useState<string | null>(null);

  // ---- carga inicial ----
  const loadPlayers = useCallback(() =>
    fetchAllPages<ApiPlayer>("/players/", { status: "confirmed" })
      .then(setPlayers)
      .catch(() => toast.error("No se pudieron cargar los deportistas"))
      .finally(() => setLoadingPlayers(false)), []);

  useEffect(() => { loadPlayers(); }, [loadPlayers]);

  const loadPayments = useCallback(() =>
    fetchAllPages<Payment>("/payments/")
      .then(setPayments)
      .catch(() => toast.error("No se pudieron cargar los pagos"))
      .finally(() => setLoadingPayments(false)), []);

  // El estado de cada deportista lo calcula el backend: cambia con sus pagos
  const reload = useCallback(() => Promise.all([loadPlayers(), loadPayments()]), [loadPlayers, loadPayments]);

  useEffect(() => {
    loadPayments();
    // Wompi vuelve a /payments?id=<transacción>: el backend consulta la
    // transacción en Wompi (nunca se confía en el estado de la URL).
    const params = new URLSearchParams(window.location.search);
    const transactionId = params.get("id");
    if (transactionId) {
      window.history.replaceState(null, "", window.location.pathname);
      api.post<{ status: PaymentStatus }>("/payments/verify/", { transaction_id: transactionId })
        .then(({ data }) => {
          if (data.status === "approved") toast.success("Pago aprobado en Wompi");
          else if (data.status === "pending") toast.info("Pago en proceso", { description: "Wompi aún no confirma la transacción." });
          else toast.error("El pago no fue aprobado en Wompi");
          reload();
        })
        .catch((error) => toast.error("No se pudo verificar el pago", { description: apiErrorMessage(error) || undefined }));
    }
  }, [loadPayments, reload]);

  // Si falla, Pagos sigue funcionando sin el consumo ni el canal de WhatsApp
  const loadWhatsapp = useCallback(() => {
    fetchWhatsappSummary().then(setWhatsapp).catch(() => undefined);
  }, []);

  useEffect(() => { loadWhatsapp(); }, [loadWhatsapp]);

  // ---- resúmenes por jugador ----
  const summaries = useMemo(() => {
    return new Map(players.map((player) => {
      const own = payments.filter((p) => p.player.id === player.id);
      // Un cobro de varios meses guarda el primer mes en `period` y la lista en `notes`.
      const paidPeriods = new Set(
        own.filter((p) => p.type === "monthly" && p.status === "approved")
          .flatMap((p) => [p.period, ...(p.months ?? []), ...(p.notes.match(/\b\d{4}-\d{2}\b/g) ?? [])]),
      );
      const billing = player.billing;
      const monthlyFee = billing?.monthly_fee ?? 0;
      const schedule = billing?.first_payment_date && monthlyFee > 0
        ? buildSchedule(billing.first_payment_date, paidPeriods, now) : [];
      const overdue = schedule.filter((s) => s.overdue);
      const charge = openEnrollment(own);
      const next = billing?.next_enrollment;
      const customDue = openCustom(own);
      const standing = player.payment_standing?.payment_state;
      // El backend solo mira lo que afecta a estar activo; "al día" exige además no tener cobros por pagar
      const state: MembershipState = standing === "atrasado" ? "mora"
        : standing === "por_activar" ? "por_activar"
        : standing === "pendiente" || charge || customDue.length ? "pendiente"
        : "al_dia";
      const owes = [
        (charge || (next && isDueSoon(next.due_date))) && "matrícula",
        schedule.some((s) => !s.paid && isDueSoon(s.dueDate)) && "mensualidad",
        customDue.length > 0 && "personalizado",
      ].filter((type): type is string => !!type);
      return [player.id, {
        schedule,
        paidPeriods,
        overdue,
        debt: overdue.length * monthlyFee,
        next: schedule.find((s) => !s.paid && !s.overdue),
        enrollmentPaid: !!billing?.first_payment_date && !enrollmentOwed(billing),
        enrollmentDue: [charge].filter((p): p is Payment => !!p),
        // Vencida y todavía sin cobro enviado
        enrollmentUnsent: next?.overdue && !charge ? billing?.enrollment_fee ?? 0 : 0,
        nextEnrollment: next,
        customDue,
        incomplete: hasBillingGaps(billing),
        state,
        owedNote: state === "al_dia" ? "" : owedNote(owes, player.payment_standing?.reason ?? ""),
        reason: player.payment_standing?.reason ?? "",
      }];
    }));
  }, [players, payments]);

  const summaryOf = (id: string) => summaries.get(id)!;
  const paymentsFor = (playerId: string) => payments.filter((p) => p.player.id === playerId);

  // ---- filtros de tabla ----
  const categories = [...new Set(players.map((p) => p.category?.name).filter(Boolean))] as string[];

  const filteredPlayers = players.filter((p) => {
    const s = summaryOf(p.id);
    if (!s) return true;
    const text = `${p.full_name} ${p.guardian_name}`.toLowerCase();
    return (
      text.includes(search.toLowerCase()) &&
      (categoryFilter === "all" || p.category?.name === categoryFilter) &&
      (paymentFilter === "all" || (paymentFilter === "sin_datos" ? s.incomplete : s.state === paymentFilter))
    );
  });

  // ---- listas de cobros, la más reciente primero ----
  const customCharges = payments.filter((p) => p.type === "custom");
  // Un plan Premium cambiado por otro antes de pagarlo no aporta nada aquí
  const premiumCharges = payments.filter((p) => p.type === "premium" && (p.status !== "voided" || p.paid_at));
  const history = [...payments].sort(newestFirst);

  // ---- paginación ----
  // Solo recorta las filas visibles: tarjetas, avisos y Excel usan las listas completas.
  // Vive aquí y no en cada pestaña para que cada una recuerde su página al volver.
  const filtersKey = JSON.stringify([search, categoryFilter, paymentFilter]);
  const membershipsPagination = usePagination({ total: filteredPlayers.length, pageSize: PAGE_SIZE, resetKey: filtersKey });
  const enrollmentsPagination = usePagination({ total: filteredPlayers.length, pageSize: PAGE_SIZE, resetKey: filtersKey });
  const customPagination = usePagination({ total: customCharges.length, pageSize: PAGE_SIZE });
  const premiumPagination = usePagination({ total: premiumCharges.length, pageSize: PAGE_SIZE });
  const historyPagination = usePagination({ total: history.length, pageSize: PAGE_SIZE });

  // ---- KPIs ----
  const monthKey = `${currentYear}-${pad(now.getMonth() + 1)}`;
  const monthRevenue = payments
    .filter((p) => p.status === "approved" && p.paid_at?.slice(0, 7) === monthKey)
    .reduce((sum, p) => sum + p.amount, 0);
  const overduePlayers = players.filter((p) => summaryOf(p.id).overdue.length > 0);
  const chargeDebt = (label: DebtGroup["label"], tab: DebtGroup["tab"], charges: Payment[]): DebtGroup => ({
    label, tab, charges, players: new Set(charges.map((p) => p.player.id)).size, amount: sumAmount(charges),
  });
  const debtGroups: DebtGroup[] = [
    {
      label: "Mensualidades" as const, tab: "memberships" as const, charges: [],
      players: overduePlayers.length,
      amount: overduePlayers.reduce((sum, p) => sum + summaryOf(p.id).debt, 0),
    },
    {
      ...chargeDebt("Matrículas", "enrollments", players.flatMap((p) => summaryOf(p.id).enrollmentDue)),
      players: players.filter((p) => summaryOf(p.id).enrollmentDue.length || summaryOf(p.id).enrollmentUnsent).length,
      amount: players.reduce((sum, p) => sum + sumAmount(summaryOf(p.id).enrollmentDue) + summaryOf(p.id).enrollmentUnsent, 0),
    },
    chargeDebt("Personalizados", "custom", players.flatMap((p) => summaryOf(p.id).customDue)),
  ].filter((group) => group.players > 0);
  const totalDebt = debtGroups.reduce((sum, group) => sum + group.amount, 0);
  // Quien debe varios tipos cuenta una sola vez
  const debtorCount = players.filter((p) => {
    const s = summaryOf(p.id);
    return s.state === "mora" || s.enrollmentDue.length > 0 || s.customDue.length > 0;
  }).length;
  const withoutEnrollment = players.filter((p) => !summaryOf(p.id).enrollmentPaid).length;
  const incompleteCount = players.filter((p) => summaryOf(p.id).incomplete).length;

  const toastSentCharge = (charge: SentCharge, notNotifiedTitle: string) => {
    const name = charge.player.full_name;
    if (charge.notified) toast.success("Notificación enviada", { description: `${name} · ${charge.concept} · ${money(charge.amount)}` });
    else toast.warning(notNotifiedTitle, {
      description: `${name} no tiene una cuenta activa. Puedes registrar el pago en efectivo o transferencia.`,
    });
  };

  // ---- cobrar matrícula: crea (o reenvía) el cobro y avisa en la cuenta del deportista ----
  const sendEnrollmentCharge = async () => {
    if (!renewPlayer) return;
    setRenewLoading(true);
    try {
      const { data } = await api.post<SentCharge>("/payments/enrollment/", {
        player_id: renewPlayer.id,
      });
      toastSentCharge(data, "Cobro creado, pero no se pudo notificar");
      setRenewPlayer(null);
      await loadPayments();
    } catch (error) {
      toast.error("No se pudo enviar el cobro de matrícula", { description: apiErrorMessage(error) || undefined });
    } finally {
      setRenewLoading(false);
    }
  };

  // ---- pago personalizado ----
  const saveCustomPayment = async () => {
    if (!customForm.playerId || !customForm.concept.trim() || !Number(customForm.amount)) {
      toast.error("Completa deportista, concepto y monto");
      return;
    }
    setCustomLoading(true);
    try {
      const { data } = await api.post<SentCharge>("/payments/custom/", {
        player_id: customForm.playerId,
        concept: customForm.concept.trim(),
        amount_in_cents: Number(customForm.amount) * 100,
        notes: customForm.notes.trim(),
      });
      setPayments((prev) => prev && [data, ...prev]);
      toastSentCharge(data, "Cobro creado, pero no se pudo notificar");
      setCustomOpen(false);
      setCustomForm({ playerId: "", concept: "", amount: "", notes: "" });
    } catch (error) {
      toast.error("No se pudo crear el cobro", { description: apiErrorMessage(error) || undefined });
    } finally {
      setCustomLoading(false);
    }
  };

  /** Avisa (o vuelve a avisar) al deportista de un cobro personalizado ya creado */
  const notifyCustomCharge = async (payment: Payment) => {
    setNotifyingId(payment.id);
    try {
      const { data } = await api.post<SentCharge>(`/payments/${payment.id}/notify/`);
      toastSentCharge(data, "No se pudo notificar");
    } catch (error) {
      toast.error("No se pudo enviar la notificación", { description: apiErrorMessage(error) || undefined });
      loadPayments();
    } finally {
      setNotifyingId(null);
    }
  };

  // ---- pago en efectivo / transferencia ----
  const openManual = (player: ApiPlayer, payment?: Payment, enrollment?: ManualTarget["enrollment"]) => {
    const s = summaryOf(player.id);
    const overdue = s?.overdue.map((m) => m.period) ?? [];
    const firstUnpaid = s?.schedule.find((m) => !m.paid)?.period;
    setManualMonths(payment || enrollment ? [] : overdue.length ? overdue : firstUnpaid ? [firstUnpaid] : []);
    setManualForm({ method: "cash", reference: "", date: todayISO(), note: "" });
    setManualTarget({ player, payment, enrollment });
  };

  const submitManual = async () => {
    if (!manualTarget) return;
    const { player, payment, enrollment } = manualTarget;
    if (!payment && !enrollment && !manualMonths.length) {
      toast.error("Selecciona al menos un mes");
      return;
    }
    if (manualForm.method === "transfer" && !manualForm.reference.trim()) {
      toast.error("La referencia de la transferencia es obligatoria");
      return;
    }
    setManualLoading(true);
    try {
      const months = [...manualMonths].sort();
      const { data } = await api.post<Payment>("/payments/manual/", {
        ...(payment ? { payment_id: payment.id } : { player_id: player.id, ...(enrollment ? { enrollment: true } : { months }) }),
        method: manualForm.method,
        transfer_reference: manualForm.method === "transfer" ? manualForm.reference.trim() : "",
        payment_date: manualForm.date || null,
        note: manualForm.note.trim(),
      });
      toast.success("Pago registrado", {
        description: `${player.full_name} · ${money(data.amount_in_cents / 100)} · ${methodLabels[data.method]}`,
      });
      setManualTarget(null);
      await reload();
    } catch (error) {
      toast.error("No se pudo registrar el pago", { description: apiErrorMessage(error) || undefined });
    } finally {
      setManualLoading(false);
    }
  };

  const voidManualPayment = async (payment: Payment) => {
    const effect =
      payment.type === "premium" ? "El deportista perderá los meses de Premium que otorgó."
      : payment.type === "monthly" ? "Los meses volverán a quedar pendientes."
      : "El cobro dejará de contar como pagado.";
    if (!window.confirm(`¿Anular el pago ${payment.reference}? ${effect}`)) return;
    setVoidingId(payment.id);
    try {
      await api.post(`/payments/${payment.id}/void/`, {});
      toast.success("Pago anulado");
      await reload();
    } catch (error) {
      toast.error("No se pudo anular el pago", { description: apiErrorMessage(error) || undefined });
    } finally {
      setVoidingId(null);
    }
  };

  /** Cobros sueltos (personalizados o Premium), con su registro en efectivo/transferencia */
  const chargesTable = (type: "custom" | "premium", charges: Payment[], pagination: PaginationState) => (
    <>
      <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Concepto</TableHead>
              <TableHead>Deportista</TableHead>
              <TableHead>Monto</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Referencia</TableHead>
              <TableHead className="text-right">Acción</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagination.slice(charges).map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.concept}</TableCell>
                <TableCell>{p.player.full_name}</TableCell>
                <TableCell className="font-semibold">{money(p.amount)}</TableCell>
                <TableCell>
                  <Badge className={statusColors[p.status]}>{p.status_display}</Badge>
                </TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{p.reference}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {isPayable(p) && players.some((pl) => pl.id === p.player.id) && (
                    <Button
                      size="sm" variant="outline" className="gap-1 mr-1"
                      onClick={() => openManual(players.find((pl) => pl.id === p.player.id)!, p)}
                    >
                      <Banknote className="w-3.5 h-3.5" />Registrar pago
                    </Button>
                  )}
                  {isPayable(p) && type === "custom" && (
                    <Button
                      size="sm" variant="ghost" className="gap-1"
                      disabled={notifyingId === p.id}
                      onClick={() => notifyCustomCharge(p)}
                    >
                      {notifyingId === p.id
                        ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        : <Send className="w-3.5 h-3.5" />}
                      Notificar
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ListPagination pagination={pagination} label="cobros" />
    </>
  );

  // ---- exportar a Excel ----
  const exportReport = async (report: ExcelReport) => {
    setExporting(true);
    try {
      await downloadExcelReport(report);
      toast.success("Archivo exportado");
    } catch {
      toast.error("No se pudo exportar el archivo", { description: "Inténtalo de nuevo." });
    } finally {
      setExporting(false);
    }
  };

  const exportPlayers = () =>
    exportReport({
      title: "Reporte de pagos por deportista",
      sheet: "Pagos",
      filePrefix: "pagos",
      count: playersLabel(filteredPlayers.length),
      filters: [
        search && `Búsqueda “${search}”`,
        categoryFilter !== "all" && `Categoría ${categoryFilter}`,
        paymentFilter !== "all" && (stateLabels[paymentFilter as MembershipState] ?? "Sin datos de cobro"),
      ].filter((f): f is string => !!f),
      columns: [
        { header: "Deportista" }, { header: "Documento" }, { header: "Categoría" }, { header: "Acudiente" },
        { header: "Teléfono" }, { header: "Mensualidad", type: "money" },
        { header: "Matrícula", type: "status" }, { header: "Estado", type: "status" },
        { header: "Meses mora", type: "number", total: true }, { header: "Saldo", type: "money", total: true },
      ],
      rows: filteredPlayers.map((p) => {
        const s = summaryOf(p.id);
        return [
          p.full_name, p.document_id, p.category?.name ?? "", p.guardian_name,
          p.guardian_phone, p.billing?.monthly_fee ?? "",
          s.enrollmentPaid ? "Al día" : "Pendiente",
          stateLabels[s.state],
          s?.overdue.length ?? 0, s?.debt ?? 0,
        ];
      }),
    });

  // Sin total: la lista mezcla cobros aprobados, pendientes y anulados
  const exportHistory = () =>
    exportReport({
      title: "Historial de pagos",
      sheet: "Historial",
      filePrefix: "historial-pagos",
      count: `${payments.length} ${payments.length === 1 ? "cobro" : "cobros"}`,
      columns: [
        { header: "Referencia" }, { header: "Deportista" }, { header: "Tipo" }, { header: "Concepto" },
        { header: "Periodo" }, { header: "Monto", type: "money" }, { header: "Estado", type: "status" },
        { header: "Fecha pago", type: "date" }, { header: "Método" },
      ],
      rows: payments.map((p) => [
        p.reference, p.player.full_name, typeLabels[p.type],
        p.concept, p.period, p.amount,
        p.status_display, p.paid_at?.slice(0, 10) ?? "",
        p.method === "wompi" || !p.method
          ? `Wompi${p.wompi_payment_method_type ? ` (${p.wompi_payment_method_type})` : ""}`
          : `${methodLabels[p.method]}${p.recorded_by ? ` · ${p.recorded_by.full_name}` : ""}`,
      ]),
    });

  // ---- notificaciones por correo y WhatsApp ----
  /** `chosen`: el usuario ya eligió a quiénes; si no, vienen marcados solo los que están en mora */
  const openNotify = (ids: string[], chosen = true) => {
    if (!ids.length) {
      toast.error("No hay destinatarios");
      return;
    }
    const wanted = new Set(ids);
    const recipients = players.filter((p) => wanted.has(p.id))
      .map((p) => toRecipient(p, summaryOf(p.id)))
      .sort((a, b) => b.daysLate - a.daysLate || (a.dueIn ?? Infinity) - (b.dueIn ?? Infinity) || a.player.localeCompare(b.player));
    const marked = recipients.filter((r) => chosen || r.overdue > 0);
    setNotifyTarget({ recipients, ids: marked.map((r) => r.id) });
    // Otra persona del club pudo haber avisado desde que se abrió la página
    loadWhatsapp();
    setNotifyMessage(DEFAULT_NOTIFY_MESSAGE);
    // WhatsApp de entrada si a alguien se le puede escribir: para el envío masivo basta con "Enviar"
    const viaWhatsapp = !!whatsapp?.configured && (!EMAIL_AVAILABLE || marked.some(canWhatsapp));
    setChannels({ email: EMAIL_AVAILABLE && !viaWhatsapp, whatsapp: viaWhatsapp });
  };

  const correctPhone = async (id: string, value: string) => {
    try {
      const phone = await updateGuardianPhone(id, value);
      setPlayers((prev) => prev && prev.map((p) => p.id === id ? { ...p, guardian_phone: phone } : p));
      setNotifyTarget((prev) => prev && {
        ...prev, recipients: prev.recipients.map((r) => r.id === id ? { ...r, phone: formatMobile(phone) } : r),
      });
      toast.success("Celular actualizado");
      return true;
    } catch (error) {
      const invalid = isAxiosError(error) && error.response?.status === 400;
      toast.error("No se pudo guardar el celular", {
        description: invalid ? "Escribe un celular colombiano de 10 dígitos." : apiErrorMessage(error) || undefined,
      });
      return false;
    }
  };

  /** El servidor no repite el aviso al mismo celular hasta que pase un tiempo */
  const recentNotice = (r: NotifyRecipient) => {
    const found = whatsapp?.recent?.find((n) =>
      n.player_id === r.id && formatMobile(n.phone) === r.phone && new Date(n.available_at).getTime() > Date.now());
    return found && { sentAt: found.created_at, availableAt: found.available_at };
  };
  const reachable = notifyTarget?.recipients.filter((r) => notifyTarget.ids.includes(r.id) && canWhatsapp(r)) ?? [];
  const whatsappCount = reachable.filter((r) => !recentNotice(r)).length;
  const recentCount = reachable.length - whatsappCount;

  const notifyByEmail = async (ids: string[]) => {
    try {
      const { data } = await api.post<NotifyResult>("/payments/notify/", {
        message: notifyMessage,
        recipients: ids.map((id) => ({
          player_id: id,
          balance: Math.round(summaryOf(id)?.debt ?? 0),
        })),
      });
      const details = [
        `${data.queued} correo(s) en cola de envío`,
        data.skipped ? `${data.skipped} omitido(s) sin correo` : "",
        data.failed ? `${data.failed} fallido(s)` : "",
      ].filter(Boolean).join(" · ");
      if (data.queued > 0) toast.success("Notificación procesada", { description: details });
      else toast.error("No se envió ninguna notificación", { description: details });
      return true;
    } catch {
      toast.error("No se pudo enviar la notificación por correo");
      return false;
    }
  };

  const notifyByWhatsapp = async (ids: string[]) => {
    try {
      const result = await sendReminders(ids);
      const description = describeResult(result);
      if (result.queued > 0) toast.success("Recordatorios en camino", { description });
      else if (result.skipped_recent && !result.failed) {
        toast.info("No hacía falta enviar otro WhatsApp", { description: `${description}. No se cobró nada.` });
      } else toast.error("No se envió ningún WhatsApp", { description });
      return true;
    } catch (error) {
      toast.error("No se pudieron enviar los WhatsApp", { description: apiErrorMessage(error) || undefined });
      return false;
    } finally {
      loadWhatsapp();
    }
  };

  const sendNotification = async () => {
    if (!notifyTarget) return;
    if (channels.email && !notifyMessage.trim()) {
      toast.error("Escribe un mensaje");
      return;
    }
    setNotifyLoading(true);
    // Si un canal falla, solo ese queda marcado: reintentar no repite el que sí salió
    const retry = {
      email: channels.email && !(await notifyByEmail(notifyTarget.ids)),
      whatsapp: channels.whatsapp && !(await notifyByWhatsapp(notifyTarget.ids)),
    };
    setNotifyLoading(false);
    if (retry.email || retry.whatsapp) {
      setChannels(retry);
      return;
    }
    setNotifyTarget(null);
    setSelectedIds([]);
  };

  /** Avisa de nuevo, en la cuenta de cada deportista, de cobros ya enviados: nunca crea cobros */
  const sendChargeNotices = async (charges: Payment[]) => {
    setNotifyLoading(true);
    let sent = 0, inactive = 0, failed = 0;
    for (const charge of charges) {
      try {
        const { data } = await api.post<SentCharge>(`/payments/${charge.id}/notify/`);
        if (data.notified) sent++; else inactive++;
      } catch {
        failed++;
      }
    }
    const details = [
      `${sent} de ${charges.length} aviso(s) enviado(s)`,
      inactive ? `${inactive} sin cuenta activa` : "",
      failed ? `${failed} fallido(s)` : "",
    ].filter(Boolean).join(" · ");
    if (sent === charges.length) toast.success("Avisos enviados", { description: details });
    else if (sent) toast.warning("Algunos avisos no se enviaron", { description: details });
    else toast.error("No se envió ningún aviso", { description: details });
    setChargesNotice(null);
    setNotifyLoading(false);
    // Un fallo suele ser un cobro que cambió entretanto (pagado o reemplazado)
    if (failed) loadPayments();
  };

  const openDebtTab = (target: DebtGroup["tab"] | "whatsapp") => {
    setTab(target);
    tabsRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };

  const toggleSelect = (id: string) =>
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);

  // Los que cumplen los filtros, en todas las páginas y no solo en la visible
  const allSelected = filteredPlayers.length > 0 && filteredPlayers.every((p) => selectedIds.includes(p.id));
  const toggleAll = () => {
    const ids = filteredPlayers.map((p) => p.id);
    setSelectedIds((prev) => allSelected ? prev.filter((id) => !ids.includes(id)) : [...new Set([...prev, ...ids])]);
  };

  // ---- loading state ----
  const loading = loadingPlayers || loadingPayments;
  const ready = !loading && loadedPlayers !== null && loadedPayments !== null;

  const retryLoad = () => {
    if (!loadedPlayers) { setLoadingPlayers(true); loadPlayers(); }
    if (!loadedPayments) { setLoadingPayments(true); loadPayments(); }
  };

  // ---- barra de filtros ----
  const filtersBar = (
    <div className="flex flex-col lg:flex-row gap-3 mb-4">
      <div className="relative flex-1 lg:max-w-xs">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Buscar deportista o acudiente..."
          className="pl-9"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-2 gap-2 lg:flex">
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="lg:w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las categorías</SelectItem>
            {categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={paymentFilter} onValueChange={setPaymentFilter}>
          <SelectTrigger className="lg:w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Pagos: todos</SelectItem>
            {Object.entries(stateLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            <SelectItem value="sin_datos">Sin datos de cobro</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex gap-2 lg:ml-auto">
        <Button
          variant="outline" size="sm" className="gap-2"
          onClick={() => selectedIds.length ? openNotify(selectedIds) : openNotify(filteredPlayers.map((p) => p.id), false)}
        >
          <Send className="w-4 h-4" />Notificar{selectedIds.length ? ` (${selectedIds.length})` : ""}
        </Button>
        <Button variant="outline" size="sm" className="gap-2" disabled={exporting} onClick={exportPlayers}>
          {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}Exportar
        </Button>
      </div>
    </div>
  );

  const kpis = [
    { label: "Ingresos del mes", value: money(monthRevenue), icon: DollarSign, color: "kpi-green" },
    { label: "Saldo por pagar", value: money(totalDebt), icon: AlertTriangle, color: "kpi-red" },
    { label: "Deportistas con deuda", value: `${debtorCount} / ${players.length}`, icon: Wallet, color: "kpi-amber" },
    { label: "Matrícula pendiente", value: String(withoutEnrollment), icon: GraduationCap, color: "kpi-blue" },
  ];

  return (
    <DashboardLayout>
      {/* Solo para quien no entra a Deportistas (auxiliar): allí está el mismo aviso. Sale debajo de los botones de la cabecera. */}
      {!canAccessPath(user, "/players") && (
        <CategoryAgeNotice
          className="sm:top-36 lg:top-24"
          players={players.flatMap((p) => outOfRange(p) ?? [])}
          onChanged={() => { reload(); }}
        />
      )}
      <div className="p-4 sm:p-6 lg:p-8 space-y-5">

        {/* Cabecera */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h1 className="text-2xl sm:text-3xl font-display font-bold">Pagos</h1>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="gap-2" disabled={!ready} onClick={() => setManualPickerOpen(true)}>
              <Banknote className="w-4 h-4" /> Registrar pago
            </Button>
            <Button className="gap-2" disabled={!ready} onClick={() => setCustomOpen(true)}>
              <Plus className="w-4 h-4" /> Cobro personalizado
            </Button>
          </div>
        </div>

        {/* Loading global */}
        {loading && (
          <div className="flex items-center justify-center py-12 gap-3 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Cargando datos…</span>
          </div>
        )}

        {!loading && !ready && (
          <Card role="alert" className="flex flex-col items-center gap-3 p-8 text-center">
            <AlertTriangle className="w-5 h-5 text-destructive" />
            <div>
              <p className="font-semibold">No se pudieron cargar todos los datos de Pagos</p>
              <p className="text-sm text-muted-foreground">No mostramos cifras incompletas.</p>
            </div>
            <Button variant="outline" onClick={retryLoad}>Reintentar</Button>
          </Card>
        )}

        {ready && (
          <>
            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {kpis.map((kpi) => (
                <Card key={kpi.label} className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground uppercase tracking-wide">{kpi.label}</p>
                      <p className="text-lg sm:text-2xl font-bold mt-2 truncate">{kpi.value}</p>
                    </div>
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                      style={{ background: `hsl(var(--${kpi.color}) / 0.15)` }}
                    >
                      <kpi.icon className="w-4 h-4" style={{ color: `hsl(var(--${kpi.color}))` }} />
                    </div>
                  </div>
                </Card>
              ))}
            </div>

            {/* Deuda: lo vencido y los cobros enviados sin pagar */}
            {debtorCount > 0 && (
              <Card role="region" aria-label="Deuda por pagar" className="px-4 pt-2.5 pb-1.5 border-destructive/30 bg-destructive/5">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <p className="flex items-center gap-2 font-semibold">
                    <AlertTriangle className="w-4 h-4 text-destructive flex-shrink-0" />
                    {playersLabel(debtorCount)} con deuda
                  </p>
                  <p className="font-semibold whitespace-nowrap">Total: {money(totalDebt)}</p>
                </div>
                <ul className="mt-1 divide-y divide-destructive/15 md:flex md:divide-y-0 md:divide-x">
                  {debtGroups.map((group) => (
                    <li key={group.tab} className="flex flex-1 min-w-0 items-center gap-2 md:px-4 md:first:pl-0 md:last:pr-0">
                      <button
                        type="button"
                        title={`Ver ${group.label.toLowerCase()}`}
                        onClick={() => openDebtTab(group.tab)}
                        className="group flex-1 min-w-0 min-h-11 py-1 text-left"
                      >
                        <span className="block text-sm font-medium leading-tight group-hover:underline">{group.label}</span>
                        <span className="block text-xs text-muted-foreground">
                          {playersLabel(group.players)} · <span className="font-semibold text-foreground whitespace-nowrap">{money(group.amount)}</span>
                        </span>
                      </button>
                      <Button
                        variant="ghost" size="sm"
                        className="h-11 md:h-8 px-2 gap-1.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                        aria-label={`Notificar ${group.label.toLowerCase()}`}
                        onClick={() => group.tab === "memberships"
                          ? openNotify(overduePlayers.map((p) => p.id))
                          : setChargesNotice(group)}
                      >
                        <Send className="w-3.5 h-3.5" /><span className="md:max-xl:hidden">Notificar</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {incompleteCount > 0 && (
              <Card className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
                <p>
                  <span className="font-semibold">{playersLabel(incompleteCount)}</span> sin fecha de pago, matrícula o mensualidad definida.
                </p>
                <Button
                  variant="ghost" size="sm"
                  onClick={() => { setPaymentFilter("sin_datos"); openDebtTab("memberships"); }}
                >
                  Ver y completar
                </Button>
              </Card>
            )}

            {whatsapp && (
              <WhatsappUsageBar
                summary={whatsapp}
                onAudit={() => openDebtTab("whatsapp")}
                onSettlements={() => setSettlementsOpen(true)}
              />
            )}

            <Tabs ref={tabsRef} value={tab} onValueChange={setTab} className="space-y-4 scroll-mt-4">
              <TabsList className="w-full sm:w-auto overflow-x-auto justify-start">
                <TabsTrigger value="memberships">Membresías</TabsTrigger>
                <TabsTrigger value="enrollments">Matrículas</TabsTrigger>
                <TabsTrigger value="custom">Personalizados</TabsTrigger>
                <TabsTrigger value="premium">Premium</TabsTrigger>
                <TabsTrigger value="history">Historial</TabsTrigger>
                <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
              </TabsList>

              {/* ── MEMBRESÍAS ── */}
              <TabsContent value="memberships" ref={membershipsPagination.listRef} className="scroll-mt-20">
                <Card className="p-4 sm:p-6">
                  {filtersBar}
                  {filteredPlayers.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-10">
                      No hay deportistas confirmados.
                    </p>
                  ) : (
                    <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                      <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 px-4 text-sm">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <Checkbox checked={allSelected} onCheckedChange={toggleAll} aria-label="Seleccionar todos" />
                          Seleccionar todos ({filteredPlayers.length})
                        </label>
                        {selectedIds.length > 0 && (
                          <>
                            <span className="text-muted-foreground">{selectedIds.length} seleccionado(s)</span>
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setSelectedIds([])}>
                              Quitar selección
                            </Button>
                          </>
                        )}
                      </div>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-8" />
                            <TableHead>Deportista</TableHead>
                            <TableHead>Categoría</TableHead>
                            <TableHead>Mensualidad</TableHead>
                            <TableHead>Próximo vencimiento</TableHead>
                            <TableHead>Estado</TableHead>
                            <TableHead className="text-right">Acciones</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {membershipsPagination.slice(filteredPlayers).map((player) => {
                            const s = summaryOf(player.id);
                            return (
                              <TableRow key={player.id}>
                                <TableCell>
                                  <Checkbox
                                    checked={selectedIds.includes(player.id)}
                                    onCheckedChange={() => toggleSelect(player.id)}
                                    aria-label={`Seleccionar ${player.full_name}`}
                                  />
                                </TableCell>
                                <TableCell>
                                  <div className="flex items-center gap-2">
                                    {player.photo ? (
                                      <img src={player.photo} alt="" className="w-7 h-7 rounded-full object-cover flex-shrink-0" />
                                    ) : (
                                      <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary flex-shrink-0">
                                        {player.full_name.charAt(0)}
                                      </div>
                                    )}
                                    <div>
                                      <p className="font-medium leading-tight">{player.full_name}</p>
                                      <p className="text-xs text-muted-foreground">{player.document_id}</p>
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <Badge variant="outline">{player.category?.name ?? "—"}</Badge>
                                </TableCell>
                                <TableCell className="font-semibold">
                                  {feeLabel(player.billing?.monthly_fee)}
                                </TableCell>
                                <TableCell className="text-sm whitespace-nowrap">
                                  {s.overdue.length
                                    ? <span className="text-destructive">{s.overdue.length} mes(es) · {money(s.debt)}</span>
                                    : s.next ? formatDate(s.next.dueDate) : "—"}
                                </TableCell>
                                <TableCell>
                                  {paymentStateBadge(s.state)}
                                  {s.reason && <p className="mt-1 max-w-48 text-[11px] leading-tight text-muted-foreground">{s.reason}</p>}
                                  {s.owedNote && <p className="mt-1 max-w-48 text-[11px] leading-tight text-muted-foreground">{s.owedNote}</p>}
                                </TableCell>
                                <TableCell className="text-right whitespace-nowrap">
                                  <Button
                                    variant="ghost" size="sm"
                                    aria-label={`Historial de ${player.full_name}`}
                                    onClick={() => setHistoryPlayer(player)}
                                  >
                                    <History className="w-4 h-4" />
                                  </Button>
                                  <Button
                                    variant="ghost" size="sm"
                                    aria-label={`Notificar a ${player.full_name}`}
                                    onClick={() => openNotify([player.id])}
                                  >
                                    <Send className="w-4 h-4" />
                                  </Button>
                                  {!s.incomplete && (
                                    <Button
                                      variant="ghost" size="sm"
                                      aria-label={`Fecha y valores de ${player.full_name}`}
                                      title="Fecha y valores de cobro"
                                      onClick={() => setBillingPlayer(player)}
                                    >
                                      <CalendarCog className="w-4 h-4" />
                                    </Button>
                                  )}
                                  {s.incomplete && (
                                    <Button size="sm" className="ml-1 gap-1" onClick={() => setBillingPlayer(player)}>
                                      <CalendarCog className="w-3.5 h-3.5" />
                                      {player.billing?.first_payment_date ? "Completar valores" : "Asignar fecha"}
                                    </Button>
                                  )}
                                  {(!s.incomplete || s.schedule.length > 0) && (
                                    <Button
                                      variant="outline" size="sm" className="ml-1 gap-1"
                                      onClick={() => openManual(player)}
                                      disabled={!s.schedule.length}
                                    >
                                      <Banknote className="w-3.5 h-3.5" />Registrar pago
                                    </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                  <ListPagination pagination={membershipsPagination} label="deportistas" />
                </Card>
              </TabsContent>

              {/* ── MATRÍCULAS ── */}
              <TabsContent value="enrollments" ref={enrollmentsPagination.listRef} className="scroll-mt-20">
                <Card className="p-4 sm:p-6">
                  <div className="mb-4">
                    <h2 className="font-display font-semibold text-lg">Control de matrículas</h2>
                    <p className="text-sm text-muted-foreground">Se renueva cada año, en el aniversario de la primera fecha de pago.</p>
                  </div>
                  {filtersBar}
                  <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Deportista</TableHead>
                          <TableHead>Categoría</TableHead>
                          <TableHead>Valor</TableHead>
                          <TableHead>Próximo vencimiento</TableHead>
                          <TableHead>Último cobro</TableHead>
                          <TableHead>Estado</TableHead>
                          <TableHead className="text-right">Acciones</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {enrollmentsPagination.slice(filteredPlayers).map((player) => {
                          const s = summaryOf(player.id);
                          const lastEnroll = paymentsFor(player.id)
                            .filter((p) => p.type === "enrollment")
                            .sort(newestFirst)[0];
                          const next = s.nextEnrollment;
                          const fee = player.billing?.enrollment_fee ?? 0;
                          const open = s.enrollmentDue[0];
                          return (
                            <TableRow key={player.id}>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  {player.photo ? (
                                    <img src={player.photo} alt="" className="w-7 h-7 rounded-full object-cover" />
                                  ) : (
                                    <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary">
                                      {player.full_name.charAt(0)}
                                    </div>
                                  )}
                                  <span className="font-medium">{player.full_name}</span>
                                </div>
                              </TableCell>
                              <TableCell><Badge variant="outline">{player.category?.name ?? "—"}</Badge></TableCell>
                              <TableCell className="font-semibold">{feeLabel(player.billing?.enrollment_fee)}</TableCell>
                              <TableCell className={`text-sm whitespace-nowrap ${next?.overdue ? "text-destructive" : ""}`}>
                                {next ? formatDate(next.due_date) : "—"}
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                                {lastEnroll
                                  ? <>
                                    {lastEnroll.period} · {money(lastEnroll.amount)}
                                    {" · "}
                                    <Badge className={`text-[10px] ${statusColors[lastEnroll.status]}`}>
                                      {lastEnroll.status_display}
                                    </Badge>
                                  </>
                                  : "—"}
                              </TableCell>
                              <TableCell>{enrollmentBadge(s.enrollmentPaid)}</TableCell>
                              <TableCell className="text-right whitespace-nowrap">
                                {open ? isPayable(open) && (
                                  <Button variant="outline" size="sm" className="mr-1 gap-1" onClick={() => openManual(player, open)}>
                                    <Banknote className="w-3.5 h-3.5" />Registrar pago
                                  </Button>
                                ) : next?.chargeable && fee > 0 && (
                                  <Button
                                    variant="outline" size="sm" className="mr-1 gap-1"
                                    onClick={() => openManual(player, undefined, { period: next.period, amount: fee })}
                                  >
                                    <Banknote className="w-3.5 h-3.5" />Registrar pago
                                  </Button>
                                )}
                                {next?.chargeable && fee > 0 && (!open || isPayable(open)) && (
                                  <Button size="sm" onClick={() => setRenewPlayer(player)}>Cobrar matrícula</Button>
                                )}
                                {player.billing?.enrollment_fee == null && (
                                  <Button size="sm" className="gap-1" onClick={() => setBillingPlayer(player)}>
                                    <CalendarCog className="w-3.5 h-3.5" />Asignar valor
                                  </Button>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                  <ListPagination pagination={enrollmentsPagination} label="deportistas" />
                </Card>
              </TabsContent>

              {/* ── PERSONALIZADOS ── */}
              <TabsContent value="custom" ref={customPagination.listRef} className="scroll-mt-20">
                <Card className="p-4 sm:p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <div>
                      <h2 className="font-display font-semibold text-lg">Cobros personalizados</h2>
                      <p className="text-sm text-muted-foreground">Uniformes, torneos, viajes y otros conceptos.</p>
                    </div>
                    <Button className="gap-2" onClick={() => setCustomOpen(true)}>
                      <Plus className="w-4 h-4" />Nuevo
                    </Button>
                  </div>
                  {chargesTable("custom", customCharges, customPagination)}
                </Card>
              </TabsContent>

              {/* ── PREMIUM ── */}
              <TabsContent value="premium" ref={premiumPagination.listRef} className="scroll-mt-20">
                <Card className="p-4 sm:p-6">
                  <div className="mb-4">
                    <h2 className="font-display font-semibold text-lg">Contenido Premium</h2>
                    <p className="text-sm text-muted-foreground">
                      Planes que eligen los deportistas en Contenido. Uno pendiente no cuenta como deuda.
                    </p>
                  </div>
                  {chargesTable("premium", premiumCharges, premiumPagination)}
                </Card>
              </TabsContent>

              {/* ── HISTORIAL ── */}
              <TabsContent value="history" ref={historyPagination.listRef} className="scroll-mt-20">
                <Card className="p-4 sm:p-6">
                  <div className="flex justify-end mb-4">
                    <Button variant="outline" className="gap-2" disabled={exporting} onClick={exportHistory}>
                      {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}Exportar
                    </Button>
                  </div>
                  <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Referencia</TableHead>
                          <TableHead>Deportista</TableHead>
                          <TableHead>Tipo</TableHead>
                          <TableHead>Periodo</TableHead>
                          <TableHead>Monto</TableHead>
                          <TableHead>Estado</TableHead>
                          <TableHead>Medio</TableHead>
                          <TableHead>Fecha pago</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {historyPagination.slice(history).map((p) => (
                          <TableRow key={p.id}>
                            <TableCell className="font-mono text-xs">{p.reference}</TableCell>
                            <TableCell className="font-medium">{p.player.full_name}</TableCell>
                            <TableCell><Badge variant="outline">{typeLabels[p.type]}</Badge></TableCell>
                            <TableCell className="text-sm">
                              {p.type === "monthly" && p.period ? periodLabel(p.period) : p.period || "—"}
                            </TableCell>
                            <TableCell className="font-semibold">{money(p.amount)}</TableCell>
                            <TableCell>
                              <Badge className={statusColors[p.status]}>{p.status_display}</Badge>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {methodBadge(p.method)}
                              {p.recorded_by && (
                                <p className="text-[10px] text-muted-foreground mt-0.5">Registrado por {p.recorded_by.full_name}</p>
                              )}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                              {p.paid_at ? formatDate(p.paid_at) : "—"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <ListPagination pagination={historyPagination} label="cobros" />
                </Card>
              </TabsContent>

              {/* ── WHATSAPP ── */}
              <TabsContent value="whatsapp">
                <WhatsappRemindersPanel onRefresh={loadWhatsapp} />
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>

      {/* ── DIÁLOGO: historial del jugador ── */}
      <Dialog open={!!historyPlayer} onOpenChange={(open) => !open && setHistoryPlayer(null)}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          {historyPlayer && (
            <>
              <DialogHeader>
                <DialogTitle>{historyPlayer.full_name}</DialogTitle>
                <DialogDescription>
                  {historyPlayer.category?.name ?? "Sin categoría"} · {historyPlayer.document_id}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                {paymentsFor(historyPlayer.id).length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-6">Sin cobros registrados</p>
                )}
                {paymentsFor(historyPlayer.id)
                  .sort((a, b) => b.created_at.localeCompare(a.created_at))
                  .map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-3 p-3 rounded-lg border">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          {p.type === "monthly" && p.period ? `Mensualidad ${periodLabel(p.period)}` : p.concept}
                        </p>
                        <p className="text-xs text-muted-foreground font-mono">{p.reference}</p>
                        {p.months?.length > 1 && (
                          <p className="text-xs text-muted-foreground">{p.months.map(periodLabel).join(", ")}</p>
                        )}
                        {p.recorded_by && (
                          <p className="text-xs text-muted-foreground">
                            Registrado por {p.recorded_by.full_name}
                            {p.paid_at ? ` · ${formatDate(p.paid_at)}` : ""}
                            {p.transfer_reference ? ` · Ref. ${p.transfer_reference}` : ""}
                          </p>
                        )}
                        {p.admin_note && <p className="text-xs text-muted-foreground italic">{p.admin_note}</p>}
                      </div>
                      <div className="text-right flex-shrink-0 space-y-1">
                        <p className="text-sm font-semibold">{money(p.amount_in_cents / 100)}</p>
                        <div className="flex gap-1 justify-end">
                          {methodBadge(p.method)}
                          <Badge className={`text-[10px] ${statusColors[p.status]}`}>{p.status_display}</Badge>
                        </div>
                        {isAdmin && p.method !== "wompi" && p.status === "approved" && (
                          <Button
                            variant="ghost" size="sm" className="h-7 gap-1 text-destructive"
                            disabled={voidingId === p.id}
                            onClick={() => voidManualPayment(p)}
                          >
                            {voidingId === p.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Ban className="w-3 h-3" />}
                            Anular
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── DIÁLOGO: matrícula ── */}
      <Dialog open={!!renewPlayer} onOpenChange={(open) => !open && setRenewPlayer(null)}>
        <DialogContent className="sm:max-w-sm">
          {renewPlayer && (() => {
            const { nextEnrollment, enrollmentDue: [open] } = summaryOf(renewPlayer.id);
            const fee = renewPlayer.billing?.enrollment_fee ?? 0;
            return (
              <>
                <DialogHeader>
                  <DialogTitle>Cobrar matrícula {nextEnrollment?.period}</DialogTitle>
                  <DialogDescription>{renewPlayer.full_name}</DialogDescription>
                </DialogHeader>
                <p className="text-3xl font-display font-bold text-center">{money(fee)}</p>
                {open?.status === "pending" && open.period === nextEnrollment?.period && open.amount !== fee && (
                  <p className="text-sm text-muted-foreground">
                    Reemplaza el cobro pendiente de {money(open.amount)}, que queda anulado.
                  </p>
                )}
                <Button className="w-full gap-2" disabled={renewLoading} onClick={sendEnrollmentCharge}>
                  {renewLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Enviar notificación
                </Button>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* ── DIÁLOGO: fecha y valores de cobro ── */}
      {billingPlayer && (
        <PlayerBillingDialog
          name={billingPlayer.full_name}
          playerId={billingPlayer.id}
          billing={billingPlayer.billing}
          paidPeriods={summaryOf(billingPlayer.id).paidPeriods}
          onClose={() => setBillingPlayer(null)}
          onSaved={reload}
        />
      )}

      {/* ── DIÁLOGO: cobro personalizado ── */}
      <Dialog open={customOpen} onOpenChange={setCustomOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cobro personalizado</DialogTitle>
            <DialogDescription>Uniforme, torneo, viaje u otro concepto</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Deportista</Label>
              <Select value={customForm.playerId} onValueChange={(v) => setCustomForm({ ...customForm, playerId: v })}>
                <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
                <SelectContent>
                  {players.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.full_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Concepto</Label>
              <Input
                placeholder="Ej. Uniforme, torneo, viaje"
                value={customForm.concept}
                onChange={(e) => setCustomForm({ ...customForm, concept: e.target.value })}
              />
            </div>
            <div>
              <Label>Monto (COP)</Label>
              <Input
                type="number"
                placeholder="120000"
                value={customForm.amount}
                onChange={(e) => setCustomForm({ ...customForm, amount: e.target.value })}
              />
            </div>
            <div>
              <Label>Notas (opcional)</Label>
              <Input
                placeholder="Descripción adicional"
                value={customForm.notes}
                onChange={(e) => setCustomForm({ ...customForm, notes: e.target.value })}
              />
            </div>
            <Button className="w-full gap-2" onClick={saveCustomPayment} disabled={customLoading}>
              {customLoading
                ? <Loader2 className="w-4 h-4 animate-spin" />
                : <Send className="w-4 h-4" />}
              Enviar notificación
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── DIÁLOGO: confirmar avisos de cobros ya enviados ── */}
      <Dialog open={!!chargesNotice} onOpenChange={(open) => !open && !notifyLoading && setChargesNotice(null)}>
        <DialogContent className="sm:max-w-sm">
          {chargesNotice && (() => {
            const sendable = chargesNotice.charges.filter(isPayable);
            const inProgress = chargesNotice.charges.length - sendable.length;
            const recipients = new Set(sendable.map((p) => p.player.id)).size;
            return (
              <>
                <DialogHeader>
                  <DialogTitle>Notificar {chargesNotice.label.toLowerCase()}</DialogTitle>
                  <DialogDescription>
                    {sendable.length > 0
                      ? `${playersLabel(recipients)} ${recipients === 1 ? "recibirá" : "recibirán"} en su cuenta un aviso por cada cobro pendiente. No se crean cobros nuevos.`
                      : "No hay cobros para avisar."}
                  </DialogDescription>
                </DialogHeader>
                {sendable.length > 0 && (
                  <p className="flex justify-between text-sm">
                    <span>{sendable.length} {sendable.length === 1 ? "aviso" : "avisos"}</span>
                    <span className="font-semibold">{money(sumAmount(sendable))}</span>
                  </p>
                )}
                {inProgress > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {inProgress === 1
                      ? "1 cobro tiene un pago en línea en proceso y no se avisará."
                      : `${inProgress} cobros tienen un pago en línea en proceso y no se avisarán.`}
                  </p>
                )}
                <Button className="w-full gap-2" disabled={notifyLoading || !sendable.length} onClick={() => sendChargeNotices(sendable)}>
                  {notifyLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Enviar avisos
                </Button>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* ── DIÁLOGO: elegir deportista para registrar pago ── */}
      <Dialog open={manualPickerOpen} onOpenChange={setManualPickerOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Registrar pago</DialogTitle>
            <DialogDescription>Pago recibido en efectivo o por transferencia</DialogDescription>
          </DialogHeader>
          <div>
            <Label>Deportista</Label>
            <Select
              value=""
              onValueChange={(id) => {
                const player = players.find((p) => p.id === id);
                setManualPickerOpen(false);
                if (player) openManual(player);
              }}
            >
              <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
              <SelectContent>
                {players.filter((p) => summaryOf(p.id).schedule.length).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.full_name}{summaryOf(p.id)?.overdue.length ? ` · ${summaryOf(p.id)!.overdue.length} en mora` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── DIÁLOGO: registrar pago en efectivo / transferencia ── */}
      <Dialog open={!!manualTarget} onOpenChange={(open) => !open && setManualTarget(null)}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          {manualTarget && (() => {
            const { player, payment, enrollment } = manualTarget;
            const single = payment || enrollment;
            const fee = player.billing?.monthly_fee ?? 0;
            const unpaid = summaryOf(player.id)?.schedule.filter((m) => !m.paid) ?? [];
            const total = payment ? payment.amount_in_cents / 100 : enrollment ? enrollment.amount : manualMonths.length * fee;
            return (
              <>
                <DialogHeader>
                  <DialogTitle>Registrar pago</DialogTitle>
                  <DialogDescription>
                    {player.full_name} · {payment ? payment.concept : enrollment ? `Matrícula ${enrollment.period}` : "Mensualidades"}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  {!single && (
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <Label>Meses que paga</Label>
                        <button
                          type="button"
                          className="text-xs text-primary"
                          onClick={() => setManualMonths(
                            manualMonths.length === unpaid.length ? [] : unpaid.map((m) => m.period),
                          )}
                        >
                          {manualMonths.length === unpaid.length ? "Ninguno" : "Todos"}
                        </button>
                      </div>
                      {unpaid.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No hay mensualidades pendientes.</p>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          {unpaid.map((m) => (
                            <label
                              key={m.period}
                              className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer text-sm ${manualMonths.includes(m.period) ? "border-primary bg-primary/10" : ""}`}
                            >
                              <Checkbox
                                checked={manualMonths.includes(m.period)}
                                onCheckedChange={() =>
                                  setManualMonths((prev) =>
                                    prev.includes(m.period) ? prev.filter((x) => x !== m.period) : [...prev, m.period],
                                  )}
                                aria-label={`Mes ${periodLabel(m.period)}`}
                              />
                              <span className="flex-1">
                                <span className="capitalize">{periodLabel(m.period)}</span>
                                <span className="block text-[11px] text-muted-foreground">{money(fee)}</span>
                              </span>
                              {m.overdue && <span className="text-[10px] text-destructive font-semibold">MORA</span>}
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <Label>Medio de pago</Label>
                    <div className="grid grid-cols-2 gap-2 mt-1">
                      {(["cash", "transfer"] as const).map((method) => (
                        <Button
                          key={method}
                          type="button"
                          variant={manualForm.method === method ? "default" : "outline"}
                          onClick={() => setManualForm({ ...manualForm, method })}
                        >
                          {methodLabels[method]}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {manualForm.method === "transfer" && (
                    <div>
                      <Label htmlFor="manual-reference">Referencia de la transferencia</Label>
                      <Input
                        id="manual-reference"
                        placeholder="Ej. comprobante Bancolombia / Nequi"
                        maxLength={100}
                        value={manualForm.reference}
                        onChange={(e) => setManualForm({ ...manualForm, reference: e.target.value })}
                      />
                    </div>
                  )}

                  <div>
                    <Label htmlFor="manual-date">Fecha del pago</Label>
                    <Input
                      id="manual-date"
                      type="date"
                      max={todayISO()}
                      value={manualForm.date}
                      onChange={(e) => setManualForm({ ...manualForm, date: e.target.value })}
                    />
                  </div>

                  <div>
                    <Label htmlFor="manual-note">Nota (opcional)</Label>
                    <Input
                      id="manual-note"
                      placeholder="Ej. pagó el acudiente en la sede"
                      maxLength={500}
                      value={manualForm.note}
                      onChange={(e) => setManualForm({ ...manualForm, note: e.target.value })}
                    />
                  </div>

                  <div className="p-4 rounded-lg border text-center">
                    <p className="text-xs uppercase text-muted-foreground">
                      Total{single ? "" : ` · ${manualMonths.length} mes(es)`}
                    </p>
                    <p className="text-3xl font-display font-bold mt-1">{money(total)}</p>
                  </div>

                  <Button
                    className="w-full gap-2"
                    onClick={submitManual}
                    disabled={manualLoading || (!single && !manualMonths.length)}
                  >
                    {manualLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    Marcar como pagado
                  </Button>
                  <p className="text-xs text-muted-foreground text-center">
                    El acudiente verá el pago reflejado de inmediato y recibirá un aviso en la app.
                  </p>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {settlementsOpen && whatsapp && (
        <WhatsappSettlementsDialog
          balance={whatsapp.balance} onClose={() => setSettlementsOpen(false)}
        />
      )}

      {/* ── DIÁLOGO: notificación ── */}
      <Dialog open={!!notifyTarget} onOpenChange={(open) => !open && !notifyLoading && setNotifyTarget(null)}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Enviar notificación</DialogTitle>
            <DialogDescription>{notifyTarget?.ids.length} de {notifyTarget?.recipients.length} seleccionado(s)</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 min-w-0">
            {notifyTarget && (
              <NotifyRecipients
                recipients={notifyTarget.recipients} selected={notifyTarget.ids}
                recentOf={recentNotice} disabled={notifyLoading}
                onChange={(ids) => setNotifyTarget({ ...notifyTarget, ids })}
                onPhoneChange={isAdmin ? correctPhone : undefined}
                onEditingChange={setEditingPhone}
              />
            )}
            <div className="space-y-1">
              <div className="flex gap-4">
                <label className={`flex items-center gap-2 text-sm ${EMAIL_AVAILABLE ? "" : "text-muted-foreground cursor-not-allowed"}`}>
                  <Checkbox
                    checked={channels.email} disabled={!EMAIL_AVAILABLE} aria-label="Correo"
                    onCheckedChange={(on) => setChannels({ ...channels, email: on === true })}
                  />
                  <Mail className="w-4 h-4" />Correo{!EMAIL_AVAILABLE && " (no disponible)"}
                </label>
                <label className={`flex items-center gap-2 text-sm ${whatsapp?.configured ? "" : "text-muted-foreground cursor-not-allowed"}`}>
                  <Checkbox
                    checked={channels.whatsapp} disabled={!whatsapp?.configured} aria-label="WhatsApp"
                    onCheckedChange={(on) => setChannels({ ...channels, whatsapp: on === true })}
                  />
                  <MessageCircle className="w-4 h-4" />WhatsApp
                </label>
              </div>
              {!whatsapp?.configured && (
                <p className="text-xs text-muted-foreground">WhatsApp no está disponible: falta configurarlo en el servidor.</p>
              )}
            </div>
            {channels.email && (
              <div>
                <Label htmlFor="notify-message">Mensaje del correo</Label>
                <Textarea id="notify-message" rows={5} value={notifyMessage} onChange={(e) => setNotifyMessage(e.target.value)} />
                <p className="text-xs text-muted-foreground mt-1">Usa {"{acudiente}"}, {"{deportista}"} y {"{saldo}"}.</p>
              </div>
            )}
            {channels.whatsapp && whatsapp && (
              <div className="rounded-lg border p-3 space-y-2">
                <p className="text-sm">
                  {whatsapp.template.replace("{{1}}", "{acudiente}").replace("{{2}}", "{deportista}").replace("{{3}}", "{saldo}")}
                </p>
                <p className="text-xs text-muted-foreground">
                  Texto fijo, aprobado por WhatsApp. Solo llega a quienes tienen mensualidades vencidas:{" "}
                  <b className="text-foreground">{whatsappCount} mensaje(s) · hasta {money(whatsappCount * whatsapp.unit_cost)}</b>
                </p>
                {recentCount > 0 && (
                  <p role="status" className="text-xs text-[hsl(var(--kpi-amber))]">
                    {recentCount === 1 ? "A 1 acudiente ya se le avisó" : `A ${recentCount} acudientes ya se les avisó`} hace
                    poco: para no molestar ni cobrar doble, no se repite todavía.
                  </p>
                )}
              </div>
            )}
            {editingPhone && (
              <p role="alert" className="text-xs text-[hsl(var(--kpi-amber))]">
                Guarda o cancela el cambio de celular antes de enviar.
              </p>
            )}
            <Button className="w-full gap-2" onClick={sendNotification} disabled={notifyLoading || editingPhone || !notifyTarget?.ids.length || !(channels.email || (channels.whatsapp && whatsappCount > 0))}>
              {notifyLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {channels.whatsapp && !channels.email && whatsapp && whatsappCount > 0
                ? `Enviar ${whatsappCount} WhatsApp · ${money(whatsappCount * whatsapp.unit_cost)}`
                : "Enviar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
