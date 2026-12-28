import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { WhatsappRemindersPanel } from "@/components/WhatsappRemindersPanel";
import { WhatsappSettlementsPanel } from "@/components/WhatsappSettlements";
import { WhatsappUsageBar } from "@/components/WhatsappUsageBar";
import { Card } from "@/components/ui/card";
import { fetchWhatsappSummary, type WhatsappSummary } from "@/lib/whatsapp";

/** Backoffice de Cerebiia: lo que debe el club por mensajería, sus pagos y la auditoría de mensajes. */
export default function Backoffice() {
  const [summary, setSummary] = useState<WhatsappSummary | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    fetchWhatsappSummary()
      .then((data) => { setSummary(data); setFailed(false); })
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 space-y-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold">Backoffice Cerebiia</h1>
          <p className="text-sm text-muted-foreground mt-1">Cobro de la mensajería de WhatsApp al club</p>
        </div>

        {failed && (
          <p role="alert" className="text-sm text-destructive">
            No se pudo cargar el saldo. <button type="button" className="underline" onClick={load}>Reintentar</button>
          </p>
        )}
        {!summary && !failed && <Loader2 className="mx-auto w-5 h-5 animate-spin text-muted-foreground" />}
        {summary && (
          <>
            <WhatsappUsageBar summary={summary} />
            <Card role="region" aria-label="Pagos del club" className="p-4 sm:p-6 space-y-4 max-w-xl">
              <h2 className="text-lg font-semibold">Pagos del club</h2>
              <WhatsappSettlementsPanel balance={summary.balance} onChange={load} />
            </Card>
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Mensajes enviados</h2>
              <WhatsappRemindersPanel onRefresh={load} />
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
