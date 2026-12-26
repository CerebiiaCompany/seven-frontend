/** Fecha y valores de cobro de un deportista (`/players/` y `PUT /payments/billing/{id}/`). */
export interface PlayerBilling {
  /** `null` en la fecha o en un valor = sin definir; valor 0 = no paga ese concepto */
  first_payment_date: string | null;
  enrollment_fee: number | null;
  monthly_fee: number | null;
  awaiting_first_payment: boolean;
  /** La matrícula sin pagar más antigua; `chargeable` = ya se puede cobrar */
  next_enrollment: { period: string; due_date: string; overdue: boolean; chargeable: boolean } | null;
}

export interface ScheduleItem {
  period: string;
  dueDate: Date;
  paid: boolean;
  overdue: boolean;
}

export const pad = (n: number) => String(n).padStart(2, "0");

/** Falta la fecha o alguno de los valores: lo tiene que completar el club */
export const hasBillingGaps = (billing: PlayerBilling | null | undefined) =>
  !billing?.first_payment_date || billing.enrollment_fee == null || billing.monthly_fee == null;

/** Debe la matrícula: la del primer pago o una renovación vencida */
export const enrollmentOwed = ({ first_payment_date, next_enrollment }: PlayerBilling) =>
  !!next_enrollment && (next_enrollment.overdue || next_enrollment.period === first_payment_date?.slice(0, 4));

/** `PlayerPaymentStatusService.DUE_WINDOW_DAYS` del backend: desde cuántos días antes se cuenta como pendiente */
const DUE_WINDOW_DAYS = 5;

/** Ya venció o vence dentro de la ventana de pago */
export const isDueSoon = (due: Date | string, now = new Date()) =>
  (typeof due === "string" ? new Date(`${due}T00:00:00`) : due)
    <= new Date(now.getFullYear(), now.getMonth(), now.getDate() + DUE_WINDOW_DAYS);

/**
 * Mensualidades desde la primera fecha de pago, el mismo día de cada mes (o el último
 * si es más corto). Misma regla que `PlayerPaymentStatusService` del backend: la que
 * vence hoy todavía no está vencida.
 */
export const buildSchedule = (
  firstDate: string,
  paidPeriods: Set<string>,
  now = new Date(),
  monthsAhead = 3,
): ScheduleItem[] => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [startYear, startMonth, dueDay] = firstDate.split("-").map(Number);
  const start = startYear * 12 + startMonth - 1;
  const last = Math.max(today.getFullYear() * 12 + today.getMonth(), start) + monthsAhead;

  const schedule: ScheduleItem[] = [];
  for (let index = start; index <= last; index++) {
    const year = Math.floor(index / 12);
    const month = index % 12;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const dueDate = new Date(year, month, Math.min(dueDay, lastDay));
    const period = `${year}-${pad(month + 1)}`;
    const paid = paidPeriods.has(period);
    schedule.push({ period, dueDate, paid, overdue: !paid && dueDate < today });
  }
  return schedule;
};
