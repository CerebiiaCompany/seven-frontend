import { motion } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { AlertTriangle, CreditCard, UserCheck, UserPlus, type LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCop, type DashboardActivityItem } from "@/lib/dashboard";

const ICONS: Record<DashboardActivityItem["kind"], LucideIcon> = {
  payment: CreditCard,
  registration: UserPlus,
  attendance: UserCheck,
  absence_streak: AlertTriangle,
};

const TONES: Record<DashboardActivityItem["tone"], string> = {
  good: "var(--kpi-green)",
  info: "var(--kpi-blue)",
  warning: "var(--kpi-amber)",
  critical: "var(--kpi-red)",
};

interface RecentActivityProps {
  items: DashboardActivityItem[];
  loading?: boolean;
}

export function RecentActivity({ items, loading = false }: RecentActivityProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.3 }}
      className="glass-card p-5"
    >
      <h3 className="font-display font-semibold text-foreground mb-4">Actividad Reciente</h3>
      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-start gap-3">
              <Skeleton className="w-8 h-8 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground/80 py-6 text-center">Sin actividad reciente</p>
      ) : (
        <div className="space-y-3">
          {items.map((item, i) => {
            const Icon = ICONS[item.kind];
            const color = TONES[item.tone];
            return (
              <div key={`${item.kind}-${item.at}-${i}`} className="flex items-start gap-3 py-2">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5"
                  style={{ background: `hsl(${color} / 0.1)` }}
                >
                  <Icon className="w-4 h-4" style={{ color: `hsl(${color})` }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-foreground break-words">
                    {item.title}
                    {item.amount !== null && <span className="text-muted-foreground"> · {formatCop(item.amount)}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {formatDistanceToNow(new Date(item.at), { addSuffix: true, locale: es })}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
