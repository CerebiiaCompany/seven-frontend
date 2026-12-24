import { useCallback, useEffect, useState } from "react";
import api from "@/lib/api";

/** Notificación in-app (GET /notifications/). */
export interface NotificationDto {
  id: string;
  kind: "match_call_up" | "match_cancelled" | "payment_received" | "payment_due" | "event_assigned" | "observation_shared";
  title: string;
  message: string;
  training_session_id: string | null;
  /** `match_cancelled` guarda título/fecha del partido: el aviso se lee aunque el evento ya no exista. */
  data: {
    selected?: boolean; match_title?: string; scheduled_at?: string; was_selected?: boolean | null;
    /** `payment_due`: cobro del aviso; `period` solo viene en la matrícula. */
    payment_id?: string; period?: string;
  };
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

/** Avisos del usuario autenticado; se recargan al volver a la pestaña. Con `enabled` en false no consulta nada. */
export function useNotifications(enabled = true) {
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const reload = useCallback(() => {
    setError(false);
    return api.get<{ results: NotificationDto[]; unread_count: number }>("/notifications/")
      .then(({ data }) => {
        setNotifications(data.results);
        setUnreadCount(data.unread_count);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!enabled) return;
    reload();
    const onVisible = () => { if (document.visibilityState === "visible") reload(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [enabled, reload]);

  const markRead = async (n: NotificationDto) => {
    if (n.is_read) return;
    setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    setUnreadCount((c) => Math.max(0, c - 1));
    await api.post(`/notifications/${n.id}/read/`).catch(() => reload());
  };

  const markAllRead = () => {
    setNotifications((prev) => prev.map((x) => ({ ...x, is_read: true })));
    setUnreadCount(0);
    api.post("/notifications/read-all/").catch(() => reload());
  };

  return { notifications, unreadCount, loading, error, reload, markRead, markAllRead };
}
