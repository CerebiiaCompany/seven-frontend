import { useEffect, useState } from "react";
import { ImageOff, Loader2, RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface ProfessionalCardImageProps {
  src: string;
  alt: string;
  className?: string;
  /** Pide una URL nueva (las URLs prefirmadas de S3/MinIO vencen). */
  onRefresh?: () => void | Promise<unknown>;
}

/**
 * Imagen de la tarjeta profesional con estado de error: si la URL prefirmada
 * venció o no carga, muestra un aviso con "Actualizar" en vez de una imagen rota.
 */
export function ProfessionalCardImage({ src, alt, className, onRefresh }: ProfessionalCardImageProps) {
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => setFailed(false), [src]);

  if (failed) {
    return (
      <div className={`flex flex-col items-center justify-center gap-2 bg-muted/50 text-muted-foreground text-center p-4 ${className ?? ""}`}>
        <ImageOff className="w-6 h-6" />
        <p className="text-xs">No se pudo cargar la imagen. El enlace pudo haber vencido.</p>
        {onRefresh && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5 text-xs"
            disabled={refreshing}
            onClick={async (event) => {
              event.stopPropagation();
              setRefreshing(true);
              try {
                await onRefresh();
              } finally {
                setRefreshing(false);
                setFailed(false);
              }
            }}
          >
            {refreshing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Actualizar
          </Button>
        )}
      </div>
    );
  }

  return <img src={src} alt={alt} className={className} onError={() => setFailed(true)} />;
}

interface ProfessionalCardViewerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  url: string | null;
  ownerName?: string;
  onRefresh?: () => void | Promise<unknown>;
}

/** Visor a tamaño completo de la tarjeta profesional de un psicólogo. */
export function ProfessionalCardViewer({ open, onOpenChange, url, ownerName, onRefresh }: ProfessionalCardViewerProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-3xl p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Tarjeta profesional</DialogTitle>
          <DialogDescription>{ownerName ? ownerName : "Foto de la tarjeta profesional"}</DialogDescription>
        </DialogHeader>
        {url ? (
          <div className="flex justify-center rounded-lg bg-muted/30 overflow-hidden">
            <ProfessionalCardImage
              src={url}
              alt={ownerName ? `Tarjeta profesional de ${ownerName}` : "Tarjeta profesional"}
              className="max-h-[70vh] w-auto max-w-full object-contain min-h-[160px]"
              onRefresh={onRefresh}
            />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No hay tarjeta profesional cargada.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
