import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Cake, PartyPopper, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const CLUB_NAME = "Seven Soccer Club";
const APP_ICON = `${import.meta.env.BASE_URL}icon.png`;

/** Verde primario de la app + acentos dorados y blancos. */
const CONFETTI_COLORS = ["#00EB4A", "#5CFF8A", "#0FB847", "#FFD34D", "#F5B700", "#FFE89A", "#FFFFFF"];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  wobble: number;
  wobbleSpeed: number;
  size: number;
  color: string;
  shape: 0 | 1 | 2; // rectángulo, círculo, serpentina
  life: number;
}

const GRAVITY = 0.16;
const DRAG = 0.985;

function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}

/**
 * Confeti en un <canvas> a pantalla completa, sin dependencias: dos ráfagas
 * desde los costados, una central y lluvia desde arriba durante ~3,5 s.
 * `play` incrementa → vuelve a lanzar la animación.
 */
function ConfettiCanvas({ play }: { play: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let width = 0;
    let height = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const particles: Particle[] = [];
    const scale = Math.min(1, Math.max(0.6, width / 900));

    const make = (x: number, y: number, angle: number, speed: number): Particle => ({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      rot: rand(0, Math.PI * 2),
      spin: rand(-0.25, 0.25),
      wobble: rand(0, Math.PI * 2),
      wobbleSpeed: rand(0.05, 0.12),
      size: rand(6, 11) * (0.8 + scale * 0.3),
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      shape: (Math.random() < 0.55 ? 0 : Math.random() < 0.6 ? 1 : 2) as Particle["shape"],
      life: 0,
    });

    const burst = (x: number, y: number, angle: number, spread: number, count: number, power: number) => {
      for (let i = 0; i < count; i++) {
        particles.push(make(x, y, angle + rand(-spread, spread), rand(power * 0.55, power)));
      }
    };

    const power = Math.max(13, Math.min(22, height / 38));
    const count = Math.round(110 * scale);
    // Ráfagas laterales (desde abajo, hacia el centro) y una central.
    burst(-10, height * 0.82, -Math.PI / 3.2, 0.45, count, power);
    burst(width + 10, height * 0.82, -Math.PI + Math.PI / 3.2, 0.45, count, power);
    const timers = [
      window.setTimeout(() => burst(width / 2, height * 0.42, -Math.PI / 2, Math.PI, Math.round(90 * scale), power * 0.75), 350),
      window.setTimeout(() => {
        burst(-10, height * 0.6, -Math.PI / 4, 0.4, Math.round(count * 0.6), power * 0.9);
        burst(width + 10, height * 0.6, -Math.PI + Math.PI / 4, 0.4, Math.round(count * 0.6), power * 0.9);
      }, 900),
    ];

    const start = performance.now();
    const RAIN_MS = 3500;
    let frame = 0;
    let last = start;

    const tick = (now: number) => {
      const dt = Math.min(2, (now - last) / 16.67);
      last = now;
      const elapsed = now - start;

      // Lluvia de confeti desde arriba.
      if (elapsed < RAIN_MS) {
        const drops = Math.round(rand(2, 4) * scale);
        for (let i = 0; i < drops; i++) {
          const p = make(rand(0, width), -20, Math.PI / 2, rand(1, 3));
          p.vx = rand(-1.2, 1.2);
          particles.push(p);
        }
      }

      ctx.clearRect(0, 0, width, height);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        p.vx *= Math.pow(DRAG, dt);
        p.vy = p.vy * Math.pow(DRAG, dt) + GRAVITY * dt;
        p.wobble += p.wobbleSpeed * dt;
        p.x += (p.vx + Math.sin(p.wobble) * 0.8) * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
        if (p.y > height + 40 || p.x < -80 || p.x > width + 80) {
          particles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        // "Volteo" 3D barato: escalamos en Y con el bamboleo.
        const flip = Math.cos(p.wobble * 2);
        if (p.shape === 1) {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 0.45, p.size * 0.45 * Math.abs(flip) + 0.5, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 2) {
          ctx.fillRect(-p.size * 0.15, -p.size, p.size * 0.3, p.size * 2 * Math.abs(flip) + 1);
        } else {
          ctx.fillRect(-p.size / 2, (-p.size / 3) * flip, p.size, (p.size * 0.66) * flip);
        }
        ctx.restore();
      }

      if (particles.length > 0 || elapsed < RAIN_MS) {
        frame = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      timers.forEach(window.clearTimeout);
      window.removeEventListener("resize", resize);
    };
  }, [play]);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[2] h-full w-full" />;
}

