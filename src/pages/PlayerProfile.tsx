import { useLocation, useParams, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ArrowLeft, Calendar, MapPin, Award, TrendingUp, Video, Upload, Play, Trash2, History, ClipboardCheck, Ruler, Weight, Shirt } from "lucide-react";
import { loadPlayers, fetchPlayer, playerProfilePath, type Player, type PositionEntry } from "./Players";
import { motion } from "framer-motion";
import {
  RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/UserAvatar";
import { PlayerStandingBadge } from "@/components/PlayerStandingBadge";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { PSYCHOLOGICAL_CATEGORY, allowedMethodologiesFor, canViewPsychologicalResults } from "@/lib/exercises";
import { PsychologicalSummary } from "@/components/PsychologicalTests";
import { PlayerMethodologyResults } from "@/components/PlayerMethodologyResults";
import api from "@/lib/api";

type PlayerVideo = { id: string; name: string; url: string; createdAt: string };

// Resumen real de asistencia (`/training-sessions/player-attendance/{id}/`).
type AttendanceSummary = {
  sessions_recorded: number;
  attended: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  attendance_rate: number | null;
  last_recorded_at: string | null;
};

const STATUS_BADGE: Record<string, { label: string; variant: "default" | "secondary" | "destructive" }> = {
  confirmed: { label: "Confirmado", variant: "default" },
  pending: { label: "Pendiente", variant: "secondary" },
  rejected: { label: "Rechazado", variant: "destructive" },
};

const playerData = {
  id: 1, name: "Juan Pérez", age: 16, category: "Sub-17", group: "", position: "Delantero",
  rating: 82, status: "active",
  birthdate: "2010-03-15", city: "Bogotá", photo: null as string | null,
  observations: [
    { date: "15 Mar", text: "Excelente desempeño en práctica táctica. Mejora notable en la lectura de juego." },
    { date: "10 Mar", text: "Debe mejorar pie izquierdo. Buen trabajo en definición." },
  ],
};

const radarData = [
  { skill: "Técnica", value: 82 },
  { skill: "Velocidad", value: 75 },
  { skill: "Táctica", value: 78 },
  { skill: "Resistencia", value: 70 },
  { skill: "Definición", value: 85 },
  { skill: "Pase", value: 72 },
];

const evolutionData = [
  { month: "Oct", rating: 72 },
  { month: "Nov", rating: 74 },
  { month: "Dic", rating: 75 },
  { month: "Ene", rating: 78 },
  { month: "Feb", rating: 80 },
  { month: "Mar", rating: 82 },
];

const findCachedPlayer = (idOrSlug: string | undefined) =>
  loadPlayers().find((p) => p.slug === idOrSlug || String(p.id) === String(idOrSlug)) ?? null;

const PlayerProfile = () => {
  // `id` es el segmento de la ruta: el slug o un UUID de un enlace antiguo.
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  // Resultados psicológicos confidenciales: solo el psicólogo (ni admin ni entrenadores).
  const canSeePsychology = canViewPsychologicalResults(user?.role);
  // Resultados de metodologías NO psicológicas (el backend excluye la psicológica).
  const canSeeMethodologyResults = allowedMethodologiesFor(user?.role).some((m) => m !== PSYCHOLOGICAL_CATEGORY);
  const canonicalizedSlug = useRef<string | null>(null);
  // Se muestra de inmediato lo que haya en caché (si se llegó desde el
  // listado) y se reemplaza en cuanto responde el backend, para que un
  // refresh o un link directo a /players/:slug también traiga al jugador real.
  const [real, setReal] = useState<Player | null>(() => findCachedPlayer(id));
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    if (!id) return;
    // El UUID ya se resolvió: cambiar la URL al slug no requiere otra consulta.
    if (canonicalizedSlug.current === id) {
      canonicalizedSlug.current = null;
      return;
    }
    let cancelled = false;
    setReal(findCachedPlayer(id));
    setLoading(true);
    setDenied(false);
    fetchPlayer(id)
      .then((fetched) => {
        if (cancelled) return;
        setReal(fetched);
        setLoading(false);
        if (fetched.slug && fetched.slug !== id) {
          canonicalizedSlug.current = fetched.slug;
          navigate(
            { pathname: playerProfilePath(fetched), search: location.search, hash: location.hash },
            { replace: true, state: location.state },
          );
        }
      })
      .catch((error) => {
        if (!cancelled && isAxiosError(error) && (error.response?.status === 403 || error.response?.status === 404)) {
          setDenied(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Solo debe resolverse de nuevo cuando cambia el segmento de la URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const player = real
    ? {
        ...playerData,
        name: real.name,
        age: real.age,
        city: real.city || "—",
        category: real.category,
        group: real.group,
        position: real.position,
        photo: real.photo,
      }
    : playerData;
  const statusBadge = STATUS_BADGE[real?.status ?? ""] ?? null;

  // Datos físicos diligenciados en la inscripción (solo vienen en el detalle).
  const physicalData = (() => {
    const d = real?.details;
    if (!d) return [];
    const toNumber = (value: string | null) => {
      if (value === null || value === "") return null;
      const n = Number(value);
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    const items: { key: string; icon: typeof Ruler; label: string }[] = [];
    const height = toNumber(d.heightCm);
    if (height !== null) {
      items.push({ key: "height", icon: Ruler, label: `${(height / 100).toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m` });
    }
    const weight = toNumber(d.weightKg);
    if (weight !== null) {
      items.push({ key: "weight", icon: Weight, label: `${weight.toLocaleString("es-CO", { maximumFractionDigits: 1 })} kg` });
    }
    if (d.shirtSize) {
      items.push({ key: "shirt", icon: Shirt, label: `Talla ${d.shirtSize}` });
    }
    return items;
  })();

  const playerId = real?.id;
  const [attendance, setAttendance] = useState<AttendanceSummary | null>(null);
  const [attendanceState, setAttendanceState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    if (!playerId) return;
    let cancelled = false;
    setAttendanceState("loading");
    api
      .get<AttendanceSummary>(`/training-sessions/player-attendance/${encodeURIComponent(playerId)}/`)
      .then(({ data }) => {
        if (cancelled) return;
        setAttendance(data);
        setAttendanceState("ready");
      })
      .catch(() => {
        if (!cancelled) setAttendanceState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [playerId]);

  const hasAttendance = !!attendance && attendance.sessions_recorded > 0;
  const attendanceStats = [
    {
      label: "Asistencia",
      value:
        attendanceState === "loading" ? "…"
        : attendanceState === "error" ? "—"
        : hasAttendance && attendance.attendance_rate !== null ? `${attendance.attendance_rate}%`
        : "Sin registros",
      hint: hasAttendance ? `${attendance.attended} de ${attendance.sessions_recorded} sesiones` : undefined,
    },
    { label: "Sesiones registradas", value: attendance ? String(attendance.sessions_recorded) : "—" },
    {
      label: "Presente",
      value: attendance ? String(attendance.present) : "—",
      hint: attendance && attendance.late > 0 ? `+ ${attendance.late} tarde` : undefined,
    },
    {
      label: "Ausencias",
      value: attendance ? String(attendance.absent) : "—",
      hint: attendance && attendance.excused > 0 ? `+ ${attendance.excused} con excusa` : undefined,
    },
  ];
  const positionHistory: PositionEntry[] = real?.positionHistory ?? [];
  // Los videos locales siguen ligados al UUID, que no cambia con la URL.
  const videosKey = `sf_player_videos_${real?.id || id || "default"}`;
  const [videos, setVideos] = useState<PlayerVideo[]>([]);
  const [playing, setPlaying] = useState<PlayerVideo | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try { setVideos(JSON.parse(localStorage.getItem(videosKey) || "[]")); } catch {}
  }, [videosKey]);

  const persist = (v: PlayerVideo[]) => { setVideos(v); localStorage.setItem(videosKey, JSON.stringify(v)); };

  const handleFiles = (files: FileList | null) => {
    if (!files) return;
    const added: PlayerVideo[] = [];
    Array.from(files).forEach((f) => {
      if (!f.type.startsWith("video/")) return;
      added.push({ id: `v-${Date.now()}-${Math.random()}`, name: f.name, url: URL.createObjectURL(f), createdAt: new Date().toISOString() });
    });
    if (added.length === 0) { toast({ title: "Solo se permiten videos", variant: "destructive" }); return; }
    persist([...added, ...videos]);
    toast({ title: `${added.length} video(s) agregado(s)` });
  };

  const removeVideo = (vid: string) => persist(videos.filter((v) => v.id !== vid));

  if (denied) {
    return (
      <DashboardLayout>
        <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px] min-w-0">
          <Card className="p-6 text-sm text-muted-foreground">
            No se encontró este deportista o no tienes permiso para verlo.
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  if (loading && !real) {
    return (
      <DashboardLayout>
        <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px] min-w-0">
          <Card className="p-6 text-sm text-muted-foreground">Cargando deportista...</Card>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px] min-w-0">
        {/* Back */}
        <motion.button
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          onClick={() => navigate("/players")}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Volver a deportistas
        </motion.button>

        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-4 sm:p-6 mb-6 min-w-0">
          <div className="flex flex-col sm:flex-row items-start gap-5 min-w-0">
            <UserAvatar
              photoUrl={player.photo}
              name={player.name}
              className="w-16 h-16 rounded-2xl text-xl font-display text-primary"
            />
            <div className="flex-1 min-w-0 w-full">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-1 min-w-0">
                <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground break-words [overflow-wrap:anywhere] min-w-0">{player.name}</h1>
                {real?.status === "confirmed" ? (
                  <PlayerStandingBadge standing={real.standing === "inactive" ? "inactive" : "active"} reason={real.standingReason} />
                ) : (
                  statusBadge && <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted-foreground mt-2 min-w-0">
                <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5 shrink-0" /> {player.age} años</span>
                <span className="flex items-center gap-1 min-w-0 break-words"><MapPin className="w-3.5 h-3.5 shrink-0" /> {player.city}</span>
                <span className="flex items-center gap-1 min-w-0 break-words">
                  <Award className="w-3.5 h-3.5 shrink-0" /> {player.category}{player.group ? ` ${player.group}` : ""} — {player.position}
                </span>
              </div>
              {physicalData.length > 0 && (
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted-foreground mt-1.5 min-w-0" aria-label="Datos físicos">
                  {physicalData.map(({ key, icon: Icon, label }) => (
                    <span key={key} className="flex items-center gap-1 min-w-0 break-words">
                      <Icon className="w-3.5 h-3.5 shrink-0" /> {label}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="text-center px-4 self-center sm:self-auto">
              <p className="text-4xl font-display font-bold text-primary">{player.rating}</p>
              <p className="text-xs text-muted-foreground mt-1">Rating General</p>
            </div>
          </div>
        </motion.div>

        {/* Asistencia real (registros de TrainingAttendance) */}
        <div className="flex items-center gap-2 mb-3">
          <ClipboardCheck className="w-4 h-4 text-primary" />
          <h3 className="font-display font-semibold text-foreground">Asistencia a sesiones</h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-6">
          {attendanceStats.map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 + i * 0.05 }}
              className="kpi-card text-center min-w-0"
            >
              <p className={`${stat.value === "Sin registros" ? "text-base sm:text-lg" : "text-2xl"} font-display font-bold text-foreground break-words`}>{stat.value}</p>
              <p className="text-xs text-muted-foreground mt-1">{stat.label}</p>
              {stat.hint && <p className="text-[11px] text-muted-foreground mt-0.5">{stat.hint}</p>}
            </motion.div>
          ))}
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6 min-w-0">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="glass-card p-4 sm:p-5 min-w-0">
            <h3 className="font-display font-semibold text-foreground mb-4">Perfil de Habilidades</h3>
            <ResponsiveContainer width="100%" height={260}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="hsl(214, 20%, 90%)" />
                <PolarAngleAxis dataKey="skill" tick={{ fontSize: 11, fill: "hsl(215, 12%, 50%)" }} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
                <Radar name="Habilidades" dataKey="value" stroke="hsl(153, 60%, 38%)" fill="hsl(153, 60%, 38%)" fillOpacity={0.2} strokeWidth={2} />
              </RadarChart>
            </ResponsiveContainer>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="glass-card p-4 sm:p-5 min-w-0">
            <h3 className="font-display font-semibold text-foreground mb-1">Evolución del Rating</h3>
            <p className="text-xs text-muted-foreground mb-4">Últimos 6 meses</p>
            <ResponsiveContainer width="100%" height={230}>
              <LineChart data={evolutionData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(214, 20%, 90%)" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="hsl(215, 12%, 50%)" />
                <YAxis domain={[60, 100]} tick={{ fontSize: 12 }} stroke="hsl(215, 12%, 50%)" />
                <Tooltip contentStyle={{ background: "hsl(0,0%,100%)", border: "1px solid hsl(214,20%,90%)", borderRadius: "8px", fontSize: "12px" }} />
                <Line type="monotone" dataKey="rating" stroke="hsl(153, 60%, 38%)" strokeWidth={2.5} dot={{ fill: "hsl(153, 60%, 38%)", r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </motion.div>
        </div>

        {canSeeMethodologyResults && real?.id && <PlayerMethodologyResults playerId={real.id} />}

        {canSeePsychology && real?.id && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.28 }} className="mb-6">
            <PsychologicalSummary playerId={real.id} />
          </motion.div>
        )}

        {/* Observations */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="glass-card p-4 sm:p-5 min-w-0">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-primary" />
            <h3 className="font-display font-semibold text-foreground">Observaciones del Entrenador</h3>
          </div>
          <div className="space-y-3">
            {player.observations.map((obs, i) => (
              <div key={i} className="flex gap-3 sm:gap-4 py-3 border-b border-border/50 last:border-0">
                <span className="text-xs text-muted-foreground font-medium whitespace-nowrap pt-0.5">{obs.date}</span>
                <p className="text-sm text-foreground min-w-0 break-words">{obs.text}</p>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Position traceability */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.32 }} className="glass-card p-4 sm:p-5 mt-6 min-w-0">
          <div className="flex items-center gap-2 mb-4">
            <History className="w-4 h-4 text-primary" />
            <h3 className="font-display font-semibold text-foreground">Trazabilidad de posiciones</h3>
            <Badge variant="secondary" className="text-[10px]">{positionHistory.length}</Badge>
          </div>
          {positionHistory.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aún no hay cambios registrados. La posición actual es <span className="text-foreground font-medium">{player.position}</span>.
            </p>
          ) : (
            <ol className="relative border-l border-border/70 ml-2 space-y-4">
              {positionHistory.map((h, i) => (
                <li key={h.id} className="pl-5 min-w-0">
                  <span className={`absolute -left-[5px] mt-1.5 w-2.5 h-2.5 rounded-full ${i === 0 ? "bg-primary" : "bg-muted-foreground/50"}`} />
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-foreground">{h.position}</p>
                    {i === 0 && <Badge className="text-[10px]">Actual</Badge>}
                    <span className="text-xs text-muted-foreground">Temporada {h.season}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {new Date(h.date).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" })}
                    {h.by ? ` · ${h.by}` : ""}
                  </p>
                  {h.note && <p className="text-sm text-foreground mt-1 break-words">{h.note}</p>}
                </li>
              ))}
            </ol>
          )}
        </motion.div>

        {/* Video gallery */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }} className="glass-card p-4 sm:p-5 mt-6 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2 min-w-0">
              <Video className="w-4 h-4 text-primary" />
              <h3 className="font-display font-semibold text-foreground">Galería de Videos</h3>
              <Badge variant="secondary" className="text-[10px]">{videos.length}</Badge>
            </div>
            <input ref={fileRef} type="file" accept="video/*" multiple className="hidden" onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }} />
            <Button size="sm" onClick={() => fileRef.current?.click()}><Upload className="w-3.5 h-3.5" />Subir videos</Button>
          </div>
          {videos.length === 0 ? (
            <div
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); handleFiles(e.dataTransfer.files); }}
              className="border-2 border-dashed border-border rounded-xl p-6 sm:p-10 text-center cursor-pointer hover:bg-muted/30 transition-colors"
            >
              <Video className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm text-foreground font-medium">Arrastra videos aquí o haz clic</p>
              <p className="text-xs text-muted-foreground mt-1">MP4, MOV, WebM</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {videos.map((v) => (
                <div key={v.id} className="group relative rounded-xl overflow-hidden border border-border bg-muted/40 aspect-video">
                  <video src={v.url} className="w-full h-full object-cover" muted preload="metadata" />
                  <button onClick={() => setPlaying(v)} className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                    <div className="w-10 h-10 rounded-full bg-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Play className="w-4 h-4 text-foreground ml-0.5" />
                    </div>
                  </button>
                  <button onClick={() => removeVideo(v.id)} className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <div className="absolute bottom-0 inset-x-0 px-2 py-1 bg-gradient-to-t from-black/70 to-transparent">
                    <p className="text-[10px] text-white truncate">{v.name}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </motion.div>

        <Dialog open={!!playing} onOpenChange={(o) => !o && setPlaying(null)}>
          <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-3xl p-2">
            {playing && <video src={playing.url} controls autoPlay className="w-full rounded-lg" />}
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
};

export default PlayerProfile;
