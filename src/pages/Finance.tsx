import { useEffect, useState } from "react";
import type { ComponentType, CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { FileDown, LoaderCircle, Pencil, Plus, Scale, Search, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/DashboardLayout";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import api from "@/lib/api";
import {
  EXPENSE_CATEGORIES, EXPENSE_PAYMENT_METHODS, expenseCategoryLabel, expenseMethodLabel,
  useDeleteExpense, useExpenses, useSaveExpense,
  type Expense, type ExpenseCategory, type ExpensePaymentMethod,
} from "@/lib/finance";
import type { Payment } from "@/pages/Payments";

const MONTH_LABELS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const CHART_COLORS = ["--kpi-green", "--kpi-blue", "--kpi-amber", "--kpi-red", "--primary", "--muted-foreground"];
const INCOME_TYPES = [
  { type: "monthly", label: "Mensualidades" },
  { type: "enrollment", label: "Matrículas" },
  { type: "custom", label: "Personalizados" },
] as const;

const tooltipStyle: CSSProperties = {
  background: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
};

const pad = (n: number) => String(n).padStart(2, "0");
const money = (n: number) => `$${n.toLocaleString("es-CO")}`;
const compactMoney = (n: number) =>
  Math.abs(n) >= 1000000 ? `$${(n / 1000000).toFixed(1)}M` : `$${Math.round(n / 1000)}K`;

const localDateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

interface ExpenseForm {
  date: string;
  category: ExpenseCategory;
  concept: string;
  amount: string;
  payment_method: ExpensePaymentMethod;
  provider: string;
  notes: string;
}

const emptyForm = (date: string): ExpenseForm => ({
  date,
  category: EXPENSE_CATEGORIES[0].value,
  concept: "",
  amount: "",
  payment_method: EXPENSE_PAYMENT_METHODS[0].value,
  provider: "",
  notes: "",
});

function extractErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError(error)) {
    const data = error.response?.data as { error?: { message?: string } } | undefined;
    if (data?.error?.message) return data.error.message;
  }
  return fallback;
}

// Clave antigua: los egresos vivían solo en este navegador. Ahora salen de la
// API; se borra la copia local para no dejar datos huérfanos.
const LEGACY_EXPENSES_STORAGE_KEY = "sf_expenses";

const fetchPayments = async (): Promise<Payment[]> => {
  const { data } = await api.get<{ results?: Payment[] } | Payment[]>("/payments/", { params: { page_size: 500 } });
  return Array.isArray(data) ? data : data.results ?? [];
};

const balanceFor = (prefix: string, payments: Payment[], expenses: Expense[]) => {
  const income = payments
    .filter((p) => p.status === "approved" && (p.paid_at ?? p.created_at).startsWith(prefix))
    .reduce((sum, p) => sum + p.amount, 0);
  const expense = expenses.filter((e) => e.date.startsWith(prefix)).reduce((sum, e) => sum + e.amount, 0);
  return { income, expenses: expense, net: income - expense };
};

const exportExpenses = (expenses: Expense[]) => {
  const rows: (string | number)[][] = [
    ["Fecha", "Categoría", "Concepto", "Proveedor", "Método", "Monto", "Notas"],
    ...expenses.map((e) => [
      e.date, expenseCategoryLabel(e.category), e.concept, e.provider, expenseMethodLabel(e.payment_method), e.amount, e.notes,
    ]),
  ];
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([String.fromCharCode(0xfeff), csv], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "egresos.csv";
  link.click();
  URL.revokeObjectURL(url);
};

interface KpiCardProps {
  label: string;
  value: number;
  icon: ComponentType<{ className?: string; style?: CSSProperties }>;
  color: string;
}

const KpiCard = ({ label, value, icon: Icon, color }: KpiCardProps) => (
  <Card className="p-5">
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground uppercase tracking-wide">{label}</p>
        <p className={`text-lg sm:text-2xl font-bold mt-2 truncate ${value < 0 ? "text-destructive" : ""}`}>{money(value)}</p>
      </div>
      <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: `hsl(var(${color}) / 0.15)` }}>
        <Icon className="w-4 h-4" style={{ color: `hsl(var(${color}))` }} />
      </div>
    </div>
  </Card>
);

