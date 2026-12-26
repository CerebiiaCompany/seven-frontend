import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * Estado deportivo del jugador confirmado según el paz y salvo del backend
 * (`payment_standing`, regla `PlayerPaymentStatusService.paz_y_salvo`):
 * Activo = primer pago hecho y nada vencido; Inactivo = en mora o por activar.
 */
export type PlayerStanding = "active" | "inactive";

interface PlayerStandingBadgeProps {
  standing: PlayerStanding;
  reason?: string;
  className?: string;
}

export const PlayerStandingBadge = ({ standing, reason, className }: PlayerStandingBadgeProps) =>
  standing === "inactive" ? (
    <Badge
      variant="outline"
      className={cn("border-destructive/40 bg-destructive/10 text-destructive", className)}
      title={reason || "No está a paz y salvo"}
    >
      Inactivo
    </Badge>
  ) : (
    <Badge className={className} title="A paz y salvo">
      Activo
    </Badge>
  );
