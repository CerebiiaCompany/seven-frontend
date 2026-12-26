import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Home,
  Menu,
  MoreHorizontal,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  Sparkles,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import {
  clearDeferredPrompt,
  getCurrentDevice,
  getDeferredPrompt,
  isDevForced,
  isRunningStandalone,
  isWizardSuppressed,
  markInstalled,
  neverShowWizard,
  snoozeWizard,
  subscribeInstallPrompt,
  type DeviceInfo,
} from "@/lib/pwa";

const APP_NAME = "Seven Soccer";
const SHOW_DELAY_MS = 1200;

type Step = {
  key: string;
  title: string;
  description: string;
  body: ReactNode;
  /** Botón principal; por defecto "Siguiente". */
  primary?: { label: string; icon?: ReactNode; onClick: () => void | Promise<void> };
};

// ---------------------------------------------------------------------------
// Piezas visuales (imitan los botones reales del navegador)
// ---------------------------------------------------------------------------

function Highlight({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <span
      className={cn(
        "relative inline-flex items-center justify-center rounded-lg bg-primary/15 text-primary ring-2 ring-primary shadow-[0_0_18px_hsl(var(--primary)/0.45)]",
        className,
      )}
      aria-label={label}
    >
      <span className="absolute inset-0 rounded-lg ring-2 ring-primary/60 motion-safe:animate-ping" aria-hidden="true" />
      {children}
    </span>
  );
}

function MockScreen({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn("mx-auto w-full max-w-[300px] overflow-hidden rounded-2xl border border-border bg-background/80 shadow-inner", className)}
      aria-hidden="true"
    >
      {children}
    </div>
  );
}

function FakeContent() {
  return (
    <div className="space-y-2 px-4 py-3">
      <div className="h-2.5 w-2/3 rounded-full bg-muted" />
      <div className="h-2.5 w-full rounded-full bg-muted/70" />
      <div className="h-2.5 w-5/6 rounded-full bg-muted/70" />
    </div>
  );
}

function MenuRow({ icon, label, active, trailing }: { icon: ReactNode; label: string; active?: boolean; trailing?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 px-4 py-2.5 text-sm",
        active ? "bg-primary/15 font-semibold text-primary ring-2 ring-inset ring-primary" : "text-muted-foreground",
      )}
    >
      {!trailing && <span className="shrink-0">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing && <span className="shrink-0">{icon}</span>}
    </div>
  );
}

function AppIconTile({ highlighted }: { highlighted?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span
        className={cn(
          "flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl bg-[#050605]",
          highlighted && "ring-2 ring-primary shadow-[0_0_18px_hsl(var(--primary)/0.5)]",
        )}
      >
        <img src="/icon.png" alt="" className="h-10 w-10 object-contain" />
      </span>
      <span className={cn("text-[10px]", highlighted ? "font-semibold text-foreground" : "text-muted-foreground")}>{APP_NAME}</span>
    </div>
  );
}

function HomeScreenMock() {
  return (
    <MockScreen className="p-4">
      <div className="grid grid-cols-4 gap-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="flex flex-col items-center gap-1">
            <span className="h-12 w-12 rounded-xl bg-muted" />
            <span className="h-1.5 w-8 rounded-full bg-muted/70" />
          </div>
        ))}
        <AppIconTile highlighted />
      </div>
    </MockScreen>
  );
}

