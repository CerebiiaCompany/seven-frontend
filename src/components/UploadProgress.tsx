import * as ProgressPrimitive from "@radix-ui/react-progress";
import { motion, useReducedMotion } from "framer-motion";
import { FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface UploadProgressProps {
  fileName: string;
  /** Bytes enviados hasta ahora. */
  loaded: number;
  /** Bytes totales; si se desconoce, la barra queda indeterminada. */
  total?: number;
  /** El envío terminó y el servidor aún no responde. */
  processing?: boolean;
  processingLabel?: string;
  /** Sin este callback no se muestra el botón de cancelar. */
  onCancel?: () => void;
}

const formatMB = (bytes: number) =>
  `${(bytes / (1024 * 1024)).toLocaleString("es-CO", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} MB`;

export function UploadProgress({
  fileName,
  loaded,
  total,
  processing = false,
  processingLabel = "Procesando archivo…",
  onCancel,
}: UploadProgressProps) {
  const reduceMotion = useReducedMotion();
  const sent = total ? Math.min(loaded, total) : loaded;
  // floor: nunca se muestra 100 % antes de que se haya enviado todo.
  const percent = !processing && total ? Math.floor((sent / total) * 100) : null;
  const status = processing ? processingLabel : "Subiendo…";
  const amount = total ? `${formatMB(sent)} / ${formatMB(total)}` : formatMB(sent);

  return (
    <div className="min-w-0 space-y-2 rounded-lg border border-border p-3">
      <div className="flex min-w-0 items-center gap-2">
        {processing ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
        ) : (
          <FileUp className="h-4 w-4 shrink-0 text-primary" />
        )}
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground" title={fileName}>
          {fileName}
        </p>
        {percent !== null && (
          <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{percent} %</span>
        )}
      </div>

      <ProgressPrimitive.Root
        value={percent}
        aria-label={`${processing ? "Procesando" : "Subiendo"} ${fileName}`}
        aria-valuetext={percent !== null ? `${percent} %, ${amount}` : status}
        className="relative h-2 w-full overflow-hidden rounded-full bg-secondary"
      >
        {percent !== null ? (
          <ProgressPrimitive.Indicator
            className="h-full bg-primary transition-[width] duration-300"
            style={{ width: `${percent}%` }}
          />
        ) : reduceMotion ? (
          <ProgressPrimitive.Indicator className="h-full w-full bg-primary/50" />
        ) : (
          <ProgressPrimitive.Indicator asChild>
            <motion.div
              className="h-full w-1/3 rounded-full bg-primary"
              animate={{ x: ["-100%", "300%"] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
            />
          </ProgressPrimitive.Indicator>
        )}
      </ProgressPrimitive.Root>

      <div className="flex min-h-9 items-center justify-between gap-2">
        <div className="min-w-0 text-xs text-muted-foreground">
          {/* Solo se anuncia el cambio de fase, no cada porcentaje. */}
          <p role="status">{status}</p>
          <p className="tabular-nums">{processing ? "No cierres esta ventana" : amount}</p>
        </div>
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            // El segundo clic de un doble clic en "Subir" puede caer aquí:
            // al aparecer la barra, el diálogo crece y se desplaza.
            onClick={(e) => e.detail <= 1 && onCancel()}
          >
            Cancelar subida
          </Button>
        )}
      </div>
    </div>
  );
}
