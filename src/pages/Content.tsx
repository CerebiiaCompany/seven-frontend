import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { AxiosProgressEvent } from "axios";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { apiErrorMessage } from "@/lib/apiError";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ListPagination } from "@/components/ListPagination";
import { PremiumDialog, PremiumSummary, type PremiumStatus } from "@/components/PremiumDialog";
import { UploadProgress } from "@/components/UploadProgress";
import { VideoThumbnail } from "@/components/VideoThumbnail";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Video, Play, Lock, Search, Upload, Trash2, Loader2, Clock, AlertCircle } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { usePagination } from "@/hooks/use-pagination";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Tipos + fetchers de "Contenido" (biblioteca de videos, backend en S3)
// ---------------------------------------------------------------------------

type MediaCategory = "tecnica" | "tactica" | "fisico" | "partidos" | "salud";

interface MediaAsset {
  id: string;
  title: string;
  description: string;
  category: MediaCategory;
  /** `null` si no hay archivo o si es premium y el jugador no tiene un plan vigente. */
  video: string | null;
  premium: boolean;
  views: number;
  uploaded_by_name: string | null;
  created_at: string;
}

const CATEGORY_OPTIONS: { value: MediaCategory; label: string }[] = [
  { value: "tecnica", label: "Técnica" },
  { value: "tactica", label: "Táctica" },
  { value: "fisico", label: "Físico" },
  { value: "partidos", label: "Partidos" },
  { value: "salud", label: "Salud" },
];

const CATEGORY_LABEL: Record<MediaCategory, string> = Object.fromEntries(
  CATEGORY_OPTIONS.map((c) => [c.value, c.label]),
) as Record<MediaCategory, string>;

const ALL_CATEGORIES = "Todas";
const categoryPills = [ALL_CATEGORIES, ...CATEGORY_OPTIONS.map((c) => c.label)];

const listMediaAssets = async () => {
  const { data } = await api.get<MediaAsset[]>("/content/videos/");
  return data;
};

const createMediaAsset = async (
  payload: {
    title: string;
    description: string;
    category: MediaCategory;
    premium: boolean;
    video: File;
  },
  options: { signal: AbortSignal; onUploadProgress: (event: AxiosProgressEvent) => void },
) => {
  const formData = new FormData();
  formData.append("title", payload.title);
  formData.append("description", payload.description);
  formData.append("category", payload.category);
  formData.append("premium", String(payload.premium));
  formData.append("video", payload.video);
  // Sin timeout: un video de cientos de MB tarda bastante más que los 15 s
  // por defecto del cliente y axios abortaba la subida a mitad de camino.
  const { data } = await api.post<MediaAsset>("/content/videos/", formData, {
    headers: { "Content-Type": undefined },
    timeout: 0,
    ...options,
  });
  return data;
};

const registerView = async (id: string) => {
  await api.post(`/content/videos/${id}/view/`);
};

const deleteMediaAsset = async (id: string) => {
  await api.delete(`/content/videos/${id}/`);
};

/** Cada cuánto se consulta un pago que sigue en proceso. */
const PROCESSING_POLL_MS = 10_000;
// La URL de un premium caduca a las horas: una pestaña que lleva rato abierta
// recarga la lista al volver a ella.
const ASSETS_MAX_AGE_MS = 60 * 60 * 1000;

/** Múltiplo de 1, 2, 3 y 4 columnas: las páginas completas no dejan huecos en la cuadrícula. */
const PAGE_SIZE = 12;

const GRID_CLASS = "grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";

// min-w-0 en los hijos: sin él, un título largo sin cortes ensancha la
// cuadrícula del diálogo y el contenido se sale por la derecha.
const DIALOG_CLASS =
  "max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-lg outline-none [&>*]:min-w-0";

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });

const formatViews = (views: number) =>
  `${views.toLocaleString("es-CO")} ${views === 1 ? "vista" : "vistas"}`;

function PremiumBadge({ locked, className }: { locked: boolean; className?: string }) {
  return (
    <Badge variant="outline" className={cn("shrink-0 gap-1 border-transparent bg-black/75 text-white", className)}>
      {locked && <Lock className="h-3 w-3 text-primary" />}
      Premium
    </Badge>
  );
}

