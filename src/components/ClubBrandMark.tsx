import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

interface ClubBrandMarkProps {
  className?: string;
}

/** Favicon de la app (public/icon.png), respetando el `base` de Vite. */
const APP_ICON = `${import.meta.env.BASE_URL}icon.png`;

/**
 * Marca del club: el escudo subido desde Configuración (`user.club_logo`) o,
 * si no hay escudo o no carga (p. ej. URL prefirmada de S3 ya expirada y
 * cacheada en `sf_user`), el favicon de la app. Nunca muestra una imagen rota.
 */
export function ClubBrandMark({ className }: ClubBrandMarkProps) {
  const { user } = useAuth();
  const clubLogo = user?.club_logo || null;
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [clubLogo]);

  const src = clubLogo && !failed ? clubLogo : APP_ICON;

  return (
    <img
      src={src}
      alt="Soccer Future Data"
      onError={() => setFailed(true)}
      className={cn("flex-shrink-0 object-contain", className)}
    />
  );
}
