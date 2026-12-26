import { useEffect, useRef, useState, type DragEvent } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";

const ALLOWED_EXTENSIONS = ["png", "jpg", "jpeg", "webp"];
const MAX_SIZE_BYTES = 5 * 1024 * 1024;

function validateLogoFile(file: File): string | null {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !ALLOWED_EXTENSIONS.includes(extension)) {
    return "Formato no soportado. Usa PNG, JPG o WEBP.";
  }
  if (file.size > MAX_SIZE_BYTES) {
    return "El archivo no puede superar 5 MB.";
  }
  return null;
}

interface ClubLogoUploaderProps {
  logoUrl: string | null;
  onUploaded: (logoUrl: string | null) => void;
}

/** Logo del club: se guarda al elegirlo o soltarlo, sin esperar a "Guardar cambios". */
export function ClubLogoUploader({ logoUrl, onUploaded }: ClubLogoUploaderProps) {
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const handleFile = async (file: File) => {
    if (uploading) return;
    const validationError = validateLogoFile(file);
    if (validationError) {
      setError(validationError);
      toast({ title: validationError, variant: "destructive" });
      return;
    }

    setError(null);
    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("logo", file);
      const { data } = await api.put<{ logo: string | null }>("/club/settings/logo/", formData, {
        headers: { "Content-Type": undefined },
      });
      onUploaded(data.logo);
      toast({ title: "Logo actualizado correctamente" });
    } catch (err) {
      const message = apiErrorMessage(err, "No se pudo subir el logo. Inténtalo de nuevo.");
      setError(message);
      toast({ title: message, variant: "destructive" });
    } finally {
      // Se vuelve al logo guardado: el nuevo si se subió, el anterior si falló
      setPreview(null);
      setUploading(false);
    }
  };

  const onInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void handleFile(file);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  // Sin logo, o si no carga, se muestra el icono por defecto.
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const rawSrc = preview ?? logoUrl;
  const displaySrc = rawSrc && rawSrc !== brokenSrc ? rawSrc : `${import.meta.env.BASE_URL}icon.png`;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-6">
      <div
        role="button"
        tabIndex={0}
        aria-label="Subir escudo del club"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
        onDragLeave={() => setDragActive(false)}
        onDrop={onDrop}
        className={cn(
          "relative w-20 h-20 p-1 rounded-lg flex items-center justify-center overflow-hidden cursor-pointer border-2 border-dashed transition-colors flex-shrink-0",
          dragActive ? "border-primary" : "border-transparent",
          error && "border-destructive",
        )}
      >
        <img
          src={displaySrc}
          alt="Escudo del club"
          onError={() => setBrokenSrc(rawSrc)}
          className="w-full h-full object-contain"
        />
        {uploading && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
            <Loader2 className="w-5 h-5 text-white animate-spin" />
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={onInputChange}
        />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold">Escudo del club</p>
        <p className="text-xs text-muted-foreground">PNG, JPG o WEBP, máximo 5 MB. Se guarda al elegir el archivo.</p>
        {error && <p role="alert" className="text-xs text-destructive mt-1">{error}</p>}
      </div>
      <Button
        type="button"
        variant="outline"
        className="gap-2 w-full sm:w-auto"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
      >
        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
        {uploading ? "Subiendo..." : "Subir logo"}
      </Button>
    </div>
  );
}