interface BirthdayCelebrationProps {
  open: boolean;
  onClose: () => void;
  /** Nombre completo del deportista; se saluda por el primer nombre. */
  fullName: string;
  /** Edad que cumple hoy (null si no se conoce la fecha de nacimiento). */
  age: number | null;
}

/** Celebración de cumpleaños a pantalla completa para el Portal Familia. */
export function BirthdayCelebration({ open, onClose, fullName, age }: BirthdayCelebrationProps) {
  const reduceMotion = !!useReducedMotion();
  const [play, setPlay] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const firstName = fullName.trim().split(/\s+/)[0] || "campeón";

  // Foco inicial, Esc para cerrar, foco atrapado en el diálogo, scroll bloqueado y foco restaurado al cerrar.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>("button:not([disabled])"));
        if (items.length === 0) return;
        const first = items[0];
        const lastItem = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          lastItem.focus();
        } else if (!e.shiftKey && document.activeElement === lastItem) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, onClose]);

  const replay = useCallback(() => setPlay((n) => n + 1), []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="birthday"
          className="fixed inset-0 z-[100] flex items-center justify-center"
          style={{
            paddingTop: "max(1rem, env(safe-area-inset-top))",
            paddingBottom: "max(1rem, env(safe-area-inset-bottom))",
            paddingLeft: "max(1rem, env(safe-area-inset-left))",
            paddingRight: "max(1rem, env(safe-area-inset-right))",
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.25 }}
        >
          {/* Fondo */}
          <div
            className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,hsl(139_100%_46%/0.22),transparent_60%),rgba(2,8,4,0.82)] backdrop-blur-sm"
            onClick={onClose}
            aria-hidden="true"
          />

          {!reduceMotion && <ConfettiCanvas play={play} />}

          {/* Tarjeta */}
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="birthday-title"
            aria-describedby="birthday-message"
            className={cn(
              "relative z-[1] w-full max-w-[22rem] max-h-full overflow-y-auto overscroll-contain",
              "rounded-3xl border border-primary/30 bg-gradient-to-b from-[hsl(139_45%_11%)] via-card to-card",
              "shadow-[0_0_0_1px_hsl(45_100%_65%/0.12),0_30px_80px_-20px_hsl(139_100%_46%/0.45)]",
            )}
            initial={reduceMotion ? false : { opacity: 0, scale: 0.8, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.92, y: 16, transition: { duration: 0.2 } }}
            transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 20, delay: 0.1 }}
          >
            {/* Brillo superior */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-32 rounded-t-3xl bg-[radial-gradient(ellipse_at_top,hsl(45_100%_60%/0.18),transparent_70%)]" />

            <div className="relative px-5 pb-5 pt-6 text-center sm:px-7 sm:pt-7">
              {/* Escudo del club */}
              <div className="mx-auto mb-3 flex w-fit items-center gap-2 rounded-full border border-primary/25 bg-background/60 py-1 pl-1 pr-3">
                <img src={APP_ICON} alt="" className="h-6 w-6 rounded-full object-contain" />
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">{CLUB_NAME}</span>
              </div>

              {/* Icono animado */}
              <div className="relative mx-auto mb-4 h-24 w-24">
                <motion.div
                  className="absolute inset-0 rounded-full border-2 border-dashed border-[#FFD34D]/60"
                  animate={reduceMotion ? undefined : { rotate: 360 }}
                  transition={{ duration: 14, repeat: Infinity, ease: "linear" }}
                />
                <div className="absolute inset-2 rounded-full bg-gradient-to-br from-primary to-[hsl(139_100%_30%)] shadow-[0_0_40px_hsl(139_100%_46%/0.55)]" />
                <motion.div
                  className="absolute inset-0 flex items-center justify-center text-primary-foreground"
                  animate={reduceMotion ? undefined : { y: [0, -6, 0], rotate: [0, -6, 6, 0] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                >
                  <Cake className="h-11 w-11" strokeWidth={2.2} />
                </motion.div>
                <motion.span
                  className="absolute -right-1 -top-1 text-[#FFD34D]"
                  animate={reduceMotion ? undefined : { scale: [1, 1.3, 1], opacity: [0.7, 1, 0.7] }}
                  transition={{ duration: 1.4, repeat: Infinity }}
                >
                  <Sparkles className="h-6 w-6" />
                </motion.span>
                <motion.span
                  className="absolute -bottom-1 -left-2 text-primary"
                  animate={reduceMotion ? undefined : { rotate: [0, -15, 0] }}
                  transition={{ duration: 1.6, repeat: Infinity }}
                >
                  <PartyPopper className="h-6 w-6" />
                </motion.span>
              </div>

              <h2 id="birthday-title" className="font-display text-[1.7rem] font-extrabold leading-tight sm:text-3xl">
                <span className="block text-base font-semibold text-muted-foreground">¡Feliz cumpleaños,</span>
                <span className="bg-gradient-to-r from-[#FFE89A] via-[#FFD34D] to-primary bg-clip-text text-transparent break-words">
                  {firstName}!
                </span>
              </h2>

              {age !== null && age > 0 && (
                <div className="mx-auto mt-3 flex w-fit items-center gap-2 rounded-full border border-[#FFD34D]/40 bg-[#FFD34D]/10 px-4 py-1.5">
                  <span className="text-sm font-semibold text-[#FFE89A]">¡Hoy cumples</span>
                  <span className="font-display text-2xl font-extrabold leading-none text-[#FFD34D]">{age}</span>
                  <span className="text-sm font-semibold text-[#FFE89A]">años!</span>
                </div>
              )}

              <p id="birthday-message" className="mt-4 text-sm leading-relaxed text-foreground/85">
                Hoy la cancha es toda tuya. Gracias por tu esfuerzo en cada entrenamiento, por tu alegría y por
                ponerte la camiseta con el corazón. Que este nuevo año venga lleno de goles, aprendizajes y sueños
                cumplidos. ¡Estamos muy orgullosos de ti!
              </p>
              <p className="mt-3 text-sm font-semibold text-primary">— Todo el equipo de {CLUB_NAME} 💚</p>

              <div className="mt-5 flex flex-col gap-2">
                <Button ref={closeRef} onClick={onClose} className="h-11 w-full text-base font-bold">
                  ¡Gracias!
                </Button>
                {!reduceMotion && (
                  <Button variant="ghost" onClick={replay} className="h-10 w-full gap-2 text-muted-foreground hover:text-foreground">
                    <PartyPopper className="h-4 w-4" />
                    Celebrar otra vez
                  </Button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

interface BirthdayChipProps {
  onClick: () => void;
  className?: string;
}

/** Chip festivo para la tarjeta del deportista: reabre la celebración. */
export function BirthdayChip({ onClick, className }: BirthdayChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-[#FFD34D]/50 bg-gradient-to-r from-[#FFD34D]/20 to-primary/20",
        "px-3 py-1 text-xs font-bold text-[#FFE89A] shadow-[0_0_18px_hsl(45_100%_60%/0.25)] transition hover:brightness-125",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      aria-label="Ver la celebración de cumpleaños"
    >
      <span aria-hidden="true">🎂</span> ¡Feliz cumpleaños!
    </button>
  );
}
