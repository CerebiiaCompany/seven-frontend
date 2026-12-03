import { useEffect, useRef, useState, type DragEvent } from "react";
import { isAxiosError } from "axios";
import { motion } from "framer-motion";
import { IdCard, Loader2, Maximize2, RefreshCw, Trash2, Upload } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ProfessionalCardImage, ProfessionalCardViewer } from "@/components/ProfessionalCardViewer";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

const ENDPOINT = "/auth/me/professional-card/";
const ALLOWED_EXTENSIONS = ["png", "jpg", "jpeg", "webp"];
const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const ACCEPT = ".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp";

function validateCardFile(file: File): string | null {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !ALLOWED_EXTENSIONS.includes(extension)) {
    return "Formato no soportado. Usa PNG, JPG o WEBP.";
  }
  if (file.size > MAX_SIZE_BYTES) return "El archivo no puede superar 5 MB.";
  return null;
}

function apiErrorMessage(err: unknown): string | null {
  if (!isAxiosError(err)) return null;
  const data = err.response?.data as { error?: { message?: string }; detail?: string } | undefined;
  return data?.error?.message || data?.detail || null;
}

/**
 * Tarjeta profesional del psicólogo (en `/settings`): subir con vista previa
 * antes de guardar, ver a tamaño completo, reemplazar y eliminar.
 * Backend: `PUT/DELETE /auth/me/professional-card/`; la URL viene en `/auth/me/`.
 */
export function ProfessionalCardPanel() {
  const { user, refreshUser } = useAuth();
  const cardUrl = user?.professional_card ?? null;

  const [pending, setPending] = useState<{ file: File; preview: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (pending) URL.revokeObjectURL(pending.preview); }, [pending]);

  const pickFile = (file: File) => {
    const validationError = validateCardFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setPending({ file, preview: URL.createObjectURL(file) });
  };

  const onInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) pickFile(file);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) pickFile(file);
  };

  const save = async () => {
    if (!pending) return;
    setSaving(true);
    try {
      const formData = new FormData();
      formData.append("professional_card", pending.file);
      await api.put(ENDPOINT, formData, { headers: { "Content-Type": undefined } });
      await refreshUser();
      setPending(null);
      toast({ title: "Tarjeta profesional guardada" });
    } catch (err) {
      toast({ title: apiErrorMessage(err) || "No se pudo subir la tarjeta profesional", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await api.delete(ENDPOINT);
      await refreshUser();
      setConfirmDelete(false);
      toast({ title: "Tarjeta profesional eliminada" });
    } catch (err) {
      toast({ title: apiErrorMessage(err) || "No se pudo eliminar la tarjeta profesional", variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  const openPicker = () => inputRef.current?.click();

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: 0.03 }}>
      <Card className="p-5 sm:p-6 transition-shadow hover:shadow-md">
        <div className="flex items-center gap-2 mb-1">
          <IdCard className="w-4 h-4 text-primary" />
          <h3 className="font-semibold">Tarjeta profesional</h3>
        </div>
        <p className="text-xs text-muted-foreground mb-4">
          Foto de tu tarjeta profesional de psicólogo. PNG, JPG o WEBP, máximo 5 MB.
        </p>

        <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={onInputChange} />

        {pending ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-border bg-muted/30 overflow-hidden flex justify-center">
              <img src={pending.preview} alt="Vista previa de la tarjeta profesional" className="max-h-64 w-auto max-w-full object-contain" />
            </div>
            <p className="text-xs text-muted-foreground truncate">{pending.file.name}</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <Button className="gap-1.5" disabled={saving} onClick={save}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                {saving ? "Guardando..." : "Guardar tarjeta"}
              </Button>
              <Button variant="ghost" disabled={saving} onClick={() => setPending(null)}>Cancelar</Button>
            </div>
          </div>
        ) : cardUrl ? (
          <div className="flex flex-col sm:flex-row gap-4 sm:items-center">
            <button
              type="button"
              onClick={() => setViewerOpen(true)}
              aria-label="Ver tarjeta profesional en tamaño completo"
              className="group relative w-full sm:w-56 aspect-[3/2] rounded-lg border border-border bg-muted/30 overflow-hidden flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ProfessionalCardImage
                src={cardUrl}
                alt="Tarjeta profesional"
                className="w-full h-full object-cover"
                onRefresh={refreshUser}
              />
              <span className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center pointer-events-none">
                <Maximize2 className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
              </span>
            </button>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setViewerOpen(true)}>
                <Maximize2 className="w-3.5 h-3.5" /> Ver
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={openPicker}>
                <RefreshCw className="w-3.5 h-3.5" /> Reemplazar
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-destructive hover:text-destructive"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="w-3.5 h-3.5" /> Eliminar
              </Button>
            </div>
          </div>
        ) : (
          <div
            role="button"
            tabIndex={0}
            aria-label="Subir foto de la tarjeta profesional"
            onClick={openPicker}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openPicker();
              }
            }}
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
            className={cn(
              "flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center cursor-pointer transition-colors",
              dragActive ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/40",
            )}
          >
            <Upload className="w-6 h-6 text-muted-foreground" />
            <p className="text-sm font-medium">Sube una foto de tu tarjeta profesional</p>
            <p className="text-xs text-muted-foreground">Arrastra la imagen aquí o</p>
            <Button type="button" size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); openPicker(); }}>
              Seleccionar imagen
            </Button>
          </div>
        )}

        {error && <p className="text-xs text-destructive mt-2">{error}</p>}
      </Card>

      <ProfessionalCardViewer
        open={viewerOpen}
        onOpenChange={setViewerOpen}
        url={cardUrl}
        ownerName={user?.full_name}
        onRefresh={refreshUser}
      />

      <AlertDialog open={confirmDelete} onOpenChange={(open) => !deleting && setConfirmDelete(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar la tarjeta profesional?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borrará la foto de tu tarjeta profesional. Podrás subir una nueva cuando quieras.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => { e.preventDefault(); void remove(); }}
            >
              {deleting ? "Eliminando..." : "Eliminar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </motion.div>
  );
}
