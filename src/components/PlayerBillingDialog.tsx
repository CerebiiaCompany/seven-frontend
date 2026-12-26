import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { buildSchedule, type PlayerBilling } from "@/lib/billing";

const money = (value: string | number) => `$${Number(value).toLocaleString("es-CO")}`;
const digits = (value: string) => value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 8);
const toText = (fee: number | null | undefined) => (fee == null ? "" : String(Math.round(fee)));

interface PlayerBillingDialogProps {
  playerId: string;
  name: string;
  billing: PlayerBilling | null;
  /** Meses ya pagados (`YYYY-MM`) */
  paidPeriods: Set<string>;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}

/** Primera fecha de pago, matrícula y mensualidad de un deportista (admin y auxiliar administrativo). */
export function PlayerBillingDialog({ playerId, name, billing, paidPeriods, onClose, onSaved }: PlayerBillingDialogProps) {
  const [date, setDate] = useState(billing?.first_payment_date ?? "");
  const [enrollment, setEnrollment] = useState(toText(billing?.enrollment_fee));
  const [monthly, setMonthly] = useState(toText(billing?.monthly_fee));
  const [saving, setSaving] = useState(false);

  const overdue = date && Number(monthly) > 0 ? buildSchedule(date, paidPeriods).filter((m) => m.overdue).length : 0;

  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/payments/billing/${playerId}/`, {
        first_payment_date: date, enrollment_fee: enrollment, monthly_fee: monthly,
      });
      toast.success("Datos de cobro guardados", { description: name });
      onClose();
      await onSaved();
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudieron guardar los datos de cobro"));
    } finally {
      setSaving(false);
    }
  };

  const feeField = (id: string, label: string, value: string, onChange: (value: string) => void) => (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id} inputMode="numeric" autoComplete="off" placeholder="Sin definir"
        value={value && money(value)} onChange={(e) => onChange(digits(e.target.value))}
      />
    </div>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Fecha y valores de cobro</DialogTitle>
          <DialogDescription>{name}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div>
            <Label htmlFor="billing-date">Primera fecha de pago</Label>
            <Input id="billing-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <p className="mt-1 text-xs text-muted-foreground">
              Ese día paga matrícula y mensualidad. Después, la mensualidad vence el mismo día de cada mes y la matrícula cada año.
              {paidPeriods.size > 0 && " Con pagos registrados solo se puede cambiar el día, no el mes."}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {feeField("billing-enrollment", "Matrícula (COP)", enrollment, setEnrollment)}
            {feeField("billing-monthly", "Mensualidad (COP)", monthly, setMonthly)}
          </div>
          <p className="text-xs text-muted-foreground">
            Escribe 0 si no paga ese concepto. Los pagos hechos y los cobros ya enviados conservan su valor.
          </p>
          {overdue > 0 && (
            <p role="status" className="text-sm text-destructive">
              Quedará en mora: {overdue === 1 ? "1 mensualidad vencida" : `${overdue} mensualidades vencidas`} por {money(overdue * Number(monthly))}.
            </p>
          )}
          <Button type="submit" className="w-full gap-2" disabled={saving || !date || !enrollment || !monthly}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}Guardar
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
