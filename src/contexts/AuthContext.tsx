import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import api, { TOKEN_KEYS, clearSession } from "@/lib/api";

export type AuthUser = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  phone_number: string;
  photo: string | null;
  /** Solo psicólogos: URL (prefirmada) de la foto de su tarjeta profesional. */
  professional_card?: string | null;
  role: "admin" | "aux_admin" | "coach" | "psychologist" | "player" | "super_admin";
  is_staff: boolean;
  is_verified: boolean;
  must_change_password: boolean;
  club_name: string;
  club_logo: string | null;
  created_at: string;
};

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  /** No se pudo confirmar la sesión guardada: sin red, o el servidor falló. */
  connectionError: "offline" | "server" | null;
  retrying: boolean;
  retry: () => Promise<void>;
  setUser: (user: AuthUser | null) => void;
  refreshUser: () => Promise<AuthUser | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const [connectionError, setConnectionError] = useState<AuthContextValue["connectionError"]>(null);
  const [retrying, setRetrying] = useState(false);
  // Consulta en curso. Entrar o salir la descarta, para que una respuesta tardía no cambie la sesión.
  const checkRef = useRef<symbol | null>(null);

  const checkSession = useCallback(async () => {
    const check = Symbol();
    checkRef.current = check;
    try {
      const { data } = await api.get<AuthUser>("/auth/me/");
      if (checkRef.current !== check) return;
      setUserState(data);
      setConnectionError(null);
      localStorage.setItem(TOKEN_KEYS.user, JSON.stringify(data));
    } catch (error) {
      if (checkRef.current !== check) return;
      const status = (error as { response?: { status?: number } }).response?.status;
      // Solo se cierra si el servidor la rechazó (o si la renovación ya la borró)
      if (status === 401 || !localStorage.getItem(TOKEN_KEYS.access)) {
        clearSession();
        setUserState(null);
        setConnectionError(null);
      } else {
        setConnectionError(status ? "server" : "offline");
      }
    } finally {
      if (checkRef.current === check) checkRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEYS.access)) {
      setLoading(false);
      return;
    }
    checkSession().finally(() => setLoading(false));
  }, [checkSession]);

  const retry = useCallback(async () => {
    if (checkRef.current) return;
    setRetrying(true);
    await checkSession();
    setRetrying(false);
  }, [checkSession]);

  useEffect(() => {
    if (!connectionError) return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [connectionError, retry]);

  const setUser = (nextUser: AuthUser | null) => {
    checkRef.current = null;
    setConnectionError(null);
    setUserState(nextUser);
    if (nextUser) {
      localStorage.setItem(TOKEN_KEYS.user, JSON.stringify(nextUser));
    }
  };

  // Trae el perfil actual del backend y actualiza el estado global — lo
  // mismo que hace la carga inicial de la app, así cualquier dato que
  // dependa del club (ej. `club_logo`) queda consistente sin necesitar un
  // reload manual tras cambiarlo desde Configuración.
  const refreshUser = async () => {
    try {
      const { data } = await api.get<AuthUser>("/auth/me/");
      setUser(data);
      return data;
    } catch {
      return null;
    }
  };

  const signOut = async () => {
    checkRef.current = null;
    const refreshToken = localStorage.getItem(TOKEN_KEYS.refresh);
    try {
      if (refreshToken) {
        await api.post("/auth/token/logout/", { refresh: refreshToken }, { timeout: 5_000 });
      }
    } catch {
      // el refresh ya pudo haber expirado; se limpia la sesión igualmente
    } finally {
      checkRef.current = null;
      clearSession();
      setUserState(null);
      setConnectionError(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, connectionError, retrying, retry, setUser, refreshUser, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
