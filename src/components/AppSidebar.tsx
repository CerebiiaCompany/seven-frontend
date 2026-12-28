import { useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Bell, LayoutDashboard, Users, UserCog, Calendar, Trophy, CreditCard,
  BarChart3, Video, GraduationCap, Settings, ChevronLeft, ChevronRight,
  Zap, FileText, ClipboardCheck, LogOut, Landmark, Building2
} from "lucide-react";
import { ClubBrandMark } from "@/components/ClubBrandMark";
import { UnreadBadge } from "@/components/Notifications";
import { useAuth } from "@/contexts/AuthContext";
import { filterNavSections, findActiveNavPath } from "@/lib/access";
import { confirmNavigation } from "@/lib/navigation-guard";

export const navSections = [
  {
    label: "Principal",
    items: [
      { icon: LayoutDashboard, label: "Dashboard", path: "/" },
      { icon: Users, label: "Deportistas", path: "/players" },
      { icon: UserCog, label: "Entrenadores", path: "/coaches" },
      { icon: Calendar, label: "Calendario", path: "/calendar" },
      { icon: ClipboardCheck, label: "Asistencia", path: "/attendance" },
    ],
  },
  {
    label: "Deportivo",
    items: [
      { icon: Trophy, label: "Rendimiento", path: "/performance" },
      { icon: Zap, label: "Squad Builder", path: "/gamification" },
      { icon: BarChart3, label: "Reportes", path: "/reports" },
    ],
  },
  {
    label: "Administración",
    items: [
      { icon: CreditCard, label: "Pagos", path: "/payments" },
      { icon: Landmark, label: "Finanzas", path: "/finance" },
      { icon: FileText, label: "Formularios", path: "/forms" },
      { icon: GraduationCap, label: "Portal Futbolista", path: "/family" },
      { icon: Video, label: "Contenido", path: "/content" },
    ],
  },
  {
    label: "Cerebiia",
    items: [{ icon: Building2, label: "Backoffice", path: "/backoffice" }],
  },
];

interface SidebarContentProps {
  collapsed?: boolean;
  onNavigate?: () => void;
}

// Each route mounts its own <DashboardLayout>/<AppSidebar>, so this nav element
// is recreated on every navigation. Cache the scroll position at module scope
// (survives remounts, resets only on a full page reload) so it can be restored
// synchronously before paint.
let cachedScrollTop = 0;

export function SidebarNav({ collapsed = false, onNavigate }: SidebarContentProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const sections = filterNavSections(navSections, user);
  const activePath = findActiveNavPath(sections, location.pathname);
  const navRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (navRef.current) {
      navRef.current.scrollTop = cachedScrollTop;
    }
  }, []);

  const go = (path: string) => {
    if (!confirmNavigation()) return;
    navigate(path);
    onNavigate?.();
  };

  return (
    <>
      <nav
        ref={navRef}
        onScroll={(e) => {
          cachedScrollTop = e.currentTarget.scrollTop;
        }}
        className="themed-scroll flex-1 overflow-y-auto py-4 px-3 space-y-6"
      >
        {sections.map((section) => (
          <div key={section.label}>
            {!collapsed && (
              <p className="text-[10px] font-semibold uppercase tracking-wider mb-2 px-3"
                style={{ color: "hsl(var(--sidebar-fg) / 0.5)" }}>
                {section.label}
              </p>
            )}
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const isActive = activePath === item.path;
                return (
                  <button
                    key={item.path}
                    onClick={() => go(item.path)}
                    className={`sidebar-item w-full ${isActive ? "sidebar-item-active" : ""}`}
                    title={collapsed ? item.label : undefined}
                  >
                    <item.icon className="w-[18px] h-[18px] flex-shrink-0" />
                    {!collapsed && <span>{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="px-3 pb-4 space-y-1">
        <button
          className={`sidebar-item w-full ${location.pathname === "/settings" ? "sidebar-item-active" : ""}`}
          onClick={() => go("/settings")}
          title={collapsed ? "Configuración" : undefined}
        >
          <Settings className="w-[18px] h-[18px] flex-shrink-0" />
          {!collapsed && <span>Configuración</span>}
        </button>
      </div>
    </>
  );
}

export function SidebarBrand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-3 px-4 h-16 border-b" style={{ borderColor: "hsl(var(--sidebar-border))" }}>
      <ClubBrandMark className="w-11 h-11" />
      {!collapsed && (
        <div className="min-w-0">
          <p className="text-sm font-display font-bold text-foreground">Soccer Future Data</p>
          <p className="text-[10px] font-medium uppercase text-primary">Seven Soccer Club</p>
        </div>
      )}
    </div>
  );
}

interface AppSidebarProps {
  /** Campana de avisos; sin `onOpenNotifications` no se muestra. */
  unreadCount?: number;
  onOpenNotifications?: () => void;
}

export function AppSidebar({ unreadCount = 0, onOpenNotifications }: AppSidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const { signOut } = useAuth();

  return (
    <aside
      className="hidden lg:flex flex-col h-screen sticky top-0 transition-all duration-300 border-r"
      style={{
        width: collapsed ? 72 : 260,
        background: "hsl(var(--sidebar-bg))",
        borderColor: "hsl(var(--sidebar-border))",
      }}
    >
      <SidebarBrand collapsed={collapsed} />
      {onOpenNotifications && (
        <div className="px-3 pt-3">
          <button onClick={onOpenNotifications} className="sidebar-item w-full" aria-label={`Notificaciones, ${unreadCount} sin leer`}>
            <span className="relative flex-shrink-0">
              <Bell className="w-[18px] h-[18px]" />
              {collapsed && <UnreadBadge count={unreadCount} />}
            </span>
            {!collapsed && (
              <span className="relative flex-1 text-left">
                Notificaciones
                <UnreadBadge count={unreadCount} />
              </span>
            )}
          </button>
        </div>
      )}
      <SidebarNav collapsed={collapsed} />
      <div className="px-3 pb-4">
        <button onClick={() => confirmNavigation() && void signOut()} className="sidebar-item mb-1 w-full" title={collapsed ? "Cerrar sesión" : undefined}>
          <LogOut className="h-[18px] w-[18px] flex-shrink-0" />
          {!collapsed && <span className="text-xs">Cerrar sesión</span>}
        </button>
        <button onClick={() => setCollapsed(!collapsed)} className="sidebar-item w-full">
          {collapsed ? <ChevronRight className="w-[18px] h-[18px]" /> : <ChevronLeft className="w-[18px] h-[18px]" />}
          {!collapsed && <span className="text-xs">Colapsar</span>}
        </button>
      </div>
    </aside>
  );
}
