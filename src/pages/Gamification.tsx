import { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { isAxiosError } from "axios";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ListPagination } from "@/components/ListPagination";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Gamepad2, Dumbbell, Trash2, Plus, Clock, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { usePagination } from "@/hooks/use-pagination";
import { type BoardListItem, boardPath, listBoards, deleteBoard } from "./Games";

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

const formatShortDate = (iso: string) => {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("es-CO", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
};

const relativeFormatter = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
const formatRelative = (iso: string) => {
  const diffSec = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diffSec);
  if (abs < 60) return "hace un momento";
  if (abs < 3600) return relativeFormatter.format(Math.round(diffSec / 60), "minute");
  if (abs < 86400) return relativeFormatter.format(Math.round(diffSec / 3600), "hour");
  if (abs < 86400 * 7) return relativeFormatter.format(Math.round(diffSec / 86400), "day");
  return formatShortDate(iso);
};

/** Mini cancha SVG usada como miniatura cuando el tablero no tiene imagen. */
const MiniPitch = ({ training = false }: { training?: boolean }) => (
  <svg viewBox="0 0 56 56" className="h-full w-full" aria-hidden="true">
    <rect x="0" y="0" width="56" height="56" className="fill-primary/10" />
    <g fill="none" className="stroke-primary/50" strokeWidth="1.2">
      <rect x="6" y="4" width="44" height="48" rx="2" />
      <line x1="6" y1="28" x2="50" y2="28" />
      <circle cx="28" cy="28" r="6" />
      <rect x="18" y="4" width="20" height="8" />
      <rect x="18" y="44" width="20" height="8" />
    </g>
    {training ? (
      <g className="fill-primary">
        <path d="M17 20 l4 -6 l4 6 z" opacity="0.9" />
        <path d="M31 38 l4 -6 l4 6 z" opacity="0.9" />
        <circle cx="28" cy="28" r="1.8" />
      </g>
    ) : (
      <g className="fill-primary">
        <circle cx="20" cy="18" r="2.2" />
        <circle cx="36" cy="18" r="2.2" />
        <circle cx="28" cy="24" r="2.2" />
        <circle cx="20" cy="38" r="2.2" opacity="0.6" />
        <circle cx="36" cy="38" r="2.2" opacity="0.6" />
      </g>
    )}
  </svg>
);

const PAGE_SIZE = 12;

/**
 * "Juegos" (pizarra táctica) y "Entrenamiento" comparten el mismo modelo y
 * editor (GameSetup → GameEditor); lo único que los distingue es
 * `TacticBoard.board_type` ("game" | "training"), así que cada pestaña
 * aquí es el mismo historial filtrado por ese campo.
 */
