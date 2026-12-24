import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { isAxiosError } from "axios";
import { motion } from "framer-motion";
import { toast } from "sonner";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { DashboardLayout } from "@/components/DashboardLayout";
import { FieldDraggable } from "@/components/FieldDraggable";
import {
  ArrowLeft, Save, Download, Undo2, Redo2, Trash2, Eraser, Settings2, Plus, X, Pencil, RotateCcw, RotateCw,
} from "lucide-react";
import {
  BoardObject, OBJ_CATALOG, OBJ_GROUPS, ObjectPreview, specOf, type ObjKind,
} from "@/components/board/BoardObjects";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import api from "@/lib/api";
import { type BoardDetail, boardPath, createBoard, getBoard, updateBoard, uploadThumbnail } from "./Games";

// ---------------------------------------------------------------------------
// Tipos de la escena (guardada en `board.scene`, JSON libre en el backend)
// ---------------------------------------------------------------------------

// `rotation` y `label` son opcionales: los objetos guardados antes de que
// existieran se cargan igual (sin rotar, texto por defecto). El tamaño no se
// guarda: se deriva del tipo al dibujar (ver `components/board/BoardObjects`).
interface MarkerItem { id: string; type: "marker"; kind: ObjKind; x: number; y: number; rotation?: number; label?: string }
interface PlayerToken { id: string; type: "player"; team: "A" | "B"; number: string; name: string; playerId?: string; x: number; y: number }
type SceneItem = MarkerItem | PlayerToken;

// Trazo (recta/zigzag/curva) x sólida-punteada x terminación — todas las
// combinaciones del spec se arman con estos 3 ejes independientes.
type LineShape = "straight" | "zigzag" | "curve";
type LineEnd = "none" | "arrow" | "x" | "t";
interface LineStyle { shape: LineShape; dashed: boolean; end: LineEnd; color: string; thickness: number }
interface SceneLine extends LineStyle { id: string; x1: number; y1: number; x2: number; y2: number }

interface Scene { objects: SceneItem[]; lines: SceneLine[] }

interface PlayerSettings { size: number; showBall: boolean; showGridOnDrag: boolean; snapToGrid: boolean }

const DEFAULT_PLAYER_SETTINGS: PlayerSettings = { size: 40, showBall: true, showGridOnDrag: false, snapToGrid: false };
const DEFAULT_LINE_STYLE: LineStyle = { shape: "straight", dashed: false, end: "arrow", color: "#111827", thickness: 3 };

// Objetos grandes y planos (zonas, porterías, escalera) van por debajo de los
// pequeños para que un cono o un balón encima de ellos se pueda seleccionar.
const LOW_LAYER_KINDS = new Set<string>(["shape", "goal", "goal_full", "ladder", "ring"]);

const LINE_COLORS = [
  { value: "#111827", label: "Negro" },
  { value: "#ef4444", label: "Rojo" },
  { value: "#3b82f6", label: "Azul" },
  { value: "#eab308", label: "Amarillo" },
];
const LINE_THICKNESS = [2, 3, 4, 5];
const LINE_SHAPES: { value: LineShape; label: string }[] = [
  { value: "straight", label: "Recta" },
  { value: "zigzag", label: "Zigzag" },
  { value: "curve", label: "Curva" },
];
const LINE_ENDS: { value: LineEnd; label: string }[] = [
  { value: "none", label: "Ninguna" },
  { value: "arrow", label: "Flecha" },
  { value: "x", label: "X" },
  { value: "t", label: "T" },
];

const COURT_TYPES: { value: BoardDetail["court_type"]; label: string }[] = [
  { value: "full", label: "Cancha completa" },
  { value: "half", label: "Media cancha" },
  { value: "free", label: "Campo libre" },
];

const FIELD_COLORS: { value: BoardDetail["field_color"]; label: string }[] = [
  { value: "green", label: "Verde clásico" },
  { value: "dark", label: "Negro/fosforescente" },
  { value: "gray", label: "Gris" },
];

const FIELD_THEME: Record<BoardDetail["field_color"], { bg: string; line: string }> = {
  green: { bg: "linear-gradient(180deg, #2d8a2e, #25762a)", line: "rgba(255,255,255,0.8)" },
  dark: { bg: "linear-gradient(180deg, #0c0c0c, #050505)", line: "hsl(var(--primary))" },
  gray: { bg: "linear-gradient(180deg, #3a3d42, #2a2c30)", line: "rgba(255,255,255,0.85)" },
};

const snapVal = (v: number, snap: boolean) => (snap ? Math.round(v / 5) * 5 : v);
const markerId = (l: LineStyle) => `end-${l.end}-${l.color.replace("#", "")}`;

/** Construye el `d` del path (viewBox 0-100) según la forma de la línea. */
const buildLinePath = (l: { x1: number; y1: number; x2: number; y2: number; shape: LineShape }) => {
  const { x1, y1, x2, y2, shape } = l;
  if (shape === "straight") return `M ${x1} ${y1} L ${x2} ${y2}`;
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  if (shape === "curve") {
    const mx = (x1 + x2) / 2 + nx * len * 0.25;
    const my = (y1 + y2) / 2 + ny * len * 0.25;
    return `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`;
  }
  const segments = 6;
  const amp = Math.min(len * 0.1, 4);
  let d = `M ${x1} ${y1}`;
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const off = i === segments ? 0 : (i % 2 === 0 ? -amp : amp);
    d += ` L ${px + nx * off} ${py + ny * off}`;
  }
  return d;
};

// ---------------------------------------------------------------------------
// Marcado de la cancha: 3 tipos x 3 colores
// ---------------------------------------------------------------------------

