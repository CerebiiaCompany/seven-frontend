import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { isAxiosError } from "axios";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ChevronRight, Plus, Search } from "lucide-react";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AssignCategoryDialog } from "@/components/player/AssignCategoryDialog";
import { CategoryAgeNotice } from "@/components/player/CategoryAgeNotice";
import { CheckboxFilter } from "@/components/CheckboxFilter";
import { ListPagination } from "@/components/ListPagination";
import { UserAvatar } from "@/components/UserAvatar";
import { PlayerStandingBadge, type PlayerStanding } from "@/components/PlayerStandingBadge";
import { useAuth } from "@/contexts/AuthContext";
import { usePagination } from "@/hooks/use-pagination";
import api from "@/lib/api";
import { outOfRange, type CategoryAgeAlert, type OutOfRangePlayer } from "@/lib/categoryAge";
import { fetchAllPages } from "@/lib/pagination";
import { mapApiDetails } from "@/lib/playerDetails";

export interface Player {
  id: string;
  // Opcional: la caché `sf_players` puede traer fichas anteriores al slug.
  slug?: string;
  name: string;
  age: number;
  category: string;
  // Opcional: la caché `sf_players` puede traer fichas anteriores a este campo.
  hasCategory?: boolean;
  group: string;
  position: string;
  rating: number;
  status: string;
  goals: number;
  assists: number;
  phone?: string;
  email?: string;
  guardian?: string;
  city?: string;
  photo?: string | null;
  // Paz y salvo (solo confirmados): "inactive" = en mora o sin el primer pago.
  standing?: PlayerStanding | null;
  standingReason?: string;
  // Edad fuera del rango de su categoría. No se guarda en la caché local.
  ageAlert?: OutOfRangePlayer | null;
  // Ficha completa de inscripción: solo viene de `fetchPlayer` (detalle) y
  // nunca se guarda en la caché local, porque incluye datos sensibles.
  details?: PlayerDetails;
}

// Todos los datos capturados en el registro del deportista (ver
// `UserRegisterSerializer` en el backend) más el estado de revisión.
export interface PlayerDetails {
  fullName: string;
  email: string;
  phoneNumber: string;
  photo: string | null;
  birthDate: string | null;
  sex: string;
  documentType: string;
  documentId: string;
  city: string;
  address: string;
  weightKg: string | null;
  heightCm: string | null;
  shirtSize: string;
  hasPreviousClub: boolean | null;
  previousClub: string;
  modality: string;
  guardianName: string;
  guardianRelationship: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianDocumentType: string;
  guardianDocumentId: string;
  emergencyContact: string;
  hasMedicalInsurance: boolean | null;
  medicalHasIllnessOrAccident: boolean | null;
  medicalHasRespiratoryDisease: boolean | null;
  medicalIsHealthyAndFit: boolean | null;
  medicalNotes: string;
  status: "pending" | "confirmed" | "rejected";
  category: string | null;
  group: string | null;
  position: string;
  reviewNote: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

/** Paz y salvo calculado en el backend (`PlayerPaymentStatusService.paz_y_salvo`); solo confirmados. */
export interface ApiPaymentStanding {
  paz_y_salvo: boolean;
  payment_state: "al_dia" | "pendiente" | "atrasado" | "por_activar";
  reason: string;
  overdue_periods: string[];
}

export interface ApiPlayer {
  id: string;
  slug: string;
  full_name: string;
  email: string;
  photo: string | null;
  phone_number: string;
  birth_date: string;
  document_id: string;
  city: string;
  guardian_name: string;
  status: "pending" | "confirmed" | "rejected";
  category: { id: string; name: string } | null;
  group: { id: string; name: string } | null;
  position: string;
  created_at: string;
  payment_standing?: ApiPaymentStanding | null;
  category_age_alert?: CategoryAgeAlert | null;
  // Campos presentes en el detalle (`/players/{id}/`); opcionales para no
  // depender de ellos en el listado.
  sex?: string;
  document_type?: string;
  address?: string;
  weight_kg?: string | number | null;
  height_cm?: string | number | null;
  shirt_size?: string;
  has_previous_club?: boolean | null;
  previous_club?: string;
  modality?: string;
  guardian_relationship?: string;
  guardian_phone?: string;
  guardian_email?: string;
  guardian_document_type?: string;
  guardian_document_id?: string;
  emergency_contact?: string;
  has_medical_insurance?: boolean | null;
  medical_has_illness_or_accident?: boolean | null;
  medical_has_respiratory_disease?: boolean | null;
  medical_is_healthy_and_fit?: boolean | null;
  medical_notes?: string;
  // Ausentes en `/players/me/` (datos internos de la revisión).
  review_note?: string;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
}

// Caché local (por id de backend) para que PlayerProfile.tsx pueda resolver
// un deportista por id sin repetir el fetch. Se alimenta desde esta página.
const STORAGE_KEY = "sf_players";
export const PLAYERS_STORAGE_KEY = STORAGE_KEY;

export const loadPlayers = (): Player[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((p): p is Player => Boolean(p?.id));
    }
  } catch { /* ignore */ }
  return [];
};

