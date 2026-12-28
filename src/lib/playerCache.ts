import type { Player } from "@/pages/Players";

// Caché en memoria para abrir la ficha al instante desde el listado. Son datos
// personales: no se guardan en el navegador y se vacían al cambiar de sesión.
let players = new Map<string, Player>();

/** Copia que versiones anteriores dejaban en el navegador. */
const LEGACY_STORAGE_KEY = "sf_players";

export const findCachedPlayer = (idOrSlug: string | undefined): Player | null =>
  [...players.values()].find((p) => p.slug === idOrSlug || p.id === idOrSlug) ?? null;

/**
 * Función para guardar en la caché de la sesión actual. Se pide antes de
 * consultar: si la sesión cambia mientras tanto, lo que llegue tarde se descarta.
 */
export const playerCacheWriter = () => {
  const target = players;
  return (fetched: Player[]) =>
    // Sin la ficha de inscripción ni el aviso de edad: siempre se piden de nuevo
    fetched.forEach(({ details: _details, ageAlert: _ageAlert, ...player }) => target.set(player.id, player));
};

export const forgetPlayer = (idOrSlug: string) => {
  const player = findCachedPlayer(idOrSlug);
  if (player) players.delete(player.id);
};

export const clearPlayerData = () => {
  players = new Map();
  localStorage.removeItem(LEGACY_STORAGE_KEY);
};