export default function Finance() {
  const [today] = useState(() => new Date());
  const [month, setMonth] = useState(`${today.getFullYear()}-${pad(today.getMonth() + 1)}`);
  // El balance general y los egresos se cargan por año: el del mes elegido.
  const year = Number(month.slice(0, 4));

  const expensesQuery = useExpenses(year);
  const expenses = expensesQuery.data ?? [];
  const paymentsQuery = useQuery({ queryKey: ["payments", "finance"], queryFn: fetchPayments });
  const payments = paymentsQuery.data ?? [];
  const saveMutation = useSaveExpense();
  const deleteMutation = useDeleteExpense();

  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_EXPENSES_STORAGE_KEY);
    } catch { /* almacenamiento no disponible */ }
  }, []);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ExpenseForm>(() => emptyForm(localDateKey(today)));
  const [pendingDelete, setPendingDelete] = useState<Expense | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const monthBalance = balanceFor(month, payments, expenses);
  const yearBalance = balanceFor(String(year), payments, expenses);

  const monthlyRows = MONTH_LABELS.map((label, index) => {
    const balance = balanceFor(`${year}-${pad(index + 1)}`, payments, expenses);
    return { label, Ingresos: balance.income, Egresos: balance.expenses, Neto: balance.net };
  });

  const expensesByCategory = EXPENSE_CATEGORIES
    .map(({ value: category, label: name }) => ({
      name,
      value: expenses.filter((e) => e.date.startsWith(month) && e.category === category).reduce((sum, e) => sum + e.amount, 0),
    }))
    .filter((c) => c.value);

  const incomeByType = INCOME_TYPES.map(({ type, label }) => ({
    type,
    label,
    value: payments
      .filter((p) => p.status === "approved" && p.type === type && (p.paid_at ?? p.created_at).startsWith(month))
      .reduce((sum, p) => sum + p.amount, 0),
  }));

  const filteredExpenses = expenses
    .filter((e) => `${e.concept} ${e.provider} ${e.notes}`.toLowerCase().includes(search.toLowerCase())
      && (categoryFilter === "all" || e.category === categoryFilter))
    .sort((a, b) => b.date.localeCompare(a.date));

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm(month === localDateKey(today).slice(0, 7) ? localDateKey(today) : `${month}-01`));
    setDialogOpen(true);
  };

  const openEdit = (expense: Expense) => {
    setEditingId(expense.id);
    setForm({
      date: expense.date,
      category: expense.category,
      concept: expense.concept,
      amount: String(expense.amount),
      payment_method: expense.payment_method,
      provider: expense.provider,
      notes: expense.notes,
    });
    setDialogOpen(true);
  };

  const saveExpense = async () => {
    const amount = Number(form.amount);
    if (!form.date || !form.concept.trim() || !Number.isFinite(amount) || amount <= 0) {
      toast.error("Completa fecha, concepto y un monto mayor a cero");
      return;
    }
    try {
      await saveMutation.mutateAsync({
        id: editingId ?? undefined,
        input: {
          ...form,
          concept: form.concept.trim(),
          provider: form.provider.trim(),
          notes: form.notes.trim(),
          amount,
        },
      });
      toast.success(editingId ? "Egreso actualizado" : "Egreso registrado");
      setDialogOpen(false);
    } catch (error) {
      toast.error(extractErrorMessage(error, "No se pudo guardar el egreso"));
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      await deleteMutation.mutateAsync(pendingDelete.id);
      toast.success("Egreso eliminado");
    } catch (error) {
      toast.error(extractErrorMessage(error, "No se pudo eliminar el egreso"));
    } finally {
      setPendingDelete(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold">Finanzas</h1>
            <p className="text-muted-foreground mt-1">Egresos y balance mensual y general del club</p>
          </div>
          <div className="flex gap-2">
            <Input type="month" aria-label="Mes" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-40" />
            <Button className="gap-2" onClick={openCreate}>
              <Plus className="w-4 h-4" />Egreso
            </Button>
          </div>
        </div>

        {(expensesQuery.isError || paymentsQuery.isError) && (
          <Card className="p-4 border-destructive/40 text-sm text-destructive">
            {expensesQuery.isError && "No se pudieron cargar los egresos. "}
            {paymentsQuery.isError && "No se pudieron cargar los ingresos (pagos). "}
            Los totales pueden estar incompletos.
          </Card>
        )}

        <Tabs defaultValue="monthly" className="space-y-4">
          <TabsList>
            <TabsTrigger value="monthly">Balance mensual</TabsTrigger>
            <TabsTrigger value="general">Balance general</TabsTrigger>
            <TabsTrigger value="expenses">Egresos</TabsTrigger>
          </TabsList>

          <TabsContent value="monthly" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
              <KpiCard label="Ingresos del mes" value={monthBalance.income} icon={TrendingUp} color="--kpi-green" />
              <KpiCard label="Egresos del mes" value={monthBalance.expenses} icon={TrendingDown} color="--kpi-red" />
              <KpiCard label="Resultado del mes" value={monthBalance.net} icon={Scale} color="--kpi-blue" />
            </div>
            <div className="grid lg:grid-cols-2 gap-4">
              <Card className="p-5">
                <h3 className="font-semibold mb-3">Ingresos por tipo</h3>
                {incomeByType.map((row) => (
                  <div key={row.type} className="flex justify-between py-2 border-b border-border/50 text-sm">
                    <span>{row.label}</span>
                    <span className="font-semibold">{money(row.value)}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-3 text-sm font-bold">
                  <span>Total</span>
                  <span>{money(monthBalance.income)}</span>
                </div>
              </Card>
              <Card className="p-5">
                <h3 className="font-semibold mb-3">Egresos por categoría</h3>
                {expensesByCategory.length ? (
                  <div className="h-56">
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie data={expensesByCategory} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85}>
                          {expensesByCategory.map((entry, index) => (
                            <Cell key={entry.name} fill={`hsl(var(${CHART_COLORS[index % CHART_COLORS.length]}))`} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value) => money(Number(value))} contentStyle={tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground py-10 text-center">Sin egresos este mes</p>
                )}
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="general" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
              <KpiCard label={`Ingresos ${year}`} value={yearBalance.income} icon={TrendingUp} color="--kpi-green" />
              <KpiCard label={`Egresos ${year}`} value={yearBalance.expenses} icon={TrendingDown} color="--kpi-red" />
              <KpiCard label={`Utilidad ${year}`} value={yearBalance.net} icon={Scale} color="--kpi-blue" />
            </div>
            <Card className="p-5">
              <h3 className="font-semibold mb-3">Ingresos vs egresos por mes</h3>
              <div className="h-72">
                <ResponsiveContainer>
                  <BarChart data={monthlyRows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="label" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                    <YAxis tickFormatter={compactMoney} stroke="hsl(var(--muted-foreground))" fontSize={11} width={50} />
                    <Tooltip formatter={(value) => money(Number(value))} contentStyle={tooltipStyle} />
                    <Legend />
                    <Bar dataKey="Ingresos" fill="hsl(var(--kpi-green))" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Egresos" fill="hsl(var(--kpi-red))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="p-4 sm:p-6">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Mes</TableHead>
                      <TableHead className="text-right">Ingresos</TableHead>
                      <TableHead className="text-right">Egresos</TableHead>
                      <TableHead className="text-right">Resultado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {monthlyRows.filter((row) => row.Ingresos || row.Egresos).map((row) => (
                      <TableRow key={row.label}>
                        <TableCell>{row.label} {year}</TableCell>
                        <TableCell className="text-right">{money(row.Ingresos)}</TableCell>
                        <TableCell className="text-right">{money(row.Egresos)}</TableCell>
                        <TableCell className={`text-right font-semibold ${row.Neto < 0 ? "text-destructive" : "text-primary"}`}>
                          {money(row.Neto)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="expenses">
            <Card className="p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row gap-3 mb-4">
                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input placeholder="Buscar concepto o proveedor..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="sm:w-48"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las categorías</SelectItem>
                    {EXPENSE_CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button variant="outline" className="gap-2 sm:ml-auto" onClick={() => exportExpenses(filteredExpenses)}>
                  <FileDown className="w-4 h-4" />Exportar
                </Button>
              </div>
              <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Concepto</TableHead>
                      <TableHead>Categoría</TableHead>
                      <TableHead>Método</TableHead>
                      <TableHead className="text-right">Monto</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {expensesQuery.isLoading ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                          <LoaderCircle className="mx-auto h-5 w-5 animate-spin" />
                        </TableCell>
                      </TableRow>
                    ) : filteredExpenses.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                          {expenses.length ? "Ningún egreso coincide con el filtro" : `Sin egresos registrados en ${year}`}
                        </TableCell>
                      </TableRow>
                    ) : filteredExpenses.map((expense) => (
                      <TableRow key={expense.id}>
                        <TableCell className="text-sm whitespace-nowrap">
                          {new Date(`${expense.date}T00:00:00`).toLocaleDateString("es-CO")}
                        </TableCell>
                        <TableCell>
                          <p className="font-medium">{expense.concept}</p>
                          {expense.provider && <p className="text-xs text-muted-foreground">{expense.provider}</p>}
                          {expense.notes && <p className="text-xs text-muted-foreground line-clamp-2">{expense.notes}</p>}
                        </TableCell>
                        <TableCell><Badge variant="outline">{expenseCategoryLabel(expense.category)}</Badge></TableCell>
                        <TableCell className="text-sm">{expenseMethodLabel(expense.payment_method)}</TableCell>
                        <TableCell className="text-right font-semibold">{money(expense.amount)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button variant="ghost" size="icon" aria-label="Editar egreso" onClick={() => openEdit(expense)}>
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label="Eliminar egreso" onClick={() => setPendingDelete(expense)}>
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingId ? "Editar egreso" : "Registrar egreso"}</DialogTitle>
            <DialogDescription>Gastos del club</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Fecha</Label>
                <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </div>
              <div>
                <Label>Monto (COP)</Label>
                <Input type="number" min={1} step="any" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Categoría</Label>
              <Select value={form.category} onValueChange={(category) => setForm({ ...form, category: category as ExpenseCategory })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Concepto</Label>
              <Input value={form.concept} placeholder="Ej. Arriendo cancha noviembre" onChange={(e) => setForm({ ...form, concept: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Proveedor</Label>
                <Input value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} />
              </div>
              <div>
                <Label>Método</Label>
                <Select
                  value={form.payment_method}
                  onValueChange={(method) => setForm({ ...form, payment_method: method as ExpensePaymentMethod })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {EXPENSE_PAYMENT_METHODS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Notas (opcional)</Label>
              <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <Button className="w-full gap-2" onClick={saveExpense} disabled={saveMutation.isPending}>
              {saveMutation.isPending && <LoaderCircle className="w-4 h-4 animate-spin" />}
              {editingId ? "Guardar cambios" : "Guardar egreso"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!pendingDelete} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este egreso?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete ? `${pendingDelete.concept} — ${money(pendingDelete.amount)}. ` : ""}
              Dejará de contarse en los balances.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} disabled={deleteMutation.isPending}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
