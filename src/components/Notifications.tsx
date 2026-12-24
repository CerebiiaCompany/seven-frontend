import { Banknote, Bell, CalendarCheck, CalendarX, CheckCheck, CreditCard, Loader2, MessageSquareText, UserCheck, UserX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { NotificationDto, useNotifications } from "@/hooks/use-notifications";
import { cn } from "@/lib/utils";

function timeAgo(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "Ahora";
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Ayer";
  if (days < 7) return `Hace ${days} días`;
  return new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
}

/** Contador de avisos sin leer, sobre la esquina de su contenedor (`relative`). */
export function UnreadBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Badge className="absolute -top-1.5 -right-1.5 h-5 min-w-5 px-1 flex items-center justify-center bg-destructive">
      {count > 99 ? "99+" : count}
    </Badge>
  );
}

export function NotificationItem({ notification: n, onOpen }: {
  notification: NotificationDto;
  onOpen: (n: NotificationDto) => void;
}) {
  const cancelled = n.kind === "match_cancelled";
  const selected = n.kind === "match_call_up" ? n.data?.selected : undefined;
  const Icon = cancelled ? CalendarX
    : n.kind === "event_assigned" ? CalendarCheck
    : n.kind === "payment_received" ? Banknote
    : n.kind === "payment_due" ? CreditCard
    : n.kind === "observation_shared" ? MessageSquareText
    : n.kind === "match_call_up" ? (selected ? UserCheck : UserX) : Bell;
  return (
    <button
      type="button"
      onClick={() => onOpen(n)}
      className={cn(
        "w-full text-left flex gap-3 p-2 -mx-2 rounded-lg transition-colors hover:bg-muted/50",
        !n.is_read && "bg-primary/5",
      )}
    >
      <div className={cn(
        "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0",
        cancelled ? "bg-destructive/10" : selected === false ? "bg-muted" : "bg-primary/10",
      )}>
        <Icon className={cn(
          "w-4 h-4",
          cancelled ? "text-destructive" : selected === false ? "text-muted-foreground" : "text-primary",
        )} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold flex items-center gap-1.5">
          {n.title}
          {!n.is_read && <span className="w-1.5 h-1.5 rounded-full bg-destructive" aria-label="sin leer" />}
        </p>
        <p className="text-xs leading-relaxed text-foreground/80">{n.message}</p>
        <p className="text-[10px] text-muted-foreground mt-1">{timeAgo(n.created_at)}</p>
      </div>
    </button>
  );
}

/** Lista completa de avisos (Portal Futbolista y campana del entrenador). */
export function NotificationsDialog({ open, onOpenChange, state, onOpen }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: ReturnType<typeof useNotifications>;
  onOpen: (n: NotificationDto) => void;
}) {
  const { notifications, unreadCount, loading, error, reload, markAllRead } = state;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Bell className="w-5 h-5 text-primary" /> Notificaciones</DialogTitle>
          <DialogDescription>
            {unreadCount > 0 ? `${unreadCount} sin leer` : "Estás al día con tus notificaciones."}
          </DialogDescription>
        </DialogHeader>
        {unreadCount > 0 && (
          <Button size="sm" variant="outline" className="gap-1.5 self-start" onClick={markAllRead}>
            <CheckCheck className="w-3.5 h-3.5" /> Marcar todas como leídas
          </Button>
        )}
        {notifications.length > 0 ? (
          <div className="space-y-1 px-2">
            {notifications.map((n) => <NotificationItem key={n.id} notification={n} onOpen={onOpen} />)}
          </div>
        ) : loading ? (
          <Loader2 className="w-5 h-5 mx-auto my-6 animate-spin text-muted-foreground" />
        ) : error ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            No se pudieron cargar las notificaciones.{" "}
            <button type="button" className="underline" onClick={reload}>Reintentar</button>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground text-center py-6">No tienes notificaciones por ahora.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
