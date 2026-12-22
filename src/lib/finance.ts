import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";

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
