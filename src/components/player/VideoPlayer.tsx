import { useState } from "react";
import { AlertTriangle, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface VideoPlayerProps {
  src: string | null;
  /** Pide una URL nueva (las de los videos privados caducan) antes de volver a intentar. */
  onRetry: () => Promise<unknown>;
}

/** Reproductor con carga y error visibles. Sin descarga, igual que en Contenido. */
export function VideoPlayer({ src, onRetry }: VideoPlayerProps) {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(src ? "loading" : "failed");
  const [attempt, setAttempt] = useState(0);

  const retry = async () => {
    setStatus("loading");
    await onRetry();
    setAttempt((n) => n + 1);
  };

  if (status === "failed") {
    return (
      <div role="alert" className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-lg border border-border bg-muted/40 p-4 text-center">
        <AlertTriangle className="h-6 w-6 text-destructive" />
        <div>
          <p className="text-sm font-medium text-foreground">No se pudo reproducir el video</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Revisa tu conexión. Si sigue igual, este navegador no puede leer el archivo: súbelo de nuevo en MP4 (H.264).
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={retry}><RotateCcw className="h-3.5 w-3.5" /> Reintentar</Button>
      </div>
    );
  }

  return (
    <div className="relative">
      {src && (
        <video
          // Cada intento monta un <video> nuevo: el que falló no se recupera solo.
          key={`${src}-${attempt}`}
          src={src}
          controls
          controlsList="nodownload"
          onContextMenu={(e) => e.preventDefault()}
          onLoadedData={(e) => setStatus(e.currentTarget.videoWidth === 0 ? "failed" : "ready")}
          onError={() => setStatus("failed")}
          autoPlay
          playsInline
          className="aspect-video max-h-[65dvh] w-full rounded-lg bg-black"
        />
      )}
      {status === "loading" && (
        <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm text-white">
          <Loader2 className="h-5 w-5 animate-spin" /> Cargando video…
        </div>
      )}
    </div>
  );
}
