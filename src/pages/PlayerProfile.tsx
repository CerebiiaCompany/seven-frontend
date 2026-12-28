import { useLocation, useParams, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ArrowLeft, Calendar, MapPin, Award, ClipboardCheck, Ruler, Weight, Shirt } from "lucide-react";
import { fetchPlayer, playerFromDetail, playerProfilePath, type Player } from "./Players";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { UserAvatar } from "@/components/UserAvatar";
import { PlayerStandingBadge } from "@/components/PlayerStandingBadge";
import { useAuth } from "@/contexts/AuthContext";
import { PSYCHOLOGICAL_CATEGORY, allowedMethodologiesFor, canViewPsychologicalResults } from "@/lib/exercises";
import { PsychologicalSummary } from "@/components/PsychologicalTests";
import { PlayerMethodologyResults } from "@/components/PlayerMethodologyResults";
import { CategoryAgeNotice } from "@/components/player/CategoryAgeNotice";
import { PlayerHistory } from "@/components/player/PlayerHistory";
import { PlayerObservations } from "@/components/player/PlayerObservations";
import { PlayerPerformanceCharts } from "@/components/player/PlayerPerformanceCharts";
import { PlayerVideos } from "@/components/player/PlayerVideos";
import { confirmNavigation } from "@/lib/navigation-guard";
import api from "@/lib/api";
import { findCachedPlayer, forgetPlayer, playerCacheWriter } from "@/lib/playerCache";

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

const PlayerProfile = () => {
  // `id` es el segmento de la ruta: el slug o un UUID de un enlace antiguo.
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  // Resultados psicológicos confidenciales: solo el psicólogo (ni admin ni entrenadores).
  const canSeePsychology = canViewPsychologicalResults(user?.role);
  // Administrador y entrenador: resultados NO psicológicos, observaciones, trazabilidad y videos.
  const canSeeSportsData = allowedMethodologiesFor(user?.role).some((m) => m !== PSYCHOLOGICAL_CATEGORY);
  const canonicalizedSlug = useRef<string | null>(null);
  // Se muestra de inmediato lo que haya en la memoria de esta sesión (si se llegó desde el
  // listado) y se reemplaza en cuanto responde el backend, para que un
  // refresh o un link directo a /players/:slug también traiga al jugador real.
  const [remember] = useState(playerCacheWriter);
  const [real, setReal] = useState<Player | null>(() => findCachedPlayer(id));
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [attempt, setAttempt] = useState(0);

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
          forgetPlayer(id);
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
  }, [id, attempt]);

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

  if (!real) {
    return (
      <DashboardLayout>
        <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px] min-w-0">
          <Card className="p-6 text-sm text-muted-foreground" role="alert">
            No se pudo cargar el deportista.{" "}
            <button type="button" className="underline" onClick={() => setAttempt((n) => n + 1)}>Reintentar</button>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  const team = `${real.category}${real.group ? ` ${real.group}` : ""} — ${real.position}`;

  return (
    <DashboardLayout>
      {/* `key`: al pasar a la ficha de otro deportista el aviso vuelve a salir. */}
      <CategoryAgeNotice
        key={real.id}
        single
        players={real.ageAlert ? [real.ageAlert] : []}
        onChanged={(data) => setReal(playerFromDetail(data, remember))}
      />
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px] min-w-0">
        {/* Back */}
        <motion.button
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          onClick={() => confirmNavigation() && navigate(location.state?.backTo ?? "/players")}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Volver a deportistas
        </motion.button>

        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-4 sm:p-6 mb-6 min-w-0">
          <div className="flex flex-col sm:flex-row items-start gap-5 min-w-0">
            <UserAvatar
              photoUrl={real.photo}
              name={real.name}
              className="w-16 h-16 rounded-2xl text-xl font-display text-primary"
            />
            <div className="flex-1 min-w-0 w-full">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-1 min-w-0">
                <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground break-words [overflow-wrap:anywhere] min-w-0">{real.name}</h1>
                {real?.status === "confirmed" ? (
                  <PlayerStandingBadge standing={real.standing === "inactive" ? "inactive" : "active"} reason={real.standingReason} />
                ) : (
                  statusBadge && <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted-foreground mt-2 min-w-0">
                <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5 shrink-0" /> {real.age} años</span>
                <span className="flex items-center gap-1 min-w-0 break-words"><MapPin className="w-3.5 h-3.5 shrink-0" /> {real.city || "—"}</span>
                <span className="flex items-center gap-1 min-w-0 break-words">
                  <Award className="w-3.5 h-3.5 shrink-0" /> {team}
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

        {canSeeSportsData && (
          <>
            <PlayerPerformanceCharts key={real.id} playerId={real.id} />
            <PlayerMethodologyResults playerId={real.id} />
          </>
        )}

        {canSeePsychology && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.28 }} className="mb-6">
            <PsychologicalSummary playerId={real.id} />
          </motion.div>
        )}

        {canSeeSportsData && (
          <div key={real.id} className="space-y-6">
            <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-2">
              <PlayerObservations playerId={real.id} />
              <PlayerHistory
                playerId={real.id}
                current={real.position}
                canChange={real.status === "confirmed"}
                onPositionChanged={(position) => setReal((prev) => prev && { ...prev, position })}
              />
            </div>
            <PlayerVideos playerId={real.id} />
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default PlayerProfile;
