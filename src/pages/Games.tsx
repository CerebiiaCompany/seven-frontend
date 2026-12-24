import api from "@/lib/api";
import { fetchAllPages } from "@/lib/pagination";

// ---------------------------------------------------------------------------
// Tipos + fetchers de "Juegos" (pizarra táctica), compartidos entre el
// historial embebido en Gamification.tsx (pestaña "Juegos") y las páginas
// GameSetup.tsx / GameEditor.tsx.
// ---------------------------------------------------------------------------

export interface BoardCategory { id: string; name: string }
export interface BoardGroup { id: string; name: string }

export type BoardType = "game" | "training";

export interface BoardTrainingSession {
  id: string;
  title: string;
  event_type: "training" | "match" | "evaluation" | "meeting";
  scheduled_at: string;
}

export interface BoardListItem {
  id: string;
  /** Segmento legible de la URL del editor (`/gamification/<slug>`). */
  slug: string;
  name: string;
  board_type: BoardType;
  category: BoardCategory | null;
  group: BoardGroup | null;
  training_session: BoardTrainingSession | null;
  thumbnail: string | null;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

export interface BoardScene {
  objects: unknown[];
  lines: unknown[];
}

export interface BoardDetail extends BoardListItem {
  court_type: "full" | "half" | "free";
  field_color: "green" | "dark" | "gray";
  mirrored: boolean;
  player_settings: Record<string, unknown>;
  scene: BoardScene;
}

/** Ruta del editor de un juego: usa el slug y cae al UUID si aún no llegó. */
export const boardPath = (board: Pick<BoardListItem, "id" | "slug">) =>
  `/gamification/${board.slug || board.id}`;

/** Todos los juegos o sesiones guardados, los editados más recientemente primero. */
export const listBoards = (params?: { category?: string; group?: string; board_type?: BoardType }) =>
  fetchAllPages<BoardListItem>("/boards/", params);

/** `idOrSlug`: el backend resuelve tanto el UUID como el slug. */
export const getBoard = async (idOrSlug: string) => {
  const { data } = await api.get<BoardDetail>(`/boards/${idOrSlug}/`);
  return data;
};

export const createBoard = async (payload: { name: string; training_session_id: string }) => {
  const { data } = await api.post<BoardDetail>("/boards/", payload);
  return data;
};

export type BoardUpdatePayload = Partial<{
  name: string;
  court_type: BoardDetail["court_type"];
  field_color: BoardDetail["field_color"];
  mirrored: boolean;
  player_settings: Record<string, unknown>;
  scene: BoardScene;
}>;

export const updateBoard = async (id: string, payload: BoardUpdatePayload) => {
  const { data } = await api.patch<BoardDetail>(`/boards/${id}/`, payload);
  return data;
};

export const deleteBoard = async (id: string) => {
  await api.delete(`/boards/${id}/`);
};

export const uploadThumbnail = async (id: string, blob: Blob) => {
  const formData = new FormData();
  formData.append("thumbnail", blob, "thumbnail.png");
  await api.put(`/boards/${id}/thumbnail/`, formData, { headers: { "Content-Type": undefined } });
};