interface VideoCardProps {
  item: MediaAsset;
  locked: boolean;
  onOpen: () => void;
  /** Solo para quien gestiona el contenido; sin él la tarjeta es de consulta. */
  onDelete?: () => void;
}

function VideoCard({ item, locked, onOpen, onDelete }: VideoCardProps) {
  return (
    <li className="group relative min-w-0">
      <div className="relative aspect-video overflow-hidden rounded-lg border border-border transition-colors group-hover:border-primary/60">
        <VideoThumbnail src={item.video} />
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/65 text-white transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
            {locked ? <Lock className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
          </span>
        </div>
        {item.premium && <PremiumBadge locked={locked} className="absolute left-2 top-2" />}
      </div>

      <div className="mt-3 space-y-1.5">
        <h2 className="font-body text-base font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
          {/* El ::after estira el botón a toda la tarjeta. */}
          <button
            type="button"
            onClick={onOpen}
            className="text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-offset-4 focus-visible:after:ring-offset-background"
          >
            <span className="line-clamp-2">{item.title}</span>
          </button>
        </h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{CATEGORY_LABEL[item.category]}</span>
          <span>{formatDate(item.created_at)}</span>
          {onDelete && <span>{formatViews(item.views)}</span>}
        </div>
        {item.description && (
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
            {item.description}
          </p>
        )}
      </div>

      {/* Después del título en el DOM: primero se abre, luego se elimina. */}
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="absolute right-2 top-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 text-white transition-colors hover:bg-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:w-9"
          aria-label={`Eliminar ${item.title}`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

export default function Content() {
  const { user } = useAuth();
  const navigate = useNavigate();
  // El jugador solo consulta (el backend aplica la misma regla).
  const canManage = user?.role === "admin" || user?.role === "aux_admin";

  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState(ALL_CATEGORIES);
  const [activeTab, setActiveTab] = useState("all");
  /** Videos subidos en esta visita: cada uno devuelve la lista a la primera página. */
  const [uploadCount, setUploadCount] = useState(0);

  const isPlayer = user?.role === "player";
  /** Plan Premium del jugador; `null` si no ha cargado. */
  const [premium, setPremium] = useState<PremiumStatus | null>(null);
  const [plansOpen, setPlansOpen] = useState(false);
  /** Resultado de la verificación al volver del pago */
  const [paymentReturn, setPaymentReturn] = useState<"verifying" | "failed" | null>(null);
  const [selectedItem, setSelectedItem] = useState<MediaAsset | null>(null);
  const [playingItem, setPlayingItem] = useState<MediaAsset | null>(null);
  // Reproductor cuya vista ya se contó. Cada apertura monta un <video> nuevo, así
  // que pausar, adelantar o el buffering (que repiten `playing`) no suman otra.
  const countedPlayer = useRef<HTMLVideoElement | null>(null);
  const [deletingItem, setDeletingItem] = useState<MediaAsset | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  // null = no hay subida en curso
  const [upload, setUpload] = useState<{ loaded: number; total: number; processing: boolean } | null>(null);
  const uploading = upload !== null;
  const uploadController = useRef<AbortController | null>(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    category: "tecnica" as MediaCategory,
    premium: false,
    video: null as File | null,
  });

  const assetsLoadedAt = useRef(0);
  const loadAssets = useCallback(async () => {
    assetsLoadedAt.current = Date.now();
    try {
      const data = await listMediaAssets();
      setAssets(data);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
      toast({ title: "No se pudo cargar el contenido", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAssets();
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - assetsLoadedAt.current > ASSETS_MAX_AGE_MS) loadAssets();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [loadAssets]);

  const activeUntil = useRef<string | null>();
  const loadPremium = useCallback(async () => {
    try {
      const { data } = await api.get<PremiumStatus>("/payments/me/premium/");
      setPremium(data);
      // Se activó, se renovó o venció con la página abierta: los premium pasan
      // de bloqueados a disponibles (o al revés) sin volver a entrar.
      if (activeUntil.current !== undefined && activeUntil.current !== data.active_until) loadAssets();
      activeUntil.current = data.active_until;
    } catch {
      // Se conserva el último estado; sin ninguno, el diálogo ofrece reintentar.
    }
  }, [loadAssets]);

  useEffect(() => {
    if (!isPlayer) return;
    loadPremium();
    // La pasarela vuelve a /content?id=<transacción>. El backend la consulta (no
    // se confía en la URL) y, si está aprobada, activa el plan.
    const params = new URLSearchParams(window.location.search);
    const transactionId = params.get("id");
    if (transactionId) {
      // Con el router y no con `history`: si él conserva el `id`, cambiar de
      // página lo devolvería a la URL y al recargar se verificaría otra vez.
      params.delete("id");
      navigate({ search: params.toString() }, { replace: true });
      setPaymentReturn("verifying");
      api.post<{ status: string }>("/payments/me/verify/", { transaction_id: transactionId })
        .then(({ data }) => {
          setPaymentReturn(null);
          if (data.status === "approved") {
            toast({ title: "¡Pago aprobado!", description: "Ya puedes ver los videos premium." });
          } else if (data.status === "pending") {
            toast({ title: "Pago en proceso", description: "Aún no se confirma la transacción." });
          } else {
            setPaymentReturn("failed");
            toast({ title: "El pago no fue aprobado", description: "Puedes intentarlo de nuevo.", variant: "destructive" });
          }
        })
        .catch((error) => {
          setPaymentReturn(null);
          toast({
            title: "No pudimos verificar el pago",
            description: apiErrorMessage(error, "Lo confirmaremos en unos momentos."),
            variant: "destructive",
          });
        })
        .finally(loadPremium);
    }
    // El pago se abre en otra pestaña: al volver a esta refrescamos el plan.
    const onVisible = () => { if (document.visibilityState === "visible") loadPremium(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [isPlayer, loadPremium, navigate]);

  const processing = premium?.charge?.processing ?? false;
  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(loadPremium, PROCESSING_POLL_MS);
    return () => window.clearInterval(timer);
  }, [processing, loadPremium]);

  const isLocked = (item: MediaAsset) => item.premium && !item.video && !canManage && !premium?.active;
  const showPlans = (item: MediaAsset | null) => {
    setSelectedItem(item);
    setPlansOpen(true);
  };
  const paymentNotice =
    paymentReturn === "verifying" ? { icon: Loader2, text: "Verificando tu pago..." }
    : processing ? { icon: Clock, text: "Tu pago está en verificación. Los videos se desbloquean apenas se confirme." }
    : paymentReturn === "failed" ? { icon: AlertCircle, text: "El pago no fue aprobado. Puedes intentarlo de nuevo." }
    : null;

  const filtered = assets.filter((item) => {
    const matchesSearch =
      item.title.toLowerCase().includes(search.toLowerCase()) ||
      item.description.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = activeCategory === ALL_CATEGORIES || CATEGORY_LABEL[item.category] === activeCategory;
    return matchesSearch && matchesCategory;
  });
  const free = filtered.filter((item) => !item.premium);
  const paid = filtered.filter((item) => item.premium);

  // La API entrega todos los videos: se filtra sobre el total y se pagina aquí.
  // Cada pestaña recuerda su página.
  const resetKey = JSON.stringify([search, activeCategory, uploadCount]);
  const paginate = (total: number, param: string) => ({
    total: loading ? undefined : total, pageSize: PAGE_SIZE, param, resetKey,
  });
  const allPages = usePagination(paginate(filtered.length, "todos"));
  const freePages = usePagination(paginate(free.length, "gratis"));
  const paidPages = usePagination(paginate(paid.length, "premium"));
  const [items, pagination] =
    activeTab === "free" ? [free, freePages] : activeTab === "premium" ? [paid, paidPages] : [filtered, allPages];

  const totalViews = assets.reduce((sum, a) => sum + a.views, 0);
  const premiumCount = assets.filter((a) => a.premium).length;

  const clearFilters = () => {
    setSearch("");
    setActiveCategory(ALL_CATEGORIES);
    setActiveTab("all");
  };

  const resetForm = () => {
    setForm({ title: "", description: "", category: "tecnica", premium: false, video: null });
  };

  const handleUpload = async () => {
    if (uploadController.current) return;
    if (!form.title.trim()) {
      toast({ title: "El título es obligatorio", variant: "destructive" });
      return;
    }
    if (!form.video) {
      toast({ title: "Selecciona un archivo de video", variant: "destructive" });
      return;
    }
    const { video } = form;
    const controller = new AbortController();
    uploadController.current = controller;
    setUpload({ loaded: 0, total: video.size, processing: false });
    try {
      await createMediaAsset(
        { ...form, video },
        {
          signal: controller.signal,
          // Si api.ts reintenta tras un 401, el progreso vuelve a empezar y la
          // fase regresa sola a "subiendo".
          onUploadProgress: ({ loaded, total = video.size }) =>
            setUpload({ loaded, total, processing: loaded >= total }),
        },
      );
      toast({ title: "Video subido correctamente" });
      setUploadOpen(false);
      resetForm();
      // Los más recientes van primero: sin filtros y en la página 1, se ve el nuevo.
      clearFilters();
      setUploadCount((count) => count + 1);
      loadAssets();
    } catch (error) {
      if (controller.signal.aborted) {
        toast({ title: "Subida cancelada" });
      } else {
        toast({ title: apiErrorMessage(error, "No se pudo subir el video"), variant: "destructive" });
      }
    } finally {
      uploadController.current = null;
      setUpload(null);
    }
  };

  const handlePlaying = (player: HTMLVideoElement, id: string) => {
    // El staff reproduce para revisar: contarlo inflaría el dato.
    if (user?.role !== "player" || countedPlayer.current === player) return;
    countedPlayer.current = player;
    // En segundo plano: si falla, el video sigue sin molestar al jugador.
    registerView(id).catch(() => {});
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteMediaAsset(id);
      setAssets((prev) => prev.filter((a) => a.id !== id));
      toast({ title: "Video eliminado" });
    } catch {
      toast({ title: "No se pudo eliminar el video", variant: "destructive" });
    }
  };

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-[1500px] space-y-6 p-4 sm:p-6 lg:p-8">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold text-foreground">Contenido</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {canManage ? "Biblioteca de videos y material deportivo" : "Videos del club para que entrenes y mejores tu juego"}
            </p>
          </div>
          {canManage && (
            <Button className="min-h-11 w-full gap-2 font-semibold sm:w-auto" onClick={() => setUploadOpen(true)}>
              <Upload className="h-4 w-4" />
              Subir Contenido
            </Button>
          )}
          {premium && (premium.active_until || premiumCount > 0) && (
            <PremiumSummary premium={premium} onShowPlans={() => showPlans(null)} />
          )}
        </div>

        {paymentNotice && (
          <p role="status" className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 text-sm text-foreground">
            <paymentNotice.icon
              className={cn(
                "h-4 w-4 shrink-0 text-muted-foreground",
                paymentNotice.icon === Loader2 && "animate-spin",
                paymentNotice.icon === AlertCircle && "text-destructive",
              )}
            />
            {paymentNotice.text}
          </p>
        )}

        {/* Stats */}
        {canManage && (
          <dl className="glass-card grid grid-cols-4 divide-x divide-border py-3">
            {[
              { label: "Videos", value: assets.length },
              { label: "Premium", value: premiumCount },
              { label: "Gratis", value: assets.length - premiumCount },
              { label: "Vistas", value: totalViews },
            ].map((stat) => (
              <div
                key={stat.label}
                className="flex min-w-0 flex-col-reverse items-center px-2 sm:flex-row-reverse sm:items-baseline sm:justify-center sm:gap-2"
              >
                <dt className="text-xs text-muted-foreground sm:text-sm">{stat.label}</dt>
                <dd className="text-lg font-bold tabular-nums text-foreground">
                  {loading ? "–" : stat.value.toLocaleString("es-CO")}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {/* Filters */}
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
          <div className="relative md:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar contenido..."
              aria-label="Buscar contenido"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-11 bg-card pl-10 placeholder:text-muted-foreground md:h-10"
            />
          </div>
          <Tabs value={activeTab} onValueChange={setActiveTab} className="md:order-last md:ml-auto">
            <TabsList className="grid h-11 w-full grid-cols-3 md:h-10 md:w-auto">
              <TabsTrigger className="h-full" value="all">Todos</TabsTrigger>
              <TabsTrigger className="h-full" value="free">Gratis</TabsTrigger>
              <TabsTrigger className="h-full" value="premium">Premium</TabsTrigger>
            </TabsList>
          </Tabs>
          <div
            role="group"
            aria-label="Filtrar por categoría"
            className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0"
          >
            {categoryPills.map((cat) => (
              <Button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                variant="outline"
                size="sm"
                aria-pressed={activeCategory === cat}
                className={cn(
                  "h-10 shrink-0 rounded-full px-4 md:h-9 md:px-3.5",
                  activeCategory === cat
                    ? "border-primary/60 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
                    : "bg-transparent text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                {cat}
              </Button>
            ))}
          </div>
        </div>

        {/* Content Grid */}
        {loading ? (
          <div className={GRID_CLASS} role="status" aria-label="Cargando contenido">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="space-y-3">
                <Skeleton className="aspect-video w-full rounded-lg" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            ))}
          </div>
        ) : items.length > 0 ? (
          <div ref={pagination.listRef} className="scroll-mt-20 lg:scroll-mt-6">
            <ul className={GRID_CLASS}>
              {pagination.slice(items).map((item) => (
                <VideoCard
                  key={item.id}
                  item={item}
                  locked={isLocked(item)}
                  onOpen={() => (isLocked(item) ? showPlans(item) : setPlayingItem(item))}
                  onDelete={canManage ? () => setDeletingItem(item) : undefined}
                />
              ))}
            </ul>
            <ListPagination pagination={pagination} label="videos" className="mt-8" />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed border-border px-4 py-14 text-center">
            <Video className="h-9 w-9 text-muted-foreground" strokeWidth={1.5} />
            {loadFailed ? (
              <>
                <p className="font-medium text-foreground">No se pudo cargar el contenido</p>
                <Button variant="outline" onClick={loadAssets}>Reintentar</Button>
              </>
            ) : assets.length === 0 ? (
              <>
                <div className="space-y-1">
                  <p className="font-medium text-foreground">Aún no hay videos</p>
                  <p className="text-sm text-muted-foreground">
                    {canManage ? "Los videos que subas aparecerán aquí." : "Cuando el club publique videos, los verás aquí."}
                  </p>
                </div>
                {canManage && (
                  <Button variant="outline" onClick={() => setUploadOpen(true)}>Subir el primer video</Button>
                )}
              </>
            ) : (
              <>
                <p className="font-medium text-foreground">Ningún video coincide con los filtros</p>
                <Button variant="outline" onClick={clearFilters}>Limpiar filtros</Button>
              </>
            )}
          </div>
        )}

        {/* Dialog: subir contenido */}
        <Dialog
          open={uploadOpen}
          onOpenChange={(open) => {
            // Esc, clic fuera y X no cierran mientras hay una subida en curso.
            if (uploading) return;
            setUploadOpen(open);
            if (!open) resetForm();
          }}
        >
          <DialogContent
            className={cn(DIALOG_CLASS, "sm:max-w-md", uploading && "[&>button]:hidden")}
          >
            <DialogHeader className="pr-6 text-left">
              <DialogTitle className="flex items-center gap-2 text-foreground">
                <Upload className="w-5 h-5 text-primary" />
                Subir Contenido
              </DialogTitle>
              <DialogDescription>Elige el video y completa sus datos para agregarlo a la biblioteca.</DialogDescription>
            </DialogHeader>

            <fieldset disabled={uploading} className="min-w-0 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="content-title">Título</Label>
                <Input
                  id="content-title"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Ej. Técnica de pase largo"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="content-description">Descripción</Label>
                <Textarea
                  id="content-description"
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Opcional"
                  rows={3}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="content-category">Categoría</Label>
                <Select
                  value={form.category}
                  onValueChange={(v) => setForm((f) => ({ ...f, category: v as MediaCategory }))}
                >
                  <SelectTrigger id="content-category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORY_OPTIONS.map((c) => (
                      <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="content-video">Archivo de video</Label>
                <Input
                  id="content-video"
                  type="file"
                  className="h-11 cursor-pointer p-1.5 text-muted-foreground file:mr-3 file:h-full file:cursor-pointer file:rounded-md file:bg-secondary file:px-3 file:text-foreground"
                  accept="video/mp4,video/quicktime,video/webm,video/x-matroska"
                  onChange={(e) => setForm((f) => ({ ...f, video: e.target.files?.[0] ?? null }))}
                />
                <p className="text-xs text-muted-foreground">MP4, MOV, WEBM o MKV. Máximo 500 MB.</p>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <Label htmlFor="content-premium">Contenido premium</Label>
                  <p className="text-xs text-muted-foreground">Solo visible para suscriptores</p>
                </div>
                <Switch
                  id="content-premium"
                  checked={form.premium}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, premium: v }))}
                />
              </div>
            </fieldset>

            {upload && form.video && (
              <UploadProgress
                fileName={form.video.name}
                loaded={upload.loaded}
                total={upload.total}
                processing={upload.processing}
                processingLabel="Procesando video…"
                // Ya enviado, el servidor podría guardarlo aunque se cancele.
                onCancel={upload.processing ? undefined : () => uploadController.current?.abort()}
              />
            )}

            <DialogFooter>
              <Button onClick={handleUpload} disabled={uploading} className="w-full gap-2">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {upload?.processing ? "Procesando..." : uploading ? "Subiendo..." : "Subir"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Dialog: reproducir video */}
        <Dialog open={!!playingItem} onOpenChange={(open) => !open && setPlayingItem(null)}>
          <DialogContent className={cn(DIALOG_CLASS, "sm:max-w-3xl")}>
            <DialogHeader className="pr-6 text-left">
              <DialogTitle className="leading-snug text-foreground [overflow-wrap:anywhere]">
                {playingItem?.title}
              </DialogTitle>
              <DialogDescription className="[overflow-wrap:anywhere]">
                {playingItem && (playingItem.description || CATEGORY_LABEL[playingItem.category])}
              </DialogDescription>
            </DialogHeader>
            {playingItem && !playingItem.video && (
              <p className="text-sm text-muted-foreground">Este video no está disponible.</p>
            )}
            {playingItem?.video && (
              <video
                src={playingItem.video}
                controls
                // Sin "Descargar" en los controles ni "Guardar video como…" en el clic derecho.
                controlsList="nodownload"
                onContextMenu={(e) => e.preventDefault()}
                onPlaying={(e) => handlePlaying(e.currentTarget, playingItem.id)}
                autoPlay
                playsInline
                className="max-h-[65dvh] w-full rounded-lg bg-black"
              />
            )}
          </DialogContent>
        </Dialog>

        <PremiumDialog
          open={plansOpen}
          onClose={() => setPlansOpen(false)}
          premium={premium}
          onRefresh={loadPremium}
          className={DIALOG_CLASS}
        >
          {selectedItem && (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-2.5">
              <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-md">
                <VideoThumbnail src={selectedItem.video} />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="line-clamp-2 text-sm font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
                  {selectedItem.title}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground">{CATEGORY_LABEL[selectedItem.category]}</span>
                  <PremiumBadge locked />
                </div>
              </div>
            </div>
          )}
        </PremiumDialog>

        {/* Confirmar eliminación */}
        <AlertDialog open={!!deletingItem} onOpenChange={(open) => !open && setDeletingItem(null)}>
          <AlertDialogContent className={cn(DIALOG_CLASS, "sm:max-w-md")}>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Eliminar este video?</AlertDialogTitle>
              <AlertDialogDescription className="[overflow-wrap:anywhere]">
                «{deletingItem?.title}» dejará de aparecer en la biblioteca. No podrás recuperarlo desde la app.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className={buttonVariants({ variant: "destructive" })}
                onClick={() => deletingItem && handleDelete(deletingItem.id)}
              >
                Eliminar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </DashboardLayout>
  );
}
