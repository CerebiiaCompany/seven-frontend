import { Navigate, useLocation } from "react-router-dom";
import { LoaderCircle } from "lucide-react";
import { ConnectionError } from "@/components/ConnectionError";
import { useAuth } from "@/contexts/AuthContext";
import { canAccessPath, homePathFor } from "@/lib/access";

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, connectionError } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4 text-muted-foreground">
          <img src="/icon.png" alt="Escudo de Seven Soccer Club" className="h-24 w-24 object-contain" />
          <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
          <span className="text-sm">Preparando tu espacio...</span>
        </div>
      </div>
    );
  }

  if (!user && connectionError) return <ConnectionError />;

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  // Contraseña temporal aún no cambiada: bloquea toda ruta protegida hasta
  // que complete el cambio en /change-password. El estado vive en la base de
  // datos (`must_change_password`), no en el frontend, así que persiste
  // entre sesiones y recargas de página.
  if (user.must_change_password) {
    return <Navigate to="/change-password" replace />;
  }

  if (!canAccessPath(user, location.pathname)) {
    return <Navigate to={homePathFor(user)} replace />;
  }

  return <>{children}</>;
}