import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import type { Payment, PaymentType } from "@/pages/Payments";

/**
 * Egresos del club (`/finance/expenses/`, solo rol admin).
 *
 * Los ingresos no viven aquí: salen de los pagos aprobados (`/payments/`).
 * Las categorías y métodos de pago son los mismos `choices` del backend
 * (`apps.finance.models.Expense`).
 */

export const EXPENSE_CATEGORIES = [
  { value: "nomina_entrenadores", label: "Nómina entrenadores" },
  { value: "arriendo_canchas", label: "Arriendo canchas" },
  { value: "implementos", label: "Implementos" },
  { value: "uniformes", label: "Uniformes" },
  { value: "transporte", label: "Transporte" },
  { value: "torneos", label: "Torneos" },
  { value: "servicios", label: "Servicios" },
  { value: "marketing", label: "Marketing" },
  { value: "otros", label: "Otros" },
] as const;

export const EXPENSE_PAYMENT_METHODS = [
  { value: "transferencia", label: "Transferencia" },
  { value: "efectivo", label: "Efectivo" },
  { value: "tarjeta", label: "Tarjeta" },
  { value: "pse", label: "PSE" },
  { value: "nequi", label: "Nequi" },
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]["value"];
export type ExpensePaymentMethod = (typeof EXPENSE_PAYMENT_METHODS)[number]["value"];

const CATEGORY_LABELS = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.value, c.label])) as Record<string, string>;
const METHOD_LABELS = Object.fromEntries(EXPENSE_PAYMENT_METHODS.map((m) => [m.value, m.label])) as Record<string, string>;

export const expenseCategoryLabel = (value: string) => CATEGORY_LABELS[value] ?? value;
export const expenseMethodLabel = (value: string) => METHOD_LABELS[value] ?? value;

/** Egreso tal como lo devuelve la API (`amount` llega como decimal en texto). */
interface ExpenseApi {
  id: string;
  date: string;
  category: ExpenseCategory;
  concept: string;
  amount: string;
  payment_method: ExpensePaymentMethod;
  provider: string;
  notes: string;
  created_by: string | null;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

export interface Expense extends Omit<ExpenseApi, "amount"> {
  amount: number;
}

export interface ExpenseInput {
  date: string;
  category: ExpenseCategory;
  concept: string;
  amount: number;
  payment_method: ExpensePaymentMethod;
  provider: string;
  notes: string;
}

/** El signo va antes del símbolo: "-$500.000". */
const signed = (n: number, digits: string) => `${n < 0 ? "-" : ""}$${digits}`;

export const money = (n: number) => signed(n, Math.abs(n).toLocaleString("es-CO"));

export const compactMoney = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1000000) return signed(n, `${(abs / 1000000).toFixed(1)}M`);
  return n === 0 ? "$0" : signed(n, `${Math.round(abs / 1000)}K`);
};

type IncomePayment = Pick<Payment, "type" | "status" | "paid_at" | "created_at" | "amount">;

/** Pagos que cuentan como ingreso de un año o mes (`AAAA` o `AAAA-MM`): aprobados, por su fecha de pago. */
const incomeIn = (prefix: string, payments: IncomePayment[]) =>
  payments.filter((p) => p.status === "approved" && (p.paid_at ?? p.created_at).startsWith(prefix));

const sumAmounts = (items: { amount: number }[]) => items.reduce((sum, item) => sum + item.amount, 0);

/** Ingresos, egresos y resultado (negativo si se gastó más) de un año o mes. */
export const balanceFor = (prefix: string, payments: IncomePayment[], expenses: Pick<Expense, "date" | "amount">[]) => {
  const income = sumAmounts(incomeIn(prefix, payments));
  const expense = sumAmounts(expenses.filter((e) => e.date.startsWith(prefix)));
  return { income, expenses: expense, net: income - expense };
};

/** Un tipo de pago nuevo sin fila aquí no compila: las filas siempre suman el total. */
const INCOME_LABELS: Record<PaymentType, string> = {
  monthly: "Mensualidades",
  enrollment: "Matrículas",
  custom: "Personalizados",
  premium: "Contenido Premium",
};

export const incomeByType = (prefix: string, payments: IncomePayment[]) => {
  const income = incomeIn(prefix, payments);
  return (Object.keys(INCOME_LABELS) as PaymentType[]).map((type) => ({
    type,
    label: INCOME_LABELS[type],
    value: sumAmounts(income.filter((p) => p.type === type)),
  }));
};

const toExpense = (raw: ExpenseApi): Expense => ({ ...raw, amount: Number(raw.amount) });

const EXPENSES_KEY = ["finance", "expenses"] as const;

/** Egresos de un año calendario (filtro `date_from`/`date_to` del backend). */
export function useExpenses(year: number) {
  return useQuery({
    queryKey: [...EXPENSES_KEY, year],
    queryFn: async () => {
      const { data } = await api.get<ExpenseApi[]>("/finance/expenses/", {
        params: { date_from: `${year}-01-01`, date_to: `${year}-12-31` },
      });
      return data.map(toExpense);
    },
  });
}

export function useSaveExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: ExpenseInput }) => {
      const { data } = id
        ? await api.put<ExpenseApi>(`/finance/expenses/${id}/`, input)
        : await api.post<ExpenseApi>("/finance/expenses/", input);
      return toExpense(data);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: EXPENSES_KEY }),
  });
}

export function useDeleteExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/finance/expenses/${id}/`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: EXPENSES_KEY }),
  });
}
