import { LoaderCircle, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";

/** Aviso cuando no se pudo confirmar la sesión: la sesión sigue guardada, pero no se da acceso. */
export function ConnectionError() {
  const { connectionError, retrying, retry, signOut } = useAuth();
  const offline = connectionError === "offline";

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-4 text-center">
        <WifiOff aria-hidden="true" className="h-10 w-10 text-primary" />
        <div role="alert" className="space-y-2">
          <h1 className="text-xl font-semibold">{offline ? "Sin conexión" : "El servidor no responde"}</h1>
          <p className="text-sm text-muted-foreground">
            {offline
              ? "Revisa tu internet. Tu sesión sigue abierta y entrarás en cuanto vuelva la señal."
              : "Tu sesión sigue abierta. Inténtalo de nuevo en unos minutos."}
          </p>
        </div>
        <Button className="w-full" onClick={retry} disabled={retrying}>
          {retrying && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
          {retrying ? "Reintentando..." : "Reintentar"}
        </Button>
        <Button variant="ghost" className="w-full" onClick={signOut}>Cerrar sesión</Button>
      </div>
    </main>
  );
}
