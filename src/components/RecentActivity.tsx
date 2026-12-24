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

const MAX_ITEMS = 8;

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
        <div className="space-y-2.5">
          {Array.from({ length: MAX_ITEMS }).map((_, i) => (
            <div key={i} className="flex items-center gap-2.5 h-9">
              <Skeleton className="w-7 h-7 rounded-md" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground/80 py-6 text-center">Sin actividad reciente</p>
      ) : (
        <ul className="space-y-2.5">
          {items.slice(0, MAX_ITEMS).map((item, i) => {
            const Icon = ICONS[item.kind];
            const color = TONES[item.tone];
            return (
              <li key={`${item.kind}-${item.at}-${i}`} className="flex items-center gap-2.5">
                <div
                  className="w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0"
                  style={{ background: `hsl(${color} / 0.1)` }}
                >
                  <Icon className="w-3.5 h-3.5" style={{ color: `hsl(${color})` }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-foreground truncate" title={item.title}>{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.amount !== null && <span className="font-medium text-foreground">{formatCop(item.amount)} · </span>}
                    {formatDistanceToNow(new Date(item.at), { addSuffix: true, locale: es })}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </motion.div>
  );
}
