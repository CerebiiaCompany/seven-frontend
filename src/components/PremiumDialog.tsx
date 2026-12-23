import { useState, type ReactNode } from "react";
import { Check, Loader2, Lock, Shield } from "lucide-react";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/** Respuesta de `GET /payments/me/premium/`. Las fechas son días completos (AAAA-MM-DD). */
export interface PremiumStatus {
  active: boolean;
  active_until: string | null;
  days_left: number | null;
  plans: {
    id: string;
    name: string;
    months: number;
    total_in_cents: number;
    monthly_in_cents: number;
    savings_percent: number;
    /** Último día de Premium si se paga hoy. */
    ends_on: string;
  }[];
  charge: { plan: string; status: string; processing: boolean } | null;
}

const formatDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });

const formatCents = (cents: number) => `$${(cents / 100).toLocaleString("es-CO", { maximumFractionDigits: 0 })}`;

const DEFAULT_PLAN = "semestral";

/** Días antes del vencimiento en que se ofrece renovar. */
const RENEW_WINDOW_DAYS = 7;

/** Estado del plan en el encabezado: comprar, vigencia o renovar. */
export function PremiumSummary({ premium, onShowPlans }: { premium: PremiumStatus; onShowPlans: () => void }) {
  if (!premium.active_until) {
    return (
      <Button className="min-h-11 w-full gap-2 font-semibold sm:w-auto" onClick={onShowPlans}>
        <Lock className="h-4 w-4" />
        Ver planes Premium
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground">
      <span>Premium hasta {formatDay(premium.active_until)}</span>
      {(premium.days_left ?? 0) <= RENEW_WINDOW_DAYS && (
        <Button variant="outline" size="sm" onClick={onShowPlans}>Renovar</Button>
      )}
    </div>
  );
}

interface PremiumDialogProps {
  open: boolean;
  onClose: () => void;
  premium: PremiumStatus | null;
  /** Vuelve a pedir el estado (si no cargó o si el pago no se pudo iniciar). */
  onRefresh: () => void;
  className?: string;
  /** El video que se quiso abrir. */
  children?: ReactNode;
}

export function PremiumDialog({ open, onClose, premium, onRefresh, className, children }: PremiumDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={cn(className, "sm:max-w-md")}>
        <DialogHeader className="pr-6 text-left">
          <DialogTitle className="flex items-center gap-2 text-foreground">
            <Lock className="h-5 w-5 text-primary" />
            {premium?.active ? "Renovar Premium" : "Contenido Premium"}
          </DialogTitle>
          <DialogDescription>
            {premium?.active_until
              ? `Tu Premium va hasta el ${formatDay(premium.active_until)}. El nuevo plan se suma desde esa fecha.`
              : "Elige un plan para ver los videos premium del club."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {children}
          {premium ? (
            <PremiumPlans premium={premium} onRefresh={onRefresh} onClose={onClose} />
          ) : (
            <div className="space-y-3 py-4 text-center">
              <p className="text-sm text-muted-foreground">No se pudieron cargar los planes.</p>
              <Button variant="outline" onClick={onRefresh}>Reintentar</Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Al montarse con cada apertura del diálogo, siempre arranca en Semestral. */
function PremiumPlans({ premium, onRefresh, onClose }: {
  premium: PremiumStatus;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(DEFAULT_PLAN);
  const [paying, setPaying] = useState(false);
  const plan = premium.plans.find((p) => p.id === selected) ?? premium.plans[0];
  const processing = premium.charge?.processing ?? false;

  const pay = async () => {
    // Abrimos la pestaña antes del await para que el navegador no la bloquee.
    const tab = window.open("", "_blank");
    setPaying(true);
    try {
      const { data } = await api.post<{ checkout_url: string }>("/payments/me/premium-checkout/", { plan: plan.id });
      if (tab) {
        tab.location.href = data.checkout_url;
        toast({ title: "Se abrió el pago en una nueva pestaña", description: "Los videos se desbloquean al confirmarse." });
        onClose();
      } else {
        window.location.href = data.checkout_url;
      }
    } catch (error) {
      tab?.close();
      toast({ title: apiErrorMessage(error, "No se pudo iniciar el pago"), variant: "destructive" });
      onRefresh();
    } finally {
      setPaying(false);
    }
  };

  return (
    <>
      <RadioGroup value={plan.id} onValueChange={setSelected} aria-label="Plan" className="gap-2">
        {premium.plans.map((p) => (
          <Label
            key={p.id}
            className={cn(
              "flex min-h-16 cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors",
              plan.id === p.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/40",
            )}
          >
            <RadioGroupItem value={p.id} className="shrink-0" />
            <span className="min-w-0 flex-1 space-y-1">
              <span className="block text-sm font-semibold text-foreground">{p.name}</span>
              <span className="block text-xs font-normal text-muted-foreground">
                {p.months} {p.months === 1 ? "mes" : "meses"}
                {p.savings_percent > 0 && <span className="text-primary"> · Ahorra {p.savings_percent}%</span>}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-lg font-bold tabular-nums text-foreground">{formatCents(p.total_in_cents)}</span>
              {p.months > 1 && (
                <span className="block text-xs font-normal tabular-nums text-muted-foreground">
                  equivale a {formatCents(p.monthly_in_cents)}/mes
                </span>
              )}
            </span>
          </Label>
        ))}
      </RadioGroup>

      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Check className="h-4 w-4 shrink-0 text-primary" />
        Acceso a todos los videos premium
      </p>

      <dl className="space-y-1 border-t border-border pt-3 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted-foreground">Total a pagar</dt>
          <dd className="text-lg font-bold tabular-nums text-foreground">{formatCents(plan.total_in_cents)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted-foreground">Premium hasta</dt>
          <dd className="font-medium text-foreground">{formatDay(plan.ends_on)}</dd>
        </div>
      </dl>

      <div className="space-y-2">
        <Button className="w-full gap-2" size="lg" onClick={pay} disabled={paying || processing}>
          {paying && <Loader2 className="h-4 w-4 animate-spin" />}
          Pagar
        </Button>
        <p className="flex items-center justify-center gap-1 text-center text-xs text-muted-foreground">
          {processing ? (
            "Tu pago anterior todavía se está procesando."
          ) : (
            <>
              <Shield className="h-3 w-3 shrink-0" />
              Pago único, sin renovación automática
            </>
          )}
        </p>
      </div>
    </>
  );
}
