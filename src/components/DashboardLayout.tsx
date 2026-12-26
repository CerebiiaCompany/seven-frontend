import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useNotifications, type NotificationDto } from "@/hooks/use-notifications";
import { confirmNavigation } from "@/lib/navigation-guard";
import { AppSidebar } from "./AppSidebar";
import { MobileBottomNav } from "./MobileBottomNav";
import { NotificationsDialog, UnreadBadge } from "./Notifications";

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  // Campana del entrenador (p. ej. "eres el responsable del evento"). El
  // deportista tiene la suya en su portal; los demás roles no reciben avisos.
  const hasBell = user?.role === "coach";
  const notifications = useNotifications(hasBell);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const openNotification = async (n: NotificationDto) => {
    const opensEvent = n.kind === "event_assigned" && !!n.training_session_id;
    if (opensEvent && !confirmNavigation()) return;
    if (opensEvent) setNotificationsOpen(false);
    // Se espera a que quede leída: la página de destino vuelve a pedir los avisos.
    await notifications.markRead(n);
    if (opensEvent) navigate(`/calendar?event=${n.training_session_id}`);
  };

  return (
    <div className="flex min-h-screen bg-background">
      <AppSidebar
        unreadCount={notifications.unreadCount}
        onOpenNotifications={hasBell ? () => setNotificationsOpen(true) : undefined}
      />
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile top bar */}
        <header
          className="lg:hidden sticky top-0 z-40 flex items-center gap-2 h-14 px-4 border-b"
          style={{ background: "hsl(var(--sidebar-bg))", borderColor: "hsl(var(--sidebar-border))" }}
        >
          <img src="/icon.png" alt="Soccer Future Data" className="w-7 h-7 flex-shrink-0 object-contain" />
          <div className="leading-tight">
            <span className="block text-sm font-display font-bold text-foreground">Soccer Future Data</span>
            <span className="block text-[9px] font-medium uppercase text-primary">Seven Soccer Club</span>
          </div>
          {hasBell && (
            <button
              type="button"
              className="relative ml-auto p-2 text-foreground"
              aria-label={`Notificaciones, ${notifications.unreadCount} sin leer`}
              onClick={() => setNotificationsOpen(true)}
            >
              <span className="relative block">
                <Bell className="w-5 h-5" />
                <UnreadBadge count={notifications.unreadCount} />
              </span>
            </button>
          )}
        </header>
        <main className="flex-1 overflow-x-hidden pb-20 lg:pb-0">{children}</main>
      </div>
      <MobileBottomNav />
      {hasBell && (
        <NotificationsDialog
          open={notificationsOpen}
          onOpenChange={setNotificationsOpen}
          state={notifications}
          onOpen={openNotification}
        />
      )}
    </div>
  );
}
