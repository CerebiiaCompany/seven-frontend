import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Play, Trash2, Upload, Video } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UploadProgress } from "@/components/UploadProgress";
import { VideoThumbnail } from "@/components/VideoThumbnail";
import { toast } from "@/hooks/use-toast";
import { useUnsavedChangesPrompt } from "@/hooks/use-unsaved-changes-prompt";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { VideoPlayer } from "./VideoPlayer";

interface PlayerVideo {
  id: string;
  title: string;
  /** URL temporal y personal; caduca a las pocas horas. */
  video: string | null;
  uploaded_by_name: string | null;
  can_delete: boolean;
  created_at: string;
}

const EXTENSIONS = ["mp4", "mov", "webm", "mkv"];
const MAX_BYTES = 500 * 1024 * 1024;
/** Las URLs duran al menos 6 h: se renuevan al volver a la pestaña pasada una hora. */
const MAX_AGE_MS = 60 * 60 * 1000;

const invalidReason = (file: File) => {
  if (!EXTENSIONS.includes(file.name.split(".").pop()?.toLowerCase() ?? "")) return "solo se permiten MP4, MOV, WEBM o MKV";
  if (file.size === 0) return "el archivo está vacío";
  return file.size > MAX_BYTES ? "supera los 500 MB" : null;
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });

/** Galería de videos del perfil (administrador y entrenador a cargo). */
export function PlayerVideos({ playerId }: { playerId: string }) {
  const url = `/players/${playerId}/videos/`;
  const [videos, setVideos] = useState<PlayerVideo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<PlayerVideo | null>(null);
  const [upload, setUpload] = useState<{ name: string; loaded: number; total: number } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const loadedAt = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const playing = videos?.find((v) => v.id === playingId) ?? null;

  useUnsavedChangesPrompt("Se está subiendo un video. Si sales, se cancelará la subida. ¿Salir?", !!upload);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<PlayerVideo[]>(url);
      loadedAt.current = Date.now();
      setVideos(data);
      setError(null);
    } catch (e) {
      setError(apiErrorMessage(e, "No se pudieron cargar los videos."));
    }
  }, [url]);

  useEffect(() => {
    load();
    const refresh = () => {
      if (document.visibilityState === "visible" && Date.now() - loadedAt.current > MAX_AGE_MS) load();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      controller.current?.abort();
    };
  }, [load]);

  /** De a uno: así cada archivo tiene su avance y uno que falle no detiene a los demás. */
  const uploadFiles = async (files: File[]) => {
    if (controller.current || !files.length) return;
    const current = new AbortController();
    controller.current = current;
    for (const file of files) {
      if (current.signal.aborted) break;
      const reason = invalidReason(file);
      if (reason) {
        toast({ title: `No se subió ${file.name}: ${reason}`, variant: "destructive" });
        continue;
      }
      setUpload({ name: file.name, loaded: 0, total: file.size });
      const body = new FormData();
      body.append("video", file);
      try {
        await api.post(url, body, {
          headers: { "Content-Type": undefined },
          timeout: 0, // un video grande tarda más que el límite por defecto del cliente
          signal: current.signal,
          onUploadProgress: ({ loaded, total = file.size }) => setUpload({ name: file.name, loaded, total }),
        });
        toast({ title: "Video subido correctamente" });
        await load();
      } catch (e) {
        if (current.signal.aborted) toast({ title: "Subida cancelada" });
        else toast({ title: `No se subió ${file.name}: ${apiErrorMessage(e, "revisa tu conexión e inténtalo de nuevo")}`, variant: "destructive" });
      }
    }
    controller.current = null;
    setUpload(null);
  };

  const remove = async (video: PlayerVideo) => {
    try {
      await api.delete(`${url}${video.id}/`);
      toast({ title: "Video eliminado" });
      await load();
    } catch (e) {
      toast({ title: apiErrorMessage(e, "No se pudo eliminar el video"), variant: "destructive" });
    }
  };

  const pick = () => input.current?.click();

  return (
    <section className="glass-card min-w-0 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-display font-semibold text-foreground">
          <Video className="h-4 w-4 text-primary" /> Galería de videos
          {!!videos?.length && <Badge variant="secondary" className="text-[10px]">{videos.length}</Badge>}
        </h3>
        {videos && (
          <>
            <input
              ref={input} type="file" multiple className="hidden" aria-label="Archivos de video"
              accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mkv"
              onChange={(e) => { uploadFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }}
            />
            <Button size="sm" onClick={pick} disabled={!!upload}><Upload className="h-3.5 w-3.5" /> Subir videos</Button>
          </>
        )}
      </div>

      {upload && (
        <div className="mb-4">
          <UploadProgress
            fileName={upload.name} loaded={upload.loaded} total={upload.total}
            processing={upload.loaded >= upload.total} processingLabel="Guardando video…"
            onCancel={() => controller.current?.abort()}
          />
        </div>
      )}

      {error ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {error} <button type="button" className="underline" onClick={load}>Reintentar</button>
        </p>
      ) : !videos ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</p>
      ) : videos.length === 0 ? (
        !upload && (
          <button
            type="button" onClick={pick}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); uploadFiles(Array.from(e.dataTransfer.files)); }}
            className="w-full rounded-xl border-2 border-dashed border-border p-6 text-center transition-colors hover:bg-muted/30 sm:p-10"
          >
            <Video className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
            <span className="block text-sm font-medium text-foreground">Arrastra videos aquí o haz clic</span>
            <span className="mt-1 block text-xs text-muted-foreground">MP4, MOV, WEBM o MKV. Máximo 500 MB.</span>
          </button>
        )
      ) : (
        <ul className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {videos.map((video) => (
            <li key={video.id} className="group relative min-w-0">
              <div className="relative aspect-video overflow-hidden rounded-lg border border-border transition-colors group-hover:border-primary/60">
                <VideoThumbnail src={video.video} />
                <span className="absolute inset-0 m-auto flex h-11 w-11 items-center justify-center rounded-full bg-black/65 text-white transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                  <Play className="h-4 w-4 fill-current" />
                </span>
              </div>
              {/* El ::after estira el botón a toda la tarjeta. */}
              <button
                type="button" onClick={() => setPlayingId(video.id)} aria-label={`Reproducir ${video.title}`}
                className="mt-2 block w-full text-left text-sm font-medium text-foreground after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
              >
                <span className="line-clamp-2 [overflow-wrap:anywhere]">{video.title}</span>
              </button>
              <p className="text-xs text-muted-foreground">{formatDate(video.created_at)}</p>
              {video.can_delete && (
                <button
                  type="button" onClick={() => setDeleting(video)} aria-label={`Eliminar ${video.title}`}
                  className="absolute right-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white transition-colors hover:bg-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!playing} onOpenChange={(open) => !open && setPlayingId(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-lg sm:max-w-3xl [&>*]:min-w-0">
          <DialogHeader className="pr-6 text-left">
            <DialogTitle className="leading-snug [overflow-wrap:anywhere]">{playing?.title}</DialogTitle>
            <DialogDescription>
              {playing && [formatDate(playing.created_at), playing.uploaded_by_name].filter(Boolean).join(" · ")}
            </DialogDescription>
          </DialogHeader>
          {playing && <VideoPlayer key={playing.id} src={playing.video} onRetry={load} />}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent className="w-[calc(100%-2rem)] rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este video?</AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:anywhere]">
              «{deleting?.title}» dejará de aparecer en el perfil. No se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleting && remove(deleting)}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
