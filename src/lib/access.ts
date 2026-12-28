import type { AuthUser } from "@/contexts/AuthContext";

/**
 * Reglas de acceso por rol, compartidas entre el menú (sidebar/mobile nav) y
 * el guard de rutas, para que ocultar una opción del menú y bloquear su ruta
 * sean siempre la misma regla (una sola fuente de verdad).
 *
 * Los cuatro roles oficiales (no existe rol "padre" — los padres usan el
 * mismo rol y flujo que los jugadores):
 * - admin      → acceso total a todas las pantallas, excepto Portal
 *                Futbolista: esa pantalla es la ficha personal de un
 *                deportista (mis partidos, mis comentarios, mi asistencia) y
 *                el backend la protege con `IsPlayerRole` en todos sus
 *                endpoints — un admin no tiene perfil de deportista propio,
 *                así que solo vería errores de carga si entrara.
 *                Tampoco ve resultados psicológicos (confidenciales: solo
 *                psicólogo y el propio deportista, ver
 *                `canViewPsychologicalResults` en `lib/exercises.ts`).
 * - coach      → todo lo deportivo (deportistas, entrenadores, calendario,
 *                asistencia, rendimiento, squad builder); nada de
 *                Configuración, Pagos, Formularios, Contenido ni Portal
 *                Futbolista (mismo motivo que admin).
 * - psychologist → únicamente Entrenadores (allí solo ve la metodología
 *                psicológica; los entrenadores ven las otras tres, ver
 *                `allowedMethodologiesFor` en `lib/exercises.ts`) y
 *                Deportistas (solo lectura, para elegir a quién evaluar).
 * - aux_admin  → únicamente Pagos, Finanzas, Formularios y Contenido. Como no
 *                entra a Deportistas, el aviso de edad fuera de rango le sale en Pagos.
 * - player     → Portal Futbolista y Contenido, este último solo para
 *                consultar (también representa a los padres).
 * - super_admin → Cerebiia, el proveedor: únicamente su Backoffice, que
 *                ningún rol del club (ni admin) puede abrir.
 *
 * Configuración queda siempre disponible para cualquier rol autenticado; lo
 * que cambia por rol es qué ve dentro de esa pantalla (ver `Settings.tsx`).
 */

export const FAMILY_PATH = "/family";
export const SETTINGS_PATH = "/settings";
export const BACKOFFICE_PATH = "/backoffice";

const COACH_PATHS = new Set([
  "/", "/players", "/coaches", "/calendar", "/attendance", "/performance", "/gamification",
]);

const PSYCHOLOGIST_PATHS = new Set(["/coaches", "/players"]);

const AUX_ADMIN_PATHS = new Set(["/payments", "/finance", "/forms", "/content"]);

const PLAYER_PATHS = new Set([FAMILY_PATH, "/content"]);

/** Ruta a la que se redirige a un usuario cuando aterriza en una página que no puede ver. */
export function homePathFor(user: AuthUser | null): string {
  if (!user) return "/login";
  if (user.role === "admin" || user.role === "coach") return "/";
  if (user.role === "aux_admin") return "/payments";
  if (user.role === "psychologist") return "/coaches";
  if (user.role === "super_admin") return BACKOFFICE_PATH;
  return FAMILY_PATH;
}

export function canAccessPath(user: AuthUser | null, path: string): boolean {
  if (!user) return false;
  if (path === SETTINGS_PATH) return true;
  // Las rutas con sub-recursos (p. ej. /players/:id) heredan el permiso de
  // su sección raíz ("/players"), no solo la coincidencia exacta.
  const section = path === "/" ? "/" : `/${path.split("/")[1]}`;
  // Portal Futbolista es la ficha personal de un deportista: el backend la
  // protege con `IsPlayerRole` en todos sus endpoints, así que ni admin ni
  // coach pueden usarla aunque tengan acceso al resto de pantallas.
  if (section === FAMILY_PATH) return user.role === "player";
  if (section === BACKOFFICE_PATH || user.role === "super_admin") {
    return section === BACKOFFICE_PATH && user.role === "super_admin";
  }
  if (user.role === "admin") return true;
  if (user.role === "coach") return COACH_PATHS.has(section);
  if (user.role === "psychologist") return PSYCHOLOGIST_PATHS.has(section);
  if (user.role === "aux_admin") return AUX_ADMIN_PATHS.has(section);
  return PLAYER_PATHS.has(section); // player
}

export function filterNavSections<T extends { items: { path: string }[] }>(
  sections: T[],
  user: AuthUser | null,
): T[] {
  return sections
    .map((section) => ({ ...section, items: section.items.filter((item) => canAccessPath(user, item.path)) }))
    .filter((section) => section.items.length > 0);
}

/**
 * Devuelve la ruta del único ítem de menú activo para `pathname`: coincidencia
 * exacta o subruta real (/players/luz-blanco activa /players, /players-algo no).
 * "/" solo coincide exactamente y, si varias coinciden, gana la más específica.
 */
export function findActiveNavPath(
  sections: { items: { path: string }[] }[],
  pathname: string,
): string | null {
  let active: string | null = null;
  for (const { items } of sections) {
    for (const { path } of items) {
      const matches = pathname === path || (path !== "/" && pathname.startsWith(`${path}/`));
      if (matches && (active === null || path.length > active.length)) active = path;
    }
  }
  return active;
}