// El área de penalti ocupa el 4%–20% del campo (top-[4%] + h-[16%] más
// abajo); el arco debe nacer exactamente en ese borde (20%), sin solaparse
// con el área ni separarse de ella.
const PENALTY_BOX_EDGE_PCT = 20;
// Ancho de cuerda y profundidad (sagita) del arco, en % del campo — mismo
// tamaño que el diseño original (w-[18%] h-[4%]), para no alterar las
// proporciones ya ajustadas visualmente.
const ARC_CHORD_PCT = 18;
const ARC_SAGITTA_PCT = 4;
// Radio real de un arco circular cuya cuerda y sagita son las anteriores
// (fórmula estándar cuerda/sagita: r = (cuerda²/4 + sagita²) / (2·sagita)).
// Sustituye la curva Bézier cuadrática previa, que no era un arco de
// circunferencia real y por eso se veía con una curvatura inconsistente.
const ARC_RADIUS_PCT = (ARC_CHORD_PCT ** 2 / 4 + ARC_SAGITTA_PCT ** 2) / (2 * ARC_SAGITTA_PCT);
// Arco cuya cuerda es el borde del área (y=0) y cuya sagita (y=ARC_SAGITTA_PCT)
// apunta hacia fuera del área, es decir, hacia el centro del campo.
// sweep-flag=0: con radio > sagita, es el que curva hacia "y" creciente
// (verificado render-to-pixel; con sweep-flag=1 la sagita cae en "y"
// negativo, fuera del viewBox, y el arco queda invisible).
const ARC_PATH_AWAY_FROM_GOAL = `M 0 0 A ${ARC_RADIUS_PCT} ${ARC_RADIUS_PCT} 0 0 0 ${ARC_CHORD_PCT} 0`;
// Mismo arco espejado verticalmente: la cuerda queda en y=ARC_SAGITTA_PCT
// (pegada al borde del área) y la sagita en y=0 (hacia fuera del área).
const ARC_PATH_TOWARD_GOAL = `M 0 ${ARC_SAGITTA_PCT} A ${ARC_RADIUS_PCT} ${ARC_RADIUS_PCT} 0 0 1 ${ARC_CHORD_PCT} ${ARC_SAGITTA_PCT}`;

const GoalBox = ({ side, line }: { side: "top" | "bottom"; line: string }) => {
  // Las clases de Tailwind deben aparecer completas y literales en el código
  // fuente: el compilador JIT las detecta vía análisis estático del texto del
  // archivo, no evaluando JS. `` `${s}-[4%]` `` nunca coincide con ninguna
  // clase real ("top-[4%]"/"bottom-[4%]" no existen como texto literal), así
  // que Tailwind no genera CSS para ella y el elemento queda sin `top`/`bottom`
  // (cae a su posición estática, la esquina superior del campo) — por eso la
  // portería y el área aparecían desplazadas/duplicadas en la esquina superior
  // tanto en cancha completa como en media cancha. La solución es mantener
  // ambas ramas como literales completos para que el JIT las detecte siempre.
  const isTop = side === "top";
  return (
    <>
      <div className={`absolute left-1/2 -translate-x-1/2 w-[52%] h-[16%] border-2 ${isTop ? "top-[4%] border-t-0" : "bottom-[4%] border-b-0"}`} style={{ borderColor: line }} />
      <div className={`absolute left-1/2 -translate-x-1/2 w-[28%] h-[8%] border-2 ${isTop ? "top-[4%] border-t-0" : "bottom-[4%] border-b-0"}`} style={{ borderColor: line }} />
      <div className={`absolute left-1/2 -translate-x-1/2 w-[14%] h-[2.5%] border-2 ${isTop ? "top-[1.5%] rounded-t-sm" : "bottom-[1.5%] rounded-b-sm"}`} style={{ borderColor: line, opacity: 0.6 }} />
      {/*
        El arco se posiciona con `style` (no con una clase de Tailwind
        interpolada) porque PENALTY_BOX_EDGE_PCT es un valor calculado, no un
        literal que el JIT pueda detectar — el mismo motivo por el que las
        clases de arriba deben escribirse completas. Se ancla exactamente en
        el borde del área (20%), así que el svg no se solapa con el área ni
        queda separado de ella.

        El contenedor del campo no tiene unidades cuadradas (su alto en % no
        equivale a su ancho en %, por el aspect-ratio del tablero), así que
        fijar ancho y alto como dos porcentajes independientes distorsionaría
        el arco (dejaría de ser un arco de circunferencia real). Por eso el
        alto se calcula con `aspect-[...]` a partir del ancho — la misma
        técnica que ya usan los círculos de esta cancha (`aspect-square`) —
        para que el viewBox coincida en píxeles reales con el tamaño
        renderizado y el arco no se deforme.
      */}
      <svg
        className="absolute left-1/2 -translate-x-1/2 w-[18%] aspect-[18/4]"
        style={{ [isTop ? "top" : "bottom"]: `${PENALTY_BOX_EDGE_PCT}%` }}
        viewBox={`0 0 ${ARC_CHORD_PCT} ${ARC_SAGITTA_PCT}`}
        fill="none"
      >
        <path
          d={isTop ? ARC_PATH_AWAY_FROM_GOAL : ARC_PATH_TOWARD_GOAL}
          stroke={line}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          fill="none"
          opacity={0.8}
        />
      </svg>
      <div className={`absolute left-1/2 w-1 h-1 -translate-x-1/2 rounded-full ${isTop ? "top-[15%]" : "bottom-[15%]"}`} style={{ background: line }} />
    </>
  );
};

