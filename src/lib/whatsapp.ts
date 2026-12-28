import api from "@/lib/api";
import { fetchAllPages } from "@/lib/pagination";

/** Recordatorios de mensualidad por WhatsApp (`/whatsapp/reminders/`: envía el club, Cerebiia consulta). */

export type ReminderGroup = "in_progress" | "sent" | "error";

export interface WhatsappSummary {
  /** false si el servidor no tiene credenciales de WhatsApp */
  configured: boolean;
  unit_cost: number;
  /** Texto aprobado por Meta, con {{1}} acudiente, {{2}} deportista y {{3}} saldo */
  template: string;
  total_messages: number;
  total_cost: number;
  /** Pagado a Cerebiia, sin los pagos anulados */
  paid_cost: number;
  /** Consumo menos pagos; negativo si quedó saldo a favor */
  balance: number;
  month_messages: number;
  month_cost: number;
  in_progress: number;
  sent: number;
  error: number;
  /** Avisados hace poco: el servidor no les repite hasta `available_at` */
  recent?: { player_id: string; phone: string; created_at: string; available_at: string }[];
}

export interface WhatsappReminder {
  id: string;
  created_at: string;
  player_name: string;
  guardian_name: string;
  phone: string;
  periods: string[];
  amount_due: number;
  message: string;
  status_display: string;
  group: ReminderGroup;
  error_message: string;
  /** Pesos que suma al consumo: 0 en cola o con error */
  cost: number;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  requested_by_name: string;
}

/** Pago del club a Cerebiia por la mensajería */
export interface WhatsappSettlement {
  id: string;
  amount: number;
  paid_on: string;
  reference: string;
  recorded_by_name: string;
  voided_at: string | null;
  voided_by_name: string;
}

export interface ReminderResult {
  total: number;
  queued: number;
  failed: number;
  skipped_not_due: number;
  skipped_recent: number;
}

const URL = "/whatsapp/reminders/";

export const fetchWhatsappSummary = async () => (await api.get<WhatsappSummary>(`${URL}summary/`)).data;

export const fetchReminders = async (params: { page: number; page_size: number; group?: string; search?: string }) =>
  (await api.get<{ count: number; results: WhatsappReminder[] }>(URL, { params })).data;

export const sendReminders = async (playerIds: string[]) =>
  (await api.post<ReminderResult>(URL, { player_ids: playerIds })).data;

/** Pide al servidor retomar los envíos que quedaron a medias; los estados los avisa Meta */
export const syncReminders = async () => { await api.post(`${URL}sync/`); };

/** Corrige el celular del acudiente (solo admin); devuelve el número como quedó guardado */
export const updateGuardianPhone = async (playerId: string, phone: string) =>
  (await api.patch<{ phone: string }>(`/whatsapp/guardian-phone/${playerId}/`, { phone })).data.phone;

const SETTLEMENTS_URL = "/whatsapp/settlements/";

export const fetchSettlements = () => fetchAllPages<WhatsappSettlement>(SETTLEMENTS_URL);
export const createSettlement = async (input: Pick<WhatsappSettlement, "amount" | "paid_on" | "reference">) => {
  await api.post(SETTLEMENTS_URL, input);
};
export const voidSettlement = async (id: string) => { await api.post(`${SETTLEMENTS_URL}${id}/void/`); };

export const describeResult = (r: ReminderResult) => [
  r.queued ? `${r.queued} WhatsApp en proceso de envío` : "",
  r.failed ? `${r.failed} con error` : "",
  r.skipped_not_due ? `${r.skipped_not_due} sin mensualidades vencidas` : "",
  r.skipped_recent ? `${r.skipped_recent} sin repetir: ya se le(s) avisó hace poco` : "",
].filter(Boolean).join(" · ");