// La ficha de inscripción (`details`) nunca se persiste en localStorage, ni el
// aviso de edad: depende de quién lo mira y de la fecha.
const savePlayers = (players: Player[]) =>
  localStorage.setItem(STORAGE_KEY, JSON.stringify(players.map(({ details: _details, ageAlert: _ageAlert, ...rest }) => rest)));

const cachePlayers = (fetched: Player[]) => {
  const merged = new Map(loadPlayers().map((p) => [p.id, p]));
  fetched.forEach((p) => merged.set(p.id, p));
  savePlayers(Array.from(merged.values()));
};

export const playerProfilePath = (player: Pick<Player, "id" | "slug">) =>
  `/players/${player.slug || player.id}`;

export const playerPositions = ["Portero", "Defensa", "Mediocampista", "Delantero"];

const ageFrom = (birth: string | null | undefined) => {
  if (!birth) return null;
  const d = new Date(birth);
  if (Number.isNaN(d.getTime())) return null;
  const diff = Date.now() - d.getTime();
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25)));
};

const mapApiPlayer = (r: ApiPlayer): Player => ({
  id: r.id,
  slug: r.slug,
  name: r.full_name || "Sin nombre",
  // La del aviso manda: así la lista nunca muestra dos edades distintas.
  age: r.category_age_alert?.age ?? ageFrom(r.birth_date) ?? 0,
  category: r.category?.name || "Sin categoría",
  hasCategory: Boolean(r.category),
  group: r.group?.name || "",
  position: r.position || "Sin posición",
  rating: 0,
  status: r.status,
  goals: 0,
  assists: 0,
  phone: r.phone_number,
  email: r.email,
  photo: r.photo,
  guardian: r.guardian_name,
  city: r.city,
  standing: r.payment_standing ? (r.payment_standing.paz_y_salvo ? "active" : "inactive") : null,
  standingReason: r.payment_standing?.reason || undefined,
  ageAlert: outOfRange(r),
});

/** Activo salvo que el backend indique que no está a paz y salvo (mismo criterio que RegistrationsPanel). */
export const isInactivePlayer = (p: Pick<Player, "standing">) => p.standing === "inactive";

/** Deportista con su ficha completa, a partir de la respuesta de detalle. */
export const playerFromDetail = (data: ApiPlayer): Player => {
  const player = mapApiPlayer(data);
  cachePlayers([player]);
  return { ...player, details: mapApiDetails(data) };
};

// Trae un deportista puntual desde el backend (no depende de haber pasado
// antes por el listado): así /players/:slug (o un UUID antiguo) funciona también en un refresh
// o al llegar por link directo.
export const fetchPlayer = async (idOrSlug: string): Promise<Player> => {
  const { data } = await api.get<ApiPlayer>(`/players/${encodeURIComponent(idOrSlug)}/`);
  return playerFromDetail(data);
};