const FieldMarkings = ({ courtType, mirrored, line }: { courtType: BoardDetail["court_type"]; mirrored: boolean; line: string }) => {
  if (courtType === "free") {
    return <div className="absolute inset-[4%] border-2 border-dashed rounded-sm" style={{ borderColor: line }} />;
  }
  const goalSide: "top" | "bottom" = mirrored ? "top" : "bottom";
  return (
    <>
      <div className="absolute inset-[4%] border-2 rounded-sm" style={{ borderColor: line }} />
      {courtType === "full" && (
        <>
          <div className="absolute left-[4%] right-[4%] top-1/2 h-0.5" style={{ background: line }} />
          <div className="absolute left-1/2 top-1/2 w-[22%] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border-2" style={{ borderColor: line }} />
          <div className="absolute left-1/2 top-1/2 w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: line }} />
          <GoalBox side="top" line={line} />
          <GoalBox side="bottom" line={line} />
        </>
      )}
      {courtType === "half" && (
        <>
          <div className="absolute left-[4%] right-[4%] h-0.5" style={{ background: line, [goalSide === "bottom" ? "top" : "bottom"]: "4%" }} />
          {/*
            Semicírculo central: se dibuja el círculo completo centrado
            exactamente sobre la línea de medio campo (igual que en cancha
            completa) y se recorta con `clip-path` a la mitad que mira hacia
            la portería visible. El recorte es geométrico, sobre las
            coordenadas locales del propio círculo (0–50% / 50–100%), así que
            su borde recto siempre coincide con la línea de medio campo sin
            depender de que algún contenedor ancestro recorte el desbordamiento.
          */}
          <div
            className="absolute left-1/2 w-[36%] aspect-square -translate-x-1/2 rounded-full border-2"
            style={{
              borderColor: line,
              [goalSide === "bottom" ? "top" : "bottom"]: "4%",
              transform: `translate(-50%, ${goalSide === "bottom" ? "-50%" : "50%"})`,
              clipPath: goalSide === "bottom" ? "inset(50% 0 0 0)" : "inset(0 0 50% 0)",
            }}
          />
          <GoalBox side={goalSide} line={line} />
        </>
      )}
    </>
  );
};