function StepList({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-3">
      {items.map((item, index) => (
        <li key={index} className="flex gap-3 text-sm leading-relaxed text-foreground">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
            {index + 1}
          </span>
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ol>
  );
}

function InlineKey({ children }: { children: ReactNode }) {
  return (
    <span className="mx-0.5 inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-border bg-secondary px-1.5 py-0.5 align-middle text-xs font-semibold text-foreground">
      {children}
    </span>
  );
}

async function copyCurrentLink() {
  const url = window.location.origin + "/";
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Enlace copiado", { description: url });
  } catch {
    toast.message("Copia este enlace", { description: url });
  }
}

function CopyLinkButton() {
  return (
    <Button type="button" variant="outline" className="h-11 w-full gap-2" onClick={copyCurrentLink}>
      <Copy className="h-4 w-4" /> Copiar enlace
    </Button>
  );
}

function WelcomeBody() {
  const benefits = [
    { icon: <Smartphone className="h-5 w-5" />, text: "Ábrela como una app, directo desde tu pantalla de inicio." },
    { icon: <Sparkles className="h-5 w-5" />, text: "Pantalla completa, sin las barras del navegador." },
    { icon: <Zap className="h-5 w-5" />, text: "Carga rápido y casi no ocupa espacio en tu teléfono." },
  ];
  return (
    <ul className="space-y-3">
      {benefits.map((benefit) => (
        <li key={benefit.text} className="flex items-center gap-3 rounded-lg border border-border bg-secondary/50 p-3 text-sm text-foreground">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">{benefit.icon}</span>
          <span className="min-w-0">{benefit.text}</span>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Pasos por plataforma
// ---------------------------------------------------------------------------

function iosSteps(device: DeviceInfo, finish: () => void, postpone: () => void): Step[] {
  const welcome: Step = {
    key: "welcome",
    title: `Instala ${APP_NAME} en tu ${device.isIpad ? "iPad" : "iPhone"}`,
    description: "En menos de un minuto tendrás la app en tu pantalla de inicio.",
    body: <WelcomeBody />,
  };

  const chromeCanInstall = device.iosBrowser === "chrome" && (device.iosVersion ?? 0) >= 16.4;

  if (device.iosBrowser !== "safari" && !chromeCanInstall) {
    const inApp = device.iosBrowser === "inapp";
    return [
      welcome,
      {
        key: "open-safari",
        title: "Abre esta página en Safari",
        description: inApp
          ? "Estás dentro de otra app (Instagram, Facebook, WhatsApp…). Desde aquí no se puede instalar."
          : "En iPhone la instalación funciona desde Safari.",
        body: (
          <div className="space-y-4">
            <MockScreen>
              <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                <span className="text-xs text-muted-foreground">app.sevensoccer.co</span>
                <Highlight className="h-8 w-8">
                  <MoreHorizontal className="h-4 w-4" />
                </Highlight>
              </div>
              <MenuRow icon={<Compass className="h-4 w-4" />} label="Abrir en Safari" active />
              <MenuRow icon={<Copy className="h-4 w-4" />} label="Copiar enlace" />
            </MockScreen>
            <StepList
              items={[
                <>
                  Toca el menú <InlineKey><MoreHorizontal className="h-3.5 w-3.5" /></InlineKey> o <InlineKey><ExternalLink className="h-3.5 w-3.5" /></InlineKey> y elige{" "}
                  <strong>“Abrir en Safari”</strong> (o “Abrir en el navegador”).
                </>,
                <>Si no aparece, copia el enlace y pégalo en <strong>Safari</strong>.</>,
                <>Allí verás de nuevo esta guía para terminar la instalación.</>,
              ]}
            />
            <CopyLinkButton />
          </div>
        ),
        primary: { label: "Entendido", icon: <Check className="h-4 w-4" />, onClick: postpone },
      },
    ];
  }

  const isChrome = device.iosBrowser === "chrome";
  const modernSafari = (device.iosVersion ?? 0) >= 26;

  return [
    welcome,
    {
      key: "share",
      title: "Toca el botón Compartir",
      description: isChrome
        ? "Está junto a la barra de direcciones, arriba a la derecha."
        : "Lo encuentras en la barra de Safari (abajo; en iPad, arriba).",
      body: (
        <div className="space-y-4">
          {isChrome ? (
            <MockScreen>
              <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
                <span className="min-w-0 flex-1 truncate rounded-full bg-muted px-3 py-1.5 text-xs text-muted-foreground">app.sevensoccer.co</span>
                <Highlight className="h-8 w-8" label="Compartir">
                  <Share className="h-4 w-4" />
                </Highlight>
              </div>
              <FakeContent />
            </MockScreen>
          ) : (
            <MockScreen>
              <FakeContent />
              <div className="mx-3 mb-2 rounded-full bg-muted px-3 py-1.5 text-center text-xs text-muted-foreground">app.sevensoccer.co</div>
              <div className="flex items-center justify-around border-t border-border px-2 py-2 text-muted-foreground">
                <ChevronLeft className="h-5 w-5" />
                <ChevronRight className="h-5 w-5" />
                <Highlight className="h-9 w-9" label="Compartir">
                  <Share className="h-5 w-5" />
                </Highlight>
                <BookOpen className="h-5 w-5" />
                <Copy className="h-5 w-5" />
              </div>
            </MockScreen>
          )}
          <p className="text-sm leading-relaxed text-muted-foreground">
            Es el ícono <InlineKey><Share className="h-3.5 w-3.5" /> Compartir</InlineKey> (un cuadrado con una flecha hacia arriba).
            {!isChrome && (
              <>
                {" "}
                {modernSafari ? "En iOS 26 " : "Si no lo ves, "}toca primero <InlineKey><MoreHorizontal className="h-3.5 w-3.5" /></InlineKey> en la barra
                y luego <strong>Compartir</strong>.
              </>
            )}
          </p>
        </div>
      ),
    },
    {
      key: "add-home",
      title: "Toca “Agregar a inicio”",
      description: "Desliza hacia arriba en el menú hasta encontrar la opción.",
      body: (
        <div className="space-y-4">
          <MockScreen>
            <div className="border-b border-border px-4 py-2.5 text-center text-xs font-semibold text-foreground">Compartir</div>
            <MenuRow icon={<Copy className="h-4 w-4" />} label="Copiar" trailing />
            <MenuRow icon={<BookOpen className="h-4 w-4" />} label="Agregar a favoritos" trailing />
            <MenuRow icon={<PlusSquare className="h-4 w-4" />} label="Agregar a inicio" active trailing />
          </MockScreen>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Busca <InlineKey><PlusSquare className="h-3.5 w-3.5" /> Agregar a inicio</InlineKey> (en algunas versiones dice “Agregar a pantalla de
            inicio”).
          </p>
        </div>
      ),
    },
    {
      key: "confirm",
      title: "Toca “Agregar”",
      description: "Está arriba a la derecha. Puedes dejar el nombre tal como aparece.",
      body: (
        <div className="space-y-4">
          <MockScreen>
            <div className="flex items-center justify-between border-b border-border px-3 py-2.5 text-xs">
              <span className="text-muted-foreground">Cancelar</span>
              <span className="font-semibold text-foreground">Agregar a inicio</span>
              <Highlight className="px-2.5 py-1 text-xs font-bold">Agregar</Highlight>
            </div>
            <div className="flex items-center gap-3 px-4 py-4">
              <AppIconTile />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="truncate rounded-md border border-border px-2 py-1 text-xs text-foreground">{APP_NAME}</div>
                <div className="truncate text-[11px] text-muted-foreground">app.sevensoccer.co</div>
              </div>
            </div>
          </MockScreen>
          {modernSafari && !isChrome && (
            <p className="text-sm leading-relaxed text-muted-foreground">
              Si ves la opción <strong>“Abrir como app web”</strong>, déjala activada.
            </p>
          )}
        </div>
      ),
    },
    {
      key: "done",
      title: "¡Listo!",
      description: `Abre ${APP_NAME} desde el nuevo ícono en tu pantalla de inicio.`,
      body: <HomeScreenMock />,
      primary: { label: "Terminar", icon: <Check className="h-4 w-4" />, onClick: finish },
    },
  ];
}

function androidManualInstructions(device: DeviceInfo) {
  switch (device.androidBrowser) {
    case "samsung":
      return {
        menuIcon: <Menu className="h-4 w-4" />,
        items: [
          <>Toca el menú <InlineKey><Menu className="h-3.5 w-3.5" /></InlineKey> en la barra inferior.</>,
          <>Elige <strong>“Agregar página a”</strong> y luego <strong>“Pantalla de inicio”</strong> (o toca el ícono <InlineKey><Download className="h-3.5 w-3.5" /></InlineKey> de la barra de direcciones, si aparece).</>,
          <>Confirma con <strong>“Agregar”</strong>.</>,
        ],
        rows: ["Agregar página a", "Pantalla de inicio"],
      };
    case "firefox":
      return {
        menuIcon: <MoreVertical className="h-4 w-4" />,
        items: [
          <>Toca el menú <InlineKey><MoreVertical className="h-3.5 w-3.5" /></InlineKey>.</>,
          <>Elige <strong>“Instalar”</strong> o <strong>“Agregar a pantalla de inicio”</strong>.</>,
          <>Confirma con <strong>“Agregar”</strong>.</>,
        ],
        rows: ["Nueva pestaña", "Instalar"],
      };
    default:
      return {
        menuIcon: <MoreVertical className="h-4 w-4" />,
        items: [
          <>Toca el menú <InlineKey><MoreVertical className="h-3.5 w-3.5" /></InlineKey> arriba a la derecha.</>,
          <>Elige <strong>“Instalar aplicación”</strong> o <strong>“Agregar a la pantalla principal”</strong>.</>,
          <>Confirma con <strong>“Instalar”</strong>.</>,
        ],
        rows: ["Nueva pestaña", "Instalar aplicación"],
      };
  }
}

function AndroidMenuMock({ device }: { device: DeviceInfo }) {
  const { menuIcon, rows } = androidManualInstructions(device);
  const bottomMenu = device.androidBrowser === "samsung";
  const bar = (
    <div className={cn("flex items-center gap-2 px-3 py-2.5", bottomMenu ? "border-t border-border" : "border-b border-border")}>
      <span className="min-w-0 flex-1 truncate rounded-full bg-muted px-3 py-1.5 text-xs text-muted-foreground">app.sevensoccer.co</span>
      <Highlight className="h-8 w-8" label="Menú">
        {menuIcon}
      </Highlight>
    </div>
  );
  return (
    <MockScreen>
      {!bottomMenu && bar}
      <MenuRow icon={<PlusSquare className="h-4 w-4" />} label={rows[0]} />
      <MenuRow icon={<Download className="h-4 w-4" />} label={rows[1]} active />
      {bottomMenu && bar}
    </MockScreen>
  );
}

function androidSteps(
  device: DeviceInfo,
  options: { canPrompt: boolean; promptDismissed: boolean; install: () => Promise<void>; finish: () => void; confirmInstalled: () => void },
): Step[] {
  const welcome: Step = {
    key: "welcome",
    title: `Instala ${APP_NAME} en tu Android`,
    description: "En menos de un minuto tendrás la app en tu pantalla de inicio.",
    body: <WelcomeBody />,
  };

  if (device.androidBrowser === "inapp") {
    return [
      welcome,
      {
        key: "open-browser",
        title: "Abre esta página en Chrome",
        description: "Estás dentro de otra app (Instagram, Facebook, WhatsApp…). Desde aquí no se puede instalar.",
        body: (
          <div className="space-y-4">
            <MockScreen>
              <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                <span className="text-xs text-muted-foreground">app.sevensoccer.co</span>
                <Highlight className="h-8 w-8">
                  <MoreVertical className="h-4 w-4" />
                </Highlight>
              </div>
              <MenuRow icon={<Compass className="h-4 w-4" />} label="Abrir en Chrome" active />
              <MenuRow icon={<Copy className="h-4 w-4" />} label="Copiar enlace" />
            </MockScreen>
            <StepList
              items={[
                <>Toca el menú <InlineKey><MoreVertical className="h-3.5 w-3.5" /></InlineKey> o <InlineKey><MoreHorizontal className="h-3.5 w-3.5" /></InlineKey> y elige <strong>“Abrir en Chrome”</strong> (o “Abrir en el navegador”).</>,
                <>Si no aparece, copia el enlace y pégalo en <strong>Chrome</strong>.</>,
                <>Allí verás de nuevo esta guía para terminar la instalación.</>,
              ]}
            />
            <CopyLinkButton />
          </div>
        ),
        primary: { label: "Entendido", icon: <Check className="h-4 w-4" />, onClick: options.finish },
      },
    ];
  }

  const manual = androidManualInstructions(device);
  const installStep: Step =
    options.canPrompt && !options.promptDismissed
      ? {
          key: "install",
          title: "Instala la app",
          description: "Toca “Instalar ahora” y confirma en la ventana que abrirá tu teléfono.",
          body: (
            <div className="space-y-4">
              <MockScreen className="p-4">
                <div className="flex items-center gap-3">
                  <AppIconTile />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">¿Instalar app?</p>
                    <p className="truncate text-xs text-muted-foreground">{APP_NAME} · app.sevensoccer.co</p>
                  </div>
                </div>
                <div className="mt-4 flex justify-end gap-2 text-xs font-semibold">
                  <span className="px-2.5 py-1 text-muted-foreground">Cancelar</span>
                  <Highlight className="px-3 py-1">Instalar</Highlight>
                </div>
              </MockScreen>
              <p className="text-sm leading-relaxed text-muted-foreground">No necesitas Play Store: se instala directo desde el navegador.</p>
            </div>
          ),
          primary: { label: "Instalar ahora", icon: <Download className="h-4 w-4" />, onClick: options.install },
        }
      : {
          key: "install-manual",
          title: options.promptDismissed ? "Puedes instalarla desde el menú" : "Instala desde el menú del navegador",
          description: options.promptDismissed
            ? "Cancelaste la instalación. Si cambias de opinión, sigue estos pasos."
            : "Sigue estos pasos en tu navegador:",
          body: (
            <div className="space-y-4">
              <AndroidMenuMock device={device} />
              <StepList items={manual.items} />
            </div>
          ),
          primary: { label: "Ya la instalé", icon: <Check className="h-4 w-4" />, onClick: options.confirmInstalled },
        };

  return [
    welcome,
    installStep,
    {
      key: "done",
      title: "¡Listo!",
      description: `Abre ${APP_NAME} desde el nuevo ícono en tu pantalla de inicio o en el cajón de apps.`,
      body: <HomeScreenMock />,
      primary: { label: "Terminar", icon: <Check className="h-4 w-4" />, onClick: options.finish },
    },
  ];
}

// ---------------------------------------------------------------------------
// Componente principal
// ---------------------------------------------------------------------------

export function PwaInstallWizard() {
  const [device] = useState<DeviceInfo | null>(() => getCurrentDevice());
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const deferredPrompt = useSyncExternalStore(subscribeInstallPrompt, getDeferredPrompt, () => null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (!device || isRunningStandalone()) return;
    if (isWizardSuppressed() && !isDevForced()) return;
    const timer = window.setTimeout(() => setOpen(true), SHOW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [device]);

  // Las ventanas que se cierran solas (arrastrar, tocar fuera, Escape) cuentan como "Ahora no".
  const closeWith = useCallback((persist: () => void) => {
    persist();
    setOpen(false);
  }, []);

  const finishInstalled = useCallback(() => closeWith(markInstalled), [closeWith]);
  const finishNever = useCallback(() => closeWith(neverShowWizard), [closeWith]);
  const finishSnooze = useCallback(() => closeWith(() => snoozeWizard()), [closeWith]);

  const steps = useMemo<Step[]>(() => {
    if (!device) return [];
    if (device.platform === "ios") {
      // iOS no avisa si se instaló: al terminar la guía no se vuelve a mostrar; si
      // solo debía abrir Safari, se pospone (en Safari se mostrará de nuevo).
      return iosSteps(device, finishNever, finishSnooze);
    }
    return androidSteps(device, {
      canPrompt: Boolean(deferredPrompt),
      promptDismissed,
      finish: device.androidBrowser === "inapp" ? finishSnooze : finishInstalled,
      confirmInstalled: () => setIndex((current) => current + 1),
      install: async () => {
        const promptEvent = getDeferredPrompt();
        if (!promptEvent) return;
        setInstalling(true);
        try {
          await promptEvent.prompt();
          const choice = await promptEvent.userChoice;
          clearDeferredPrompt(); // el evento solo se puede usar una vez
          if (choice.outcome === "accepted") {
            markInstalled();
            setIndex((current) => current + 1);
          } else {
            setPromptDismissed(true);
          }
        } catch {
          clearDeferredPrompt();
          setPromptDismissed(true);
        } finally {
          setInstalling(false);
        }
      },
    });
  }, [device, deferredPrompt, promptDismissed, finishInstalled, finishNever, finishSnooze]);

  // Si se instala por otra vía (p. ej. el menú del navegador) mientras está abierto, saltar a "Listo".
  useEffect(() => {
    if (!open) return;
    const onInstalled = () => {
      const doneIndex = steps.findIndex((step) => step.key === "done");
      if (doneIndex >= 0) setIndex(doneIndex);
    };
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, [open, steps]);

  // Mover el foco al título en cada cambio de paso (lectores de pantalla / teclado).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [index]);

  if (!device || steps.length === 0) return null;

  const safeIndex = Math.min(index, steps.length - 1);
  const step = steps[safeIndex];
  const isFirst = safeIndex === 0;
  const primary = step.primary ?? { label: "Siguiente", icon: <ChevronRight className="h-4 w-4" />, onClick: () => setIndex(safeIndex + 1) };
  const showDismissLinks = step.key !== "done";

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!next) finishSnooze();
      }}
      shouldScaleBackground={false}
    >
      <DrawerContent
        className="mx-auto max-h-[92dvh] w-full max-w-md rounded-t-2xl border-primary/20 pb-[max(1rem,env(safe-area-inset-bottom))]"
        style={{ background: "var(--gradient-card-elevated)", boxShadow: "var(--shadow-elevated)" }}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#050605] ring-1 ring-primary/30">
              <img src="/icon.png" alt="" className="h-8 w-8 object-contain" />
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-display text-sm font-bold text-foreground">Soccer Future Data</p>
              <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-primary">Seven Soccer Club</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5" role="img" aria-label={`Paso ${safeIndex + 1} de ${steps.length}`}>
            {steps.map((item, dotIndex) => (
              <span
                key={item.key}
                className={cn(
                  "h-1.5 rounded-full transition-all duration-300",
                  dotIndex === safeIndex ? "w-5 bg-primary" : dotIndex < safeIndex ? "w-1.5 bg-primary/60" : "w-1.5 bg-muted",
                )}
              />
            ))}
          </div>
        </div>

        <div className="themed-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-2 pt-4" aria-live="polite">
          <div className="mb-4 flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-[0_0_24px_hsl(var(--primary)/0.28)]">
              {step.key === "done" ? <Home className="h-5 w-5" /> : <Download className="h-5 w-5" />}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Paso {safeIndex + 1} de {steps.length}
              </p>
              <DrawerTitle asChild>
                <h2 ref={headingRef} tabIndex={-1} className="font-display text-xl font-bold leading-tight text-foreground outline-none">
                  {step.title}
                </h2>
              </DrawerTitle>
            </div>
          </div>
          <DrawerDescription className="mb-4 leading-relaxed">{step.description}</DrawerDescription>
          {step.body}
        </div>

        <div className="space-y-2 px-5 pt-3">
          <div className="flex gap-2">
            {!isFirst && (
              <Button type="button" variant="outline" className="h-11 flex-1 gap-1" onClick={() => setIndex(safeIndex - 1)} disabled={installing}>
                <ChevronLeft className="h-4 w-4" /> Atrás
              </Button>
            )}
            <Button
              type="button"
              className={cn("h-11 gap-1.5 font-semibold", isFirst ? "w-full" : "flex-[2]")}
              onClick={() => void primary.onClick()}
              disabled={installing}
            >
              {installing ? "Instalando…" : primary.label}
              {!installing && primary.icon}
            </Button>
          </div>
          {showDismissLinks && (
            <div className="flex items-center justify-center gap-1 text-xs">
              <Button type="button" variant="ghost" size="sm" className="h-9 text-muted-foreground" onClick={finishSnooze}>
                Ahora no
              </Button>
              <span className="text-border" aria-hidden="true">
                •
              </span>
              <Button type="button" variant="ghost" size="sm" className="h-9 text-muted-foreground" onClick={finishNever}>
                No volver a mostrar
              </Button>
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

export default PwaInstallWizard;
