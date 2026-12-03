import { useState } from "react";
import { cn } from "@/lib/utils";

interface UserAvatarProps {
  photoUrl?: string | null;
  name: string;
  className?: string;
  style?: React.CSSProperties;
}

const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";

const DEFAULT_FALLBACK_STYLE: React.CSSProperties = {
  background: "hsl(var(--primary) / 0.1)",
  color: "hsl(var(--primary))",
};

/** Foto de perfil si el usuario tiene una; si no, sus iniciales — mismo criterio en toda la app. */
export function UserAvatar({ photoUrl, name, className, style }: UserAvatarProps) {
  // Si la URL falla (p. ej. URL prefirmada de S3 vencida), se muestran las iniciales.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = photoUrl && photoUrl !== failedSrc ? photoUrl : null;
  return (
    <div
      className={cn("flex items-center justify-center font-bold flex-shrink-0 overflow-hidden", className)}
      style={src ? undefined : (style ?? DEFAULT_FALLBACK_STYLE)}
    >
      {src ? (
        <img src={src} alt={name} className="w-full h-full object-cover" onError={() => setFailedSrc(src)} />
      ) : (
        initialsOf(name)
      )}
    </div>
  );
}
