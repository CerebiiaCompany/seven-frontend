import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { WhatsappSummary } from "@/lib/whatsapp";

const money = (n: number) => `$${n.toLocaleString("es-CO")}`;
const messages = (n: number) => `${n.toLocaleString("es-CO")} ${n === 1 ? "mensaje" : "mensajes"}`;

/** Consumo de mensajería por pagar a Cerebiia y en qué van los mensajes. */
export function WhatsappUsageBar({ summary, onAudit }: { summary: WhatsappSummary; onAudit: () => void }) {
  const groups = [
    { label: "Enviados", count: summary.sent, color: "hsl(var(--kpi-green))" },
    { label: "En proceso", count: summary.in_progress, color: "hsl(var(--kpi-amber))" },
    { label: "Con error", count: summary.error, color: "hsl(var(--destructive))" },
  ];

  return (
    <Card role="region" aria-label="Consumo de WhatsApp" className="px-4 py-3 space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex items-center gap-3">
          <MessageCircle className="w-5 h-5 flex-shrink-0 text-[hsl(var(--kpi-green))]" />
          <div>
            <p className="text-xs text-muted-foreground">Consumo de WhatsApp con Cerebiia</p>
            <p className="text-lg font-bold leading-tight">{money(summary.total_cost)}</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {messages(summary.total_messages)} · {money(summary.unit_cost)} c/u
          <span className="block">Este mes: <b className="text-foreground">{money(summary.month_cost)}</b> ({messages(summary.month_messages)})</span>
        </p>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={onAudit}>Ver mensajes</Button>
      </div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        {groups.filter((g) => g.count > 0).map((g) => (
          <div key={g.label} style={{ flexGrow: g.count, background: g.color }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {groups.map((g) => (
          <li key={g.label} className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: g.color }} aria-hidden />
            {g.label}: <b className="text-foreground">{g.count}</b>
          </li>
        ))}
      </ul>
    </Card>
  );
}