type StandingFilter = "active" | "inactive";
const STANDING_FILTERS: { value: StandingFilter; label: string }[] = [
  { value: "active", label: "Activos" },
  { value: "inactive", label: "Inactivos" },
];

/**
 * Todos los confirmados del backend. `/players/` acepta una sola `category` por petición,
 * así que con varias se hace una por categoría y se conserva el orden del
 * listado (más recientes primero).
 */
const fetchConfirmed = async (categories: string[]): Promise<ApiPlayer[]> => {
  if (!categories.length) return fetchAllPages<ApiPlayer>("/players/", { status: "confirmed" });
  const lists = await Promise.all(
    categories.map((category) => fetchAllPages<ApiPlayer>("/players/", { status: "confirmed", category }))
  );
  return lists.flat().sort((a, b) => b.created_at.localeCompare(a.created_at));
};

const PAGE_SIZE = 12;

const Players = () => {
  // Los mismos roles que autoriza el backend (`PlayerCategoryView`).
  const canAssign = ["admin", "coach"].includes(useAuth().user?.role ?? "");
  const [assigning, setAssigning] = useState<Player | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedStandings, setSelectedStandings] = useState<StandingFilter[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [denied, setDenied] = useState(false);
  const lastRequest = useRef(0);
  const navigate = useNavigate();
  const { search: pageQuery } = useLocation();

  const loadCategories = useCallback(() => {
    api
      .get<string[]>("/players/categories/")
      .then(({ data }) => setCategories(data))
      .catch(() => { /* el filtro queda deshabilitado si falla */ });
  }, []);

  useEffect(() => { loadCategories(); }, [loadCategories]);

  // El filtro de categoría (y el de "solo confirmados") se envían al backend
  // como query params — el servidor es quien realmente restringe los datos,
  // no solo la interfaz.
  const load = useCallback(async () => {
    // Al marcar varias casillas seguidas solo cuenta la última petición.
    const request = ++lastRequest.current;
    setLoading(true);
    try {
      const mapped = (await fetchConfirmed(selectedCategories)).map(mapApiPlayer);
      if (request !== lastRequest.current) return;
      setDenied(false);
      setPlayers(mapped);
      setLoaded(true);
      cachePlayers(mapped);
    } catch (error) {
      if (request === lastRequest.current && isAxiosError(error) && error.response?.status === 403) {
        setDenied(true);
      }
    } finally {
      if (request === lastRequest.current) setLoading(false);
    }
  }, [selectedCategories]);

  useEffect(() => { load(); }, [load]);

  // Ninguno o ambos estados marcados = todos.
  const standing = selectedStandings.length === 1 ? selectedStandings[0] : null;

  // El buscador refina en el cliente sobre todos los que devolvió el backend
  // (confirmados + categoría), no solo sobre la página visible.
  const filtered = useMemo(
    () =>
      players.filter(
        (p) =>
          p.name.toLowerCase().includes(search.toLowerCase()) &&
          (!standing || (standing === "inactive") === isInactivePlayer(p))
      ),
    [players, search, standing]
  );
  const hasFilters = search !== "" || selectedCategories.length > 0 || standing !== null;

  const pagination = usePagination({
    total: loaded ? filtered.length : undefined,
    pageSize: PAGE_SIZE,
    param: "page",
    resetKey: JSON.stringify([search, selectedCategories, standing]),
  });
  // El perfil vuelve a la página desde la que se abrió.
  const openProfile = (player: Player) =>
    navigate(playerProfilePath(player), { state: { backTo: `/players${pageQuery}` } });

  const replacePlayer = (data: ApiPlayer) => {
    const updated = mapApiPlayer(data);
    // Con un filtro de categoría, quien se cambió a otra sale del listado.
    const visible = selectedCategories.length === 0 || selectedCategories.includes(updated.category);
    setPlayers((prev) => prev.flatMap((p) => (p.id !== updated.id ? [p] : visible ? [updated] : [])));
    cachePlayers([updated]);
    loadCategories();
  };

  if (denied) {
    return (
      <DashboardLayout>
        <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px]">
          <Card className="p-6 text-sm text-muted-foreground">
            Tu cuenta no tiene permiso para ver el listado de deportistas. Pide al administrador del club que te asigne el rol de entrenador o administrador.
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px]">
        <motion.h1 initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="text-2xl font-display font-bold text-foreground mb-6">Deportistas</motion.h1>

        <CategoryAgeNotice
          className="mb-6"
          players={players.flatMap((p) => p.ageAlert ?? [])}
          onChanged={replacePlayer}
        />

        {/* Filters */}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }} className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Buscar jugador..."
              aria-label="Buscar jugador"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:flex">
            <CheckboxFilter
              label="Categorías"
              options={categories.map((name) => ({ value: name, label: name }))}
              selected={selectedCategories}
              onChange={setSelectedCategories}
            />
            <CheckboxFilter
              label="Estado"
              options={STANDING_FILTERS}
              selected={selectedStandings}
              onChange={setSelectedStandings}
              active={standing !== null}
            />
          </div>
        </motion.div>

        {/* Table */}
        <motion.div ref={pagination.listRef} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="glass-card overflow-hidden scroll-mt-20">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider px-5 py-3">Jugador</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider px-5 py-3">Categoría</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider px-5 py-3">Posición</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider px-5 py-3">Contacto</th>
                  <th className="text-center text-xs font-semibold text-muted-foreground uppercase tracking-wider px-5 py-3">Estado</th>
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className="text-center text-sm text-muted-foreground py-10">Cargando deportistas...</td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center text-sm text-muted-foreground py-10">
                      {hasFilters ? "Ningún deportista coincide con los filtros." : "No hay deportistas confirmados."}
                    </td>
                  </tr>
                ) : (
                  pagination.slice(filtered).map((player) => (
                    <tr
                      key={player.id}
                      className="border-b border-border/50 hover:bg-muted/50 transition-colors cursor-pointer"
                      onClick={() => openProfile(player)}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <UserAvatar
                            photoUrl={player.photo}
                            name={player.name}
                            className="w-8 h-8 rounded-full text-xs text-primary"
                          />
                          <div>
                            <p className="text-sm font-medium text-foreground">{player.name}</p>
                            <p className="text-xs text-muted-foreground">{player.age} años</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-sm text-foreground">
                        {player.category}{player.group ? ` ${player.group}` : ""}
                        {player.ageAlert && (
                          <Badge
                            variant="outline"
                            className="mt-1 flex w-fit whitespace-nowrap border-[hsl(var(--kpi-amber)/0.5)] text-[hsl(var(--kpi-amber))]"
                          >
                            Fuera de rango: {player.ageAlert.alert.range_label}
                          </Badge>
                        )}
                        {canAssign && !player.hasCategory && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="mt-1.5 flex min-h-11 gap-1.5 whitespace-nowrap sm:min-h-9"
                            aria-label={`Añadir a categoría a ${player.name}`}
                            onClick={(e) => { e.stopPropagation(); setAssigning(player); }}
                          >
                            <Plus className="h-3.5 w-3.5" /> Añadir a categoría
                          </Button>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-sm text-foreground">{player.position}</td>
                      <td className="px-5 py-3.5 text-sm text-muted-foreground">
                        <p>{player.email || "—"}</p>
                        {player.phone && <p className="text-xs">{player.phone}</p>}
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        <PlayerStandingBadge standing={isInactivePlayer(player) ? "inactive" : "active"} reason={player.standingReason} />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={(e) => { e.stopPropagation(); openProfile(player); }}
                            aria-label={`Ver ${player.name}`}
                          >
                            <ChevronRight className="w-4 h-4 text-muted-foreground" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </motion.div>
        {!loading && <ListPagination pagination={pagination} label="deportistas" />}
        <AssignCategoryDialog player={assigning} onClose={() => setAssigning(null)} onAssigned={replacePlayer} />
      </div>
    </DashboardLayout>
  );
};

export default Players;
