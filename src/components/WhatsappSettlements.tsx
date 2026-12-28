import { useCallback, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createSettlement, fetchSettlements, voidSettlement, type WhatsappSettlement } from "@/lib/whatsapp";

const money = (n: number) => `$${n.toLocaleString("es-CO")}`;
const formatDate = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const errorMessage = (error: unknown) =>
  (isAxiosError(error) && (error.response?.data?.error?.message as string | undefined)) || undefined;

interface PanelProps {
  balance: number;
  /** Solo Cerebiia registra y anula: sin `onChange` es un historial de solo lectura */
  onChange?: () => void;
}

/** Pagos del club a Cerebiia por la mensajería de WhatsApp. */
export function WhatsappSettlementsPanel({ balance, onChange }: PanelProps) {
  const [rows, setRows] = useState<WhatsappSettlement[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ amount: balance > 0 ? String(balance) : "", paid_on: today(), reference: "" });

  const load = useCallback(() =>
    fetchSettlements().then((data) => { setRows(data); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { load(); }, [load]);

  const save = async (work: () => Promise<unknown>, done: string, error: string) => {
    setSaving(true);
    try {
      await work();
      toast.success(done);
      onChange?.();
      await load();
      return true;
    } catch (e) {
      toast.error(error, { description: errorMessage(e) });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const saved = await save(
      () => createSettlement({ ...form, amount: Number(form.amount), reference: form.reference.trim() }),
      "Pago registrado", "No se pudo registrar el pago",
    );
    if (saved) setForm({ amount: "", paid_on: today(), reference: "" });
  };

  const cancel = (row: WhatsappSettlement) => {
    if (!window.confirm(`¿Anular el pago de ${money(row.amount)}? Ese valor volverá al saldo por pagar.`)) return;
    save(() => voidSettlement(row.id), "Pago anulado", "No se pudo anular el pago");
  };

  return (
    <div className="space-y-4">
      {onChange && balance > 0 && (
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="settlement-amount">Monto (COP)</Label>
              <Input
                id="settlement-amount" type="number" min={1} max={balance} step={1} required
                value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="settlement-date">Fecha del pago</Label>
              <Input
                id="settlement-date" type="date" max={today()} required
                value={form.paid_on} onChange={(e) => setForm({ ...form, paid_on: e.target.value })}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="settlement-reference">Referencia (opcional)</Label>
            <Input
              id="settlement-reference" maxLength={100} placeholder="Ej. comprobante de transferencia"
              value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })}
            />
          </div>
          <Button type="submit" className="w-full gap-2" disabled={saving}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}Guardar pago
          </Button>
        </form>
      )}

      {failed && (
        <p role="alert" className="text-sm text-destructive">
          No se pudo cargar el historial. <button type="button" className="underline" onClick={load}>Reintentar</button>
        </p>
      )}
      {!rows && !failed && <Loader2 className="mx-auto w-4 h-4 animate-spin text-muted-foreground" />}
      {rows?.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Aún no hay pagos registrados.</p>}
      {!!rows?.length && (
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0 text-xs text-muted-foreground">
                <p className={`text-sm font-semibold text-foreground ${row.voided_at ? "line-through" : ""}`}>{money(row.amount)}</p>
                <p>{formatDate(row.paid_on)}{row.recorded_by_name && ` · Registrado por ${row.recorded_by_name}`}</p>
                {row.reference && <p className="break-words">Ref. {row.reference}</p>}
              </div>
              {row.voided_at ? (
                <Badge variant="outline" title={row.voided_by_name && `Por ${row.voided_by_name}`}>Anulado</Badge>
              ) : onChange && (
                <Button variant="ghost" size="sm" className="text-destructive" disabled={saving} onClick={() => cancel(row)}>Anular</Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Vista del club: cuánto debe y qué pagos le registró Cerebiia. */
export function WhatsappSettlementsDialog({ balance, onClose }: { balance: number; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pagos a Cerebiia</DialogTitle>
          <DialogDescription>
            {balance < 0 ? `Saldo a favor: ${money(-balance)}` : `Saldo por pagar: ${money(balance)}`}. Los pagos los registra Cerebiia.
          </DialogDescription>
        </DialogHeader>
        <WhatsappSettlementsPanel balance={balance} />
      </DialogContent>
    </Dialog>
  );
}