const Gamification = () => {
  // La pestaña va en la URL, junto a la página, para volver a la misma desde el editor.
  const [searchParams, setSearchParams] = useSearchParams();
  const isTrainingMode = searchParams.get("tab") === "training";
  const mode = isTrainingMode ? "training" : "lineup";
  const navigate = useNavigate();
  const location = useLocation();

  const [boards, setBoards] = useState<BoardListItem[]>([]);
  const [boardsLoading, setBoardsLoading] = useState(true);
  const [boardsDenied, setBoardsDenied] = useState(false);
  const [brokenThumbnails, setBrokenThumbnails] = useState<Set<string>>(new Set());

  useEffect(() => {
    // Al cambiar de pestaña se descarta la respuesta de la anterior.
    let cancelled = false;
    setBoardsLoading(true);
    listBoards({ board_type: isTrainingMode ? "training" : "game" })
      .then((results) => {
        if (cancelled) return;
        setBoardsDenied(false);
        setBoards(results);
      })
      .catch((error) => {
        if (!cancelled && isAxiosError(error) && error.response?.status === 403) setBoardsDenied(true);
      })
      .finally(() => {
        if (!cancelled) setBoardsLoading(false);
      });
    return () => { cancelled = true; };
  }, [isTrainingMode]);

  const pagination = usePagination({
    total: boardsLoading ? undefined : boards.length,
    pageSize: PAGE_SIZE,
    param: "page",
  });

  const handleDeleteBoard = async (id: string) => {
    try {
      await deleteBoard(id);
      toast.success(isTrainingMode ? "Sesión eliminada" : "Juego eliminado");
      setBoards((prev) => prev.filter((b) => b.id !== id));
    } catch {
      toast.error(isTrainingMode ? "No se pudo eliminar la sesión" : "No se pudo eliminar el juego");
    }
  };

  const createPath = isTrainingMode ? "/gamification/entrenamiento/nuevo" : "/gamification/nuevo";
  const createLabel = isTrainingMode ? "Crear sesión" : "Crear";
  const deniedLabel = isTrainingMode ? "Entrenamiento" : "Juegos";
  const emptyTitle = isTrainingMode ? "Todavía no hay sesiones guardadas" : "Todavía no hay juegos guardados";
  const emptyHint = isTrainingMode
    ? "Crea una eligiendo categoría y grupo, y guárdala cuando quieras desde el editor."
    : "Crea el primero eligiendo una categoría y un grupo.";

  return (
    <DashboardLayout>
      <div className="p-4 lg:p-8 max-w-[1400px]">
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-4">
          <div className="flex items-center gap-2">
            <Gamepad2 className="w-6 h-6 text-primary" />
            <h1 className="text-2xl font-display font-bold text-foreground">Squad Builder</h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">Pizarra táctica y sesiones de entrenamiento</p>
        </motion.div>

        {/* Mode */}
        <Tabs value={mode} onValueChange={(v) => setSearchParams(v === "training" ? { tab: v } : {}, { replace: true })} className="mb-4">
          <TabsList>
            <TabsTrigger value="lineup">Juegos</TabsTrigger>
            <TabsTrigger value="training">Entrenamiento</TabsTrigger>
          </TabsList>
        </Tabs>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} key={mode}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <p className="text-sm text-muted-foreground">
              {boardsLoading
                ? "Cargando..."
                : isTrainingMode
                  ? `${boards.length} sesión(es) guardada(s)`
                  : `${boards.length} juego(s) guardado(s)`}
            </p>
            <Button size="sm" className="gap-2 ml-auto" onClick={() => navigate(createPath)}>
              <Plus className="w-4 h-4" /> {createLabel}
            </Button>
          </div>

          {boardsDenied ? (
            <div className="glass-card p-6 text-sm text-muted-foreground">
              Tu cuenta no tiene permiso para ver "{deniedLabel}". Pide al administrador del club que te asigne el rol de entrenador o administrador.
            </div>
          ) : boardsLoading ? (
            <div className="glass-card p-10 text-center text-sm text-muted-foreground">Cargando...</div>
          ) : boards.length === 0 ? (
            <div className="glass-card p-10 text-center">
              {isTrainingMode ? (
                <Dumbbell className="w-10 h-10 mx-auto text-muted-foreground/30 mb-3" />
              ) : (
                <Gamepad2 className="w-10 h-10 mx-auto text-muted-foreground/30 mb-3" />
              )}
              <p className="text-sm font-medium text-foreground">{emptyTitle}</p>
              <p className="text-xs text-muted-foreground mt-1 mb-4">{emptyHint}</p>
              <Button className="gap-2" onClick={() => navigate(createPath)}>
                <Plus className="w-4 h-4" /> {createLabel}
              </Button>
            </div>
          ) : (
            <>
            <div ref={pagination.listRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3 scroll-mt-20">
              {pagination.slice(boards).map((board, i) => {
                const hasThumb = !!board.thumbnail && !brokenThumbnails.has(board.id);
                const cardTitle = [
                  board.name,
                  board.training_session
                    ? `${board.training_session.title} · ${formatDateTime(board.training_session.scheduled_at)}`
                    : null,
                  `Creado: ${formatDateTime(board.created_at)}`,
                  `Modificado: ${formatDateTime(board.updated_at)}`,
                ].filter(Boolean).join("\n");
                return (
                  <motion.div
                    key={board.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.03 }}
                    className="glass-card group relative flex items-start gap-3 p-3 transition-colors hover:border-primary/40 focus-within:border-primary/40"
                  >
                    {/* Botón que cubre toda la tarjeta: abre el tablero */}
                    <button
                      type="button"
                      onClick={() => navigate(boardPath(board), { state: { backTo: location.pathname + location.search } })}
                      className="absolute inset-0 z-0 rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                      aria-label={`Abrir ${board.name}`}
                      title={cardTitle}
                    />

                    <div className="pointer-events-none relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg border border-primary/20 bg-primary/10">
                      {hasThumb ? (
                        <img
                          src={board.thumbnail as string}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          onError={() => setBrokenThumbnails((prev) => new Set(prev).add(board.id))}
                        />
                      ) : (
                        <MiniPitch training={isTrainingMode} />
                      )}
                    </div>

                    <div className="pointer-events-none relative min-w-0 flex-1 pr-7">
                      <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                        {board.name}
                      </p>
                      {(board.category || board.group) && (
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {board.category && (
                            <Badge variant="secondary" className="px-1.5 py-0 text-[10px] leading-4">{board.category.name}</Badge>
                          )}
                          {board.group && (
                            <Badge variant="secondary" className="px-1.5 py-0 text-[10px] leading-4">{board.group.name}</Badge>
                          )}
                        </div>
                      )}
                      {board.training_session && (
                        <p
                          className="mt-1.5 flex items-center gap-1 truncate text-[11px] text-muted-foreground"
                        >
                          <CalendarDays className="h-3 w-3 flex-shrink-0 text-primary/70" />
                          <span className="truncate">
                            {board.training_session.title} · {formatShortDate(board.training_session.scheduled_at)}
                          </span>
                        </p>
                      )}
                      <p
                        className="mt-1 flex items-center gap-1 truncate text-[10px] text-muted-foreground/80"
                      >
                        <Clock className="h-3 w-3 flex-shrink-0" />
                        <span className="truncate">
                          Editado {formatRelative(board.updated_at)} · Creado {formatShortDate(board.created_at)}
                        </span>
                      </p>
                    </div>

                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost" size="icon"
                          className="absolute right-1.5 top-1.5 z-10 h-7 w-7 text-muted-foreground/60 hover:bg-destructive/10 hover:text-destructive focus-visible:text-destructive"
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Eliminar ${board.name}`}
                          title="Eliminar"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>¿Eliminar "{board.name}"?</AlertDialogTitle>
                          <AlertDialogDescription>Esta acción no se puede deshacer.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDeleteBoard(board.id)}>Eliminar</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </motion.div>
                );
              })}
            </div>
            <ListPagination pagination={pagination} label={isTrainingMode ? "sesiones" : "juegos"} />
            </>
          )}
        </motion.div>
      </div>
    </DashboardLayout>
  );
};

export default Gamification;