/** Editor de estilo de línea, compartido entre "línea seleccionada" y "próxima línea a dibujar". */
const LineStyleEditor = ({ value, onChange }: { value: LineStyle; onChange: (patch: Partial<LineStyle>) => void }) => (
  <div className="space-y-2.5">
    <div className="flex gap-1.5">
      {LINE_COLORS.map((c) => (
        <button key={c.value} onClick={() => onChange({ color: c.value })}
          className={`w-7 h-7 rounded-full border-2 ${value.color === c.value ? "border-white" : "border-transparent"}`}
          style={{ background: c.value }} title={c.label} />
      ))}
    </div>
    <div className="flex gap-1.5">
      {LINE_THICKNESS.map((t) => (
        <button key={t} onClick={() => onChange({ thickness: t })}
          className={`flex-1 h-8 rounded-lg glass-card flex items-center justify-center ${value.thickness === t ? "ring-1 ring-primary" : ""}`}>
          <div style={{ width: 16, height: t, background: "currentColor", borderRadius: 2 }} />
        </button>
      ))}
    </div>
    <div className="grid grid-cols-3 gap-1.5">
      {LINE_SHAPES.map((s) => (
        <Button key={s.value} size="sm" variant={value.shape === s.value ? "default" : "outline"} onClick={() => onChange({ shape: s.value })}>{s.label}</Button>
      ))}
    </div>
    <div className="flex gap-1.5">
      <Button size="sm" variant={!value.dashed ? "default" : "outline"} className="flex-1" onClick={() => onChange({ dashed: false })}>Sólida</Button>
      <Button size="sm" variant={value.dashed ? "default" : "outline"} className="flex-1" onClick={() => onChange({ dashed: true })}>Punteada</Button>
    </div>
    <div className="grid grid-cols-4 gap-1.5">
      {LINE_ENDS.map((e) => (
        <Button key={e.value} size="sm" variant={value.end === e.value ? "default" : "outline"} onClick={() => onChange({ end: e.value })}>{e.label}</Button>
      ))}
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

// Estado que trae `GameSetup.tsx` al navegar aquí desde
// `/gamification/entrenamiento/nuevo` (sin `:id`, sin `TacticBoard` en el backend).
interface TrainingSetupState {
  name: string;
  trainingSessionId: string;
  sessionTitle: string;
  sessionScheduledAt: string;
  category: { id: string; name: string } | null;
  group: { id: string; name: string } | null;
}

const GameEditor = () => {
  // `id` es el segmento de la ruta: el slug del juego o un UUID de un enlace
  // antiguo (el backend acepta ambos). Las llamadas posteriores usan el UUID
  // real (`board.id`), y la URL se reemplaza por el slug al cargar.
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const fieldRef = useRef<HTMLDivElement>(null);
  // Segmento de URL al que ya se navegó con el juego cargado (canonicalización
  // a slug): evita volver a pedir el mismo juego al cambiar la URL.
  const canonicalizedSlug = useRef<string | null>(null);

  // Sin `:id` en la ruta = sesión de entrenamiento: arranca solo en memoria,
  // sin `TacticBoard` real, hasta que se presiona "Guardar" (ver handleSave).
  const isTraining = !id;

  const [board, setBoard] = useState<BoardDetail | null>(null);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [courtType, setCourtType] = useState<BoardDetail["court_type"]>("full");
  const [fieldColor, setFieldColor] = useState<BoardDetail["field_color"]>("green");
  const [mirrored, setMirrored] = useState(false);
  const [playerSettings, setPlayerSettings] = useState<PlayerSettings>(DEFAULT_PLAYER_SETTINGS);

  const [scene, setScene] = useState<Scene>({ objects: [], lines: [] });
  const [past, setPast] = useState<Scene[]>([]);
  const [future, setFuture] = useState<Scene[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [drawingLine, setDrawingLine] = useState(false);
  const [nextLineStyle, setNextLineStyle] = useState<LineStyle>(DEFAULT_LINE_STYLE);
  const [lineDraft, setLineDraft] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const [roster, setRoster] = useState<{ id: string; name: string; position: string }[]>([]);
  const [trainingSessionId, setTrainingSessionId] = useState<string | null>(null);

  const [fieldWidth, setFieldWidth] = useState(0);
  const hasBoard = board !== null;

  useEffect(() => {
    if (!id) return;
    if (canonicalizedSlug.current === id) {
      canonicalizedSlug.current = null;
      return;
    }
    setLoading(true);
    getBoard(id)
      .then((data) => {
        if (data.slug && data.slug !== id) {
          canonicalizedSlug.current = data.slug;
          navigate(boardPath(data), { replace: true, state: location.state });
        }
        setBoard(data);
        setName(data.name);
        setCourtType(data.court_type || "full");
        setFieldColor(data.field_color || "green");
        setMirrored(!!data.mirrored);
        setPlayerSettings({ ...DEFAULT_PLAYER_SETTINGS, ...(data.player_settings as Partial<PlayerSettings>) });
        const loadedScene = data.scene as Partial<Scene>;
        setScene({ objects: loadedScene?.objects ?? [], lines: loadedScene?.lines ?? [] });
      })
      .catch((error) => {
        if (isAxiosError(error) && (error.response?.status === 404 || error.response?.status === 403)) setNotFound(true);
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Ancho real del campo en px: los objetos se dibujan en proporción a él
  // (un balón es más chico que un arco en cualquier pantalla).
  useEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    setFieldWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => setFieldWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, hasBoard]);

  useEffect(() => {
    if (!isTraining) return;
    const state = (location.state as TrainingSetupState | null) ?? null;
    const now = new Date().toISOString();
    setBoard({
      id: "training",
      slug: "",
      name: state?.name || "Sesión de entrenamiento",
      board_type: "training",
      category: state?.category ?? null,
      group: state?.group ?? null,
      training_session: state?.trainingSessionId
        ? { id: state.trainingSessionId, title: state.sessionTitle || "", event_type: "training", scheduled_at: state.sessionScheduledAt || now }
        : null,
      thumbnail: null,
      created_by_name: "",
      created_at: now,
      updated_at: now,
      court_type: "full",
      field_color: "green",
      mirrored: false,
      player_settings: {},
      scene: { objects: [], lines: [] },
    });
    setTrainingSessionId(state?.trainingSessionId ?? null);
    setName(state?.name || "Sesión de entrenamiento");
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTraining]);

  useEffect(() => {
    if (!board) return;
    const params: Record<string, string | number> = { status: "confirmed", page_size: 100 };
    if (board.group) params.group = board.group.id;
    else if (board.category) params.category = board.category.name;
    else return;
    api
      .get<{ results: { id: string; full_name: string; position: string }[] }>("/players/", { params })
      .then(({ data }) => setRoster(data.results.map((p) => ({ id: p.id, name: p.full_name, position: p.position }))))
      .catch(() => setRoster([]));
  }, [board]);

  const theme = FIELD_THEME[fieldColor];

  const pushHistory = useCallback(() => {
    setPast((p) => [...p, scene].slice(-50));
    setFuture([]);
  }, [scene]);

  const undo = () => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [scene, ...f]);
    setScene(prev);
    setSelectedId(null);
  };
  const redo = () => {
    if (!future.length) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, scene]);
    setScene(next);
    setSelectedId(null);
  };

  const addMarker = (kind: ObjKind) => {
    pushHistory();
    // Cada objeto nuevo cae un poco desplazado del anterior para no apilarse.
    const offset = (scene.objects.filter((o) => o.type === "marker").length % 6) * 3 - 7.5;
    const item: MarkerItem = { id: `m-${Date.now()}-${Math.random()}`, type: "marker", kind, x: 50 + offset, y: 50 + offset };
    setScene((s) => ({ ...s, objects: [...s.objects, item] }));
    setSelectedId(item.id);
  };

  const addPlayerFromRoster = (player: { id: string; name: string }) => {
    pushHistory();
    const item: PlayerToken = {
      id: `p-${Date.now()}-${Math.random()}`, type: "player", team: "A",
      number: String(scene.objects.filter((o) => o.type === "player").length + 1),
      name: player.name, playerId: player.id, x: 50, y: 50,
    };
    setScene((s) => ({ ...s, objects: [...s.objects, item] }));
  };

  const moveItem = (itemId: string, pos: { x: number; y: number }) => {
    pushHistory();
    const snap = playerSettings.snapToGrid;
    setScene((s) => ({
      ...s,
      objects: s.objects.map((o) => (o.id === itemId ? { ...o, x: snapVal(pos.x, snap), y: snapVal(pos.y, snap) } : o)),
    }));
  };

  const updateMarker = (itemId: string, patch: Partial<MarkerItem>, withHistory = true) => {
    if (withHistory) pushHistory();
    setScene((s) => ({ ...s, objects: s.objects.map((o) => (o.id === itemId && o.type === "marker" ? { ...o, ...patch } : o)) }));
  };

  const updatePlayerToken = (itemId: string, patch: Partial<PlayerToken>) => {
    setScene((s) => ({ ...s, objects: s.objects.map((o) => (o.id === itemId && o.type === "player" ? { ...o, ...patch } : o)) }));
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    pushHistory();
    setScene((s) => ({ objects: s.objects.filter((o) => o.id !== selectedId), lines: s.lines.filter((l) => l.id !== selectedId) }));
    setSelectedId(null);
  };

  const clearAll = () => {
    pushHistory();
    setScene({ objects: [], lines: [] });
    setSelectedId(null);
  };

  // -------------------------------------------------------------------------
  // Dibujo de líneas: arrastrar con el dedo o el mouse (Pointer Events cubre
  // ambos con la misma lógica) — press, move, release, no clic-a-clic.
  // -------------------------------------------------------------------------

  const pointFromEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = fieldRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: snapVal(((e.clientX - rect.left) / rect.width) * 100, playerSettings.snapToGrid),
      y: snapVal(((e.clientY - rect.top) / rect.height) * 100, playerSettings.snapToGrid),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingLine) { setSelectedId(null); return; }
    const pt = pointFromEvent(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setLineDraft({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  };

  // Sin esto cada trazo también selecciona texto de la página, y el siguiente que
  // empieza sobre esa selección lo toma el navegador como arrastre nativo: cursor
  // de prohibido y `pointercancel`, o sea, el lápiz deja de dibujar.
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (drawingLine) e.preventDefault();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingLine || !lineDraft) return;
    const pt = pointFromEvent(e);
    if (!pt) return;
    setLineDraft((d) => (d ? { ...d, x2: pt.x, y2: pt.y } : d));
  };

  const handlePointerUp = () => {
    if (!drawingLine || !lineDraft) return;
    const dist = Math.hypot(lineDraft.x2 - lineDraft.x1, lineDraft.y2 - lineDraft.y1);
    if (dist > 1.5) {
      pushHistory();
      const line: SceneLine = { id: `l-${Date.now()}-${Math.random()}`, ...lineDraft, ...nextLineStyle };
      setScene((s) => ({ ...s, lines: [...s.lines, line] }));
    }
    setLineDraft(null);
  };

  const moveLineEndpoint = (lineId: string, end: "1" | "2", pos: { x: number; y: number }) => {
    pushHistory();
    setScene((s) => ({ ...s, lines: s.lines.map((l) => (l.id === lineId ? { ...l, [`x${end}`]: pos.x, [`y${end}`]: pos.y } : l)) }));
  };

  const updateSelectedLine = (patch: Partial<LineStyle>) => {
    if (!selectedId) return;
    setScene((s) => ({ ...s, lines: s.lines.map((l) => (l.id === selectedId ? { ...l, ...patch } : l)) }));
  };

  const selectedLine = scene.lines.find((l) => l.id === selectedId) ?? null;
  const selectedPlayerToken = scene.objects.find((o) => o.id === selectedId && o.type === "player") as PlayerToken | undefined;
  const selectedMarker = scene.objects.find((o) => o.id === selectedId && o.type === "marker") as MarkerItem | undefined;
  const selectedMarkerSpec = selectedMarker ? specOf(selectedMarker.kind) : undefined;

  const allMarkers = useCallback(() => {
    const ends = new Set<LineEnd>(scene.lines.map((l) => l.end).filter((e) => e !== "none"));
    ends.add(nextLineStyle.end);
    const colors = new Set(scene.lines.map((l) => l.color));
    colors.add(nextLineStyle.color);
    return { ends, colors };
  }, [scene.lines, nextLineStyle]);

  const captureThumbnail = async (): Promise<Blob | null> => {
    if (!fieldRef.current) return null;
    const canvas = await html2canvas(fieldRef.current, { backgroundColor: null, scale: 1.5 });
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png", 0.85));
  };

  const handleSave = async () => {
    // Sesión de entrenamiento sin guardar todavía: primer "Guardar" la
    // convierte en un `TacticBoard` real (igual que crear un juego), y de
    // ahí en adelante se edita como cualquier juego guardado.
    if (isTraining) {
      if (!trainingSessionId) {
        toast.error("No se puede guardar: vuelve a crear la sesión eligiendo el entrenamiento del calendario");
        return;
      }
      setSaving(true);
      try {
        const created = await createBoard({
          name: name.trim() || board?.name || "Sesión de entrenamiento",
          training_session_id: trainingSessionId,
        });
        await updateBoard(created.id, {
          court_type: courtType,
          field_color: fieldColor,
          mirrored,
          player_settings: playerSettings as unknown as Record<string, unknown>,
          scene,
        });
        const blob = await captureThumbnail();
        if (blob) await uploadThumbnail(created.id, blob);
        toast.success("Sesión guardada");
        navigate(boardPath(created), { replace: true });
      } catch (error) {
        const detail = isAxiosError(error)
          ? (error.response?.data as { error?: { message?: string } } | undefined)?.error?.message
          : null;
        toast.error(detail || "No se pudo guardar la sesión");
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!board) return;
    setSaving(true);
    try {
      const updated = await updateBoard(board.id, {
        name: name.trim() || board?.name,
        court_type: courtType,
        field_color: fieldColor,
        mirrored,
        player_settings: playerSettings as unknown as Record<string, unknown>,
        scene,
      });
      setBoard(updated);
      // Renombrar regenera el slug: la URL sigue al nombre sin recargar.
      if (updated.slug && updated.slug !== id) {
        canonicalizedSlug.current = updated.slug;
        navigate(boardPath(updated), { replace: true, state: location.state });
      }
      const blob = await captureThumbnail();
      if (blob) await uploadThumbnail(updated.id, blob);
      toast.success("Juego guardado");
    } catch {
      toast.error("No se pudo guardar el juego");
    } finally {
      setSaving(false);
    }
  };

  const exportPDF = async () => {
    if (!fieldRef.current || !board) return;
    setExporting(true);
    try {
      const canvas = await html2canvas(fieldRef.current, { backgroundColor: "#111", scale: 2 });
      const img = canvas.toDataURL("image/png");
      const landscape = courtType === "half";
      const pdf = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "mm", format: "a4" });
      pdf.setFontSize(16);
      pdf.text(name || board.name, 15, 18);
      pdf.setFontSize(10);
      const meta = [board.category?.name, board.group?.name, new Date().toLocaleDateString("es-CO")].filter(Boolean).join(" · ");
      pdf.text(meta, 15, 25);
      const pageW = landscape ? 297 : 210;
      const pageH = landscape ? 210 : 297;
      const maxW = pageW - 30;
      const maxH = pageH - 45;
      const ratio = canvas.width / canvas.height;
      let w = maxW;
      let h = w / ratio;
      if (h > maxH) { h = maxH; w = h * ratio; }
      pdf.addImage(img, "PNG", 15 + (maxW - w) / 2, 32, w, h);
      pdf.save(`${(name || board.name).replace(/\s+/g, "-").toLowerCase()}.pdf`);
      toast.success("PDF descargado");
    } catch {
      toast.error("No se pudo generar el PDF");
    } finally {
      setExporting(false);
    }
  };

  if (notFound) {
    return (
      <DashboardLayout>
        <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px]">
          <Card className="p-6 text-sm text-muted-foreground">No se encontró este juego o no tienes permiso para verlo.</Card>
        </div>
      </DashboardLayout>
    );
  }

  if (loading || !board) {
    return (
      <DashboardLayout>
        <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px]">
          <Card className="p-6 text-sm text-muted-foreground">
            {isTraining ? "Cargando sesión..." : "Cargando juego..."}
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  // Para el link "Volver": una sesión sin guardar (`isTraining`) o un juego
  // ya guardado con `board_type: "training"` (reabierto desde el historial)
  // vuelven a la pestaña Entrenamiento, no a Juegos.
  const isTrainingView = isTraining || board.board_type === "training";

  const { ends: markerEnds, colors: markerColors } = allMarkers();

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px]">
        <motion.button
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          onClick={() => navigate(location.state?.backTo ?? (isTrainingView ? "/gamification?tab=training" : "/gamification"))}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> {isTrainingView ? "Volver a Entrenamiento" : "Volver a Juegos"}
        </motion.button>

        {/* Header */}
        <div className="glass-card p-3 sm:p-4 mb-3 sm:mb-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} className="max-w-xs" />
          <div className="flex items-center gap-1.5 flex-wrap">
            {board.category && <Badge variant="secondary">{board.category.name}</Badge>}
            {board.group && <Badge variant="secondary">{board.group.name}</Badge>}
            {board.training_session && (
              <Badge variant="outline">
                {new Date(board.training_session.scheduled_at).toLocaleString("es-CO", {
                  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
                })}
              </Badge>
            )}
            {isTraining && <Badge variant="outline">Sin guardar</Badge>}
          </div>
          <div className="flex items-center gap-2 sm:ml-auto">
            <Button variant="outline" size="icon" onClick={() => setSettingsOpen(true)} title="Ajustes">
              <Settings2 className="w-4 h-4" />
            </Button>
            <Button variant="outline" className="gap-2" onClick={exportPDF} disabled={exporting}>
              <Download className="w-4 h-4" /> {exporting ? "Generando..." : "PDF"}
            </Button>
            <Button className="gap-2" onClick={handleSave} disabled={saving}>
              <Save className="w-4 h-4" /> {saving ? "Guardando..." : "Guardar"}
            </Button>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-3 sm:mb-4">
          <Button variant="outline" size="icon" onClick={undo} disabled={!past.length} title="Deshacer"><Undo2 className="w-4 h-4" /></Button>
          <Button variant="outline" size="icon" onClick={redo} disabled={!future.length} title="Rehacer"><Redo2 className="w-4 h-4" /></Button>
          <Button variant="outline" size="icon" onClick={deleteSelected} disabled={!selectedId} title="Borrar seleccionado">
            <Trash2 className="w-4 h-4" />
          </Button>
          <Button variant="outline" className="gap-1.5 sm:gap-2" onClick={clearAll} title="Limpiar todo">
            <Eraser className="w-4 h-4" /> <span className="hidden sm:inline">Limpiar todo</span><span className="sm:hidden">Limpiar</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 lg:grid-rows-[auto_1fr] gap-3 sm:gap-4 lg:gap-x-6">
          {/* Lápiz: arriba del panel derecho en escritorio; en pantallas chicas, donde
              ese panel cae debajo de la cancha, queda justo encima de ella. */}
          <Button
            variant={drawingLine ? "default" : "outline"}
            className="w-full h-auto min-h-10 whitespace-normal gap-1.5 sm:gap-2 lg:col-start-3 lg:row-start-1"
            onClick={() => { setDrawingLine((v) => !v); setLineDraft(null); setSelectedId(null); }}
          >
            <Pencil className="w-4 h-4" />
            {drawingLine ? (
              <>
                <span className="sm:hidden">Dibujando…</span>
                <span className="hidden sm:inline">Dibujando… (clic en el lápiz para terminar)</span>
              </>
            ) : "Línea"}
          </Button>

          {/* Field */}
          <div className="lg:col-span-2 lg:col-start-1 lg:row-span-2 lg:row-start-1 rounded-2xl overflow-hidden relative" style={{ background: "#1a1a1a" }}>
            <div className="relative w-full" style={{ paddingBottom: "140%" }}>
              <div
                ref={fieldRef}
                data-testid="game-field"
                onMouseDown={handleMouseDown}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="absolute inset-4 rounded-xl overflow-hidden"
                style={{ background: theme.bg, cursor: drawingLine ? "crosshair" : "default", touchAction: drawingLine ? "none" : "auto" }}
              >
                <FieldMarkings courtType={courtType} mirrored={mirrored} line={theme.line} />

                {playerSettings.showGridOnDrag && (
                  <svg className="absolute inset-0 w-full h-full pointer-events-none" opacity={0.15}>
                    {[...Array(19)].map((_, i) => (
                      <line key={`v${i}`} x1={`${(i + 1) * 5}%`} y1="0" x2={`${(i + 1) * 5}%`} y2="100%" stroke={theme.line} strokeWidth={1} />
                    ))}
                    {[...Array(19)].map((_, i) => (
                      <line key={`h${i}`} x1="0" y1={`${(i + 1) * 5}%`} x2="100%" y2={`${(i + 1) * 5}%`} stroke={theme.line} strokeWidth={1} />
                    ))}
                  </svg>
                )}

                {/* Líneas */}
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full" style={{ pointerEvents: drawingLine ? "none" : "auto" }}>
                  <defs>
                    {[...markerColors].flatMap((color) =>
                      [...markerEnds].map((end) => {
                        if (end === "none") return null;
                        const id = markerId({ ...DEFAULT_LINE_STYLE, end, color });
                        if (end === "arrow") return (
                          <marker key={id} id={id} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                            <path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
                          </marker>
                        );
                        if (end === "x") return (
                          <marker key={id} id={id} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto">
                            <path d="M 1 1 L 9 9 M 9 1 L 1 9" stroke={color} strokeWidth="1.6" />
                          </marker>
                        );
                        return (
                          <marker key={id} id={id} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto">
                            <path d="M 5 0 L 5 10" stroke={color} strokeWidth="1.8" />
                          </marker>
                        );
                      })
                    )}
                  </defs>
                  {scene.lines.map((l) => (
                    <path
                      key={l.id}
                      d={buildLinePath(l)}
                      stroke={l.color}
                      strokeWidth={l.thickness}
                      strokeDasharray={l.dashed ? "3 2.5" : undefined}
                      markerEnd={l.end !== "none" ? `url(#${markerId(l)})` : undefined}
                      fill="none"
                      vectorEffect="non-scaling-stroke"
                      style={{ cursor: "pointer" }}
                      onClick={(e) => { e.stopPropagation(); setSelectedId(l.id); }}
                      opacity={selectedId === l.id ? 1 : 0.9}
                    />
                  ))}
                  {lineDraft && (
                    <path d={buildLinePath({ ...lineDraft, shape: nextLineStyle.shape })} stroke={nextLineStyle.color} strokeWidth={nextLineStyle.thickness}
                      strokeDasharray={nextLineStyle.dashed ? "3 2.5" : undefined} fill="none" vectorEffect="non-scaling-stroke" opacity={0.7} />
                  )}
                </svg>

                {selectedLine && (
                  <>
                    <FieldDraggable fieldRef={fieldRef} x={selectedLine.x1} y={selectedLine.y1} onMove={(p) => moveLineEndpoint(selectedLine.id, "1", p)} className="absolute z-30 cursor-grab">
                      <div className="w-3 h-3 rounded-full bg-white border-2" style={{ borderColor: selectedLine.color }} />
                    </FieldDraggable>
                    <FieldDraggable fieldRef={fieldRef} x={selectedLine.x2} y={selectedLine.y2} onMove={(p) => moveLineEndpoint(selectedLine.id, "2", p)} className="absolute z-30 cursor-grab">
                      <div className="w-3 h-3 rounded-full bg-white border-2" style={{ borderColor: selectedLine.color }} />
                    </FieldDraggable>
                  </>
                )}

                {/* Objetos y jugadores — se desactiva su drag mientras se dibuja una línea */}
                <div className="contents" style={{ pointerEvents: drawingLine ? "none" : undefined }}>
                  {scene.objects.map((o) => (
                    <FieldDraggable
                      key={o.id}
                      fieldRef={fieldRef}
                      x={o.x}
                      y={o.y}
                      onMove={(pos) => moveItem(o.id, pos)}
                      onClick={() => setSelectedId(o.id)}
                      className={`absolute cursor-grab active:cursor-grabbing select-none ${selectedId === o.id ? "z-20" : o.type === "marker" && LOW_LAYER_KINDS.has(o.kind) ? "z-[5]" : "z-10"}`}
                    >
                      {o.type === "marker" ? (
                        <BoardObject
                          kind={o.kind}
                          label={o.label}
                          rotation={o.rotation}
                          selected={selectedId === o.id}
                          fieldWidth={fieldWidth}
                          playerSize={playerSettings.size}
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-0.5">
                          <div
                            className={`rounded-full flex items-center justify-center font-bold text-white shadow-lg border-[3px] ${selectedId === o.id ? "ring-2 ring-white" : ""}`}
                            style={{
                              width: playerSettings.size, height: playerSettings.size, fontSize: playerSettings.size * 0.35,
                              background: o.team === "A" ? "#3b82f6" : "#ef4444",
                              borderColor: o.team === "A" ? "#60a5fa" : "#f87171",
                            }}
                          >
                            {o.number}
                          </div>
                          <span className="text-[10px] font-semibold text-white drop-shadow-md leading-tight">{o.name}</span>
                        </div>
                      )}
                    </FieldDraggable>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right panel */}
          <div className="lg:col-start-3 lg:row-start-2 space-y-2 sm:space-y-3 lg:space-y-4">
            {(selectedLine || drawingLine) && (
              <div className="glass-card-elevated p-2.5 sm:p-4 space-y-2 sm:space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    {selectedLine ? "Línea seleccionada" : "Próxima línea"}
                  </p>
                  {selectedLine && <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSelectedId(null)}><X className="w-3.5 h-3.5" /></Button>}
                </div>
                <LineStyleEditor value={selectedLine ?? nextLineStyle} onChange={selectedLine ? updateSelectedLine : (p) => setNextLineStyle((s) => ({ ...s, ...p }))} />
              </div>
            )}

            {selectedMarker && (
              <div className="glass-card-elevated p-2.5 sm:p-4 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-lg bg-emerald-900/40 border border-border flex items-center justify-center p-1.5 flex-shrink-0">
                    <ObjectPreview kind={selectedMarker.kind} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground truncate">{selectedMarkerSpec?.label ?? "Objeto"}</p>
                    {selectedMarkerSpec?.hint && <p className="text-[10px] text-muted-foreground">{selectedMarkerSpec.hint}</p>}
                  </div>
                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSelectedId(null)}><X className="w-3.5 h-3.5" /></Button>
                </div>
                {selectedMarker.kind === "text" && (
                  <Input
                    value={selectedMarker.label ?? ""}
                    onChange={(e) => updateMarker(selectedMarker.id, { label: e.target.value.slice(0, 60) }, false)}
                    placeholder="Escribe la nota…"
                    autoFocus
                  />
                )}
                <div className="flex items-center gap-1.5">
                  {selectedMarkerSpec?.rotatable && (
                    <>
                      <Button size="sm" variant="outline" className="gap-1.5 flex-1" title="Girar a la izquierda"
                        onClick={() => updateMarker(selectedMarker.id, { rotation: ((selectedMarker.rotation ?? 0) - 45 + 360) % 360 })}>
                        <RotateCcw className="w-3.5 h-3.5" /> 45°
                      </Button>
                      <Button size="sm" variant="outline" className="gap-1.5 flex-1" title="Girar a la derecha"
                        onClick={() => updateMarker(selectedMarker.id, { rotation: ((selectedMarker.rotation ?? 0) + 45) % 360 })}>
                        <RotateCw className="w-3.5 h-3.5" /> 45°
                      </Button>
                    </>
                  )}
                  <Button size="sm" variant="outline" className="gap-1.5 text-destructive hover:text-destructive" onClick={deleteSelected} title="Quitar del campo">
                    <Trash2 className="w-3.5 h-3.5" /> Quitar
                  </Button>
                </div>
              </div>
            )}

            {selectedPlayerToken && (
              <div className="glass-card-elevated p-2.5 sm:p-4 space-y-2 sm:space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">{selectedPlayerToken.name}</p>
                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSelectedId(null)}><X className="w-3.5 h-3.5" /></Button>
                </div>
                <div className="flex gap-1.5 sm:gap-2">
                  <Input value={selectedPlayerToken.number} onChange={(e) => updatePlayerToken(selectedPlayerToken.id, { number: e.target.value.slice(0, 2) })} className="w-14" placeholder="#" />
                  <Button size="sm" variant={selectedPlayerToken.team === "A" ? "default" : "outline"} className="flex-1 px-1" onClick={() => updatePlayerToken(selectedPlayerToken.id, { team: "A" })}>
                    <span className="sm:hidden">A</span><span className="hidden sm:inline">Equipo A</span>
                  </Button>
                  <Button size="sm" variant={selectedPlayerToken.team === "B" ? "default" : "outline"} className="flex-1 px-1" onClick={() => updatePlayerToken(selectedPlayerToken.id, { team: "B" })}>
                    <span className="sm:hidden">B</span><span className="hidden sm:inline">Equipo B</span>
                  </Button>
                </div>
              </div>
            )}

            <Tabs defaultValue="jugadores">
              <TabsList className="w-full">
                <TabsTrigger value="jugadores" className="flex-1">Jugadores</TabsTrigger>
                <TabsTrigger value="objetos" className="flex-1">Objetos</TabsTrigger>
              </TabsList>
              <TabsContent value="jugadores">
                <div className="glass-card divide-y divide-border max-h-[45vh] sm:max-h-[420px] overflow-y-auto">
                  {roster.length === 0 ? (
                    <p className="p-3 text-xs text-muted-foreground">No hay jugadores confirmados en este grupo.</p>
                  ) : (
                    roster.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-sm">
                        <p className="min-w-0 truncate">
                          <span className="font-medium text-foreground">{p.name}</span>{" "}
                          <span className="text-[10px] text-muted-foreground">{p.position}</span>
                        </p>
                        <Button size="icon" variant="outline" className="h-6 w-6 flex-shrink-0" aria-label={`Agregar ${p.name}`} onClick={() => addPlayerFromRoster(p)}>
                          <Plus className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </TabsContent>
              <TabsContent value="objetos">
                <div className="glass-card p-2.5 sm:p-3 space-y-3 max-h-[52vh] lg:max-h-[560px] overflow-y-auto">
                  <p className="text-[11px] text-muted-foreground">
                    Toca un objeto para agregarlo al campo. Cada uno aparece a su escala: un balón es más pequeño que un arco.
                  </p>
                  {OBJ_GROUPS.map((group) => (
                    <div key={group.id}>
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">{group.label}</p>
                      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-3 gap-1.5">
                        {OBJ_CATALOG.filter((o) => o.group === group.id).map((o) => (
                          <button
                            key={o.kind}
                            type="button"
                            onClick={() => addMarker(o.kind)}
                            title={`Agregar ${o.label.toLowerCase()}`}
                            className="group/obj flex flex-col items-center gap-1 rounded-xl border border-border bg-muted/20 p-1.5 pb-2 text-center transition-all hover:border-primary/60 hover:bg-primary/5 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <span
                              className="w-full h-12 rounded-lg flex items-center justify-center p-2 transition-transform group-hover/obj:scale-110"
                              style={{ background: "radial-gradient(circle at 50% 60%, rgba(45,138,46,0.45), rgba(37,118,42,0.15) 70%)" }}
                            >
                              <ObjectPreview kind={o.kind} />
                            </span>
                            <span className="text-[10px] sm:text-[11px] font-medium leading-tight text-foreground line-clamp-2">{o.label}</span>
                            {o.hint && <span className="text-[9px] leading-none text-muted-foreground">{o.hint}</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>

      {/* Ajustes */}
      <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Ajustes</SheetTitle>
          </SheetHeader>
          <div className="space-y-6 mt-4">
            <div>
              <Label className="mb-2 block">Color de campo</Label>
              <div className="flex gap-2">
                {FIELD_COLORS.map((c) => (
                  <button key={c.value} onClick={() => setFieldColor(c.value)}
                    className={`flex-1 h-14 rounded-lg border-2 ${fieldColor === c.value ? "border-primary" : "border-transparent"}`}
                    style={{ background: FIELD_THEME[c.value].bg }} title={c.label} />
                ))}
              </div>
            </div>
            <div>
              <Label className="mb-2 block">Tipo de campo</Label>
              <div className="grid grid-cols-3 gap-2">
                {COURT_TYPES.map((c) => (
                  <button key={c.value} onClick={() => setCourtType(c.value)}
                    className={`px-2 py-3 rounded-lg border text-[11px] font-medium ${courtType === c.value ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground"}`}>
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            {courtType === "half" && (
              <div className="flex items-center justify-between">
                <Label>Portería a la izquierda/derecha (invertir)</Label>
                <Switch checked={mirrored} onCheckedChange={setMirrored} />
              </div>
            )}
            <div>
              <div className="flex items-center justify-between mb-2">
                <Label>Tamaño de jugadores</Label>
                <span className="text-xs text-muted-foreground">{playerSettings.size}px</span>
              </div>
              <Slider min={28} max={56} step={2} value={[playerSettings.size]} onValueChange={([v]) => setPlayerSettings((p) => ({ ...p, size: v }))} />
            </div>
            <div className="flex items-center justify-between">
              <Label>Mostrar balón</Label>
              <Switch checked={playerSettings.showBall} onCheckedChange={(v) => setPlayerSettings((p) => ({ ...p, showBall: v }))} />
            </div>
            <div className="flex items-center justify-between">
              <Label>Mostrar cuadrícula al arrastrar</Label>
              <Switch checked={playerSettings.showGridOnDrag} onCheckedChange={(v) => setPlayerSettings((p) => ({ ...p, showGridOnDrag: v }))} />
            </div>
            <div className="flex items-center justify-between">
              <Label>Ajustar a la cuadrícula</Label>
              <Switch checked={playerSettings.snapToGrid} onCheckedChange={(v) => setPlayerSettings((p) => ({ ...p, snapToGrid: v }))} />
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </DashboardLayout>
  );
};

export default GameEditor;
