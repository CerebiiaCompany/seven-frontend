/**
 * Utilidades PWA: detección de plataforma móvil, captura temprana de
 * `beforeinstallprompt`, registro del service worker y preferencias del
 * asistente de instalación (guardadas en localStorage).
 */

export type MobilePlatform = "ios" | "android";
export type IosBrowser = "safari" | "chrome" | "inapp" | "other";
export type AndroidBrowser = "chrome" | "samsung" | "firefox" | "inapp" | "other";

export interface DeviceInfo {
  platform: MobilePlatform;
  iosBrowser: IosBrowser | null;
  androidBrowser: AndroidBrowser | null;
  /** Versión mayor.menor de iOS (p. ej. 17.4), o null si no aplica / no se pudo leer. */
  iosVersion: number | null;
  /** iPad (incluye iPadOS que se reporta como Macintosh). */
  isIpad: boolean;
}

// ---------------------------------------------------------------------------
// Detección (funciones puras: reciben el UA para poder probarlas con cualquier string)
// ---------------------------------------------------------------------------

const IN_APP_RE = /FBAN|FBAV|FB_IAB|Instagram|Line\/|LinkedInApp|Twitter|TikTok|musical_ly|Bytedance|Snapchat|Pinterest|WhatsApp|GSA\//i;

export function detectMobilePlatform(ua: string, maxTouchPoints = 0): MobilePlatform | null {
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  // iPadOS 13+ se reporta como "Macintosh"; lo delata la pantalla táctil.
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) return "ios";
  if (/Android/i.test(ua)) return "android";
  return null;
}

export function detectIosVersion(ua: string): number | null {
  const match = ua.match(/OS (\d+)[_.](\d+)/i) ?? ua.match(/Version\/(\d+)\.(\d+)/i);
  if (!match) return null;
  return Number(`${match[1]}.${match[2]}`);
}

export function detectIosBrowser(ua: string): IosBrowser {
  if (IN_APP_RE.test(ua)) return "inapp";
  if (/CriOS/i.test(ua)) return "chrome";
  if (/FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|Brave/i.test(ua)) return "other";
  // Safari real incluye "Version/x Safari/y"; los webviews embebidos no.
  if (/Safari\//i.test(ua) && /Version\//i.test(ua)) return "safari";
  return "inapp";
}

export function detectAndroidBrowser(ua: string): AndroidBrowser {
  if (IN_APP_RE.test(ua) || /; wv\)/i.test(ua)) return "inapp";
  if (/SamsungBrowser/i.test(ua)) return "samsung";
  if (/Firefox/i.test(ua)) return "firefox";
  if (/EdgA|OPR|Opera|YaBrowser|UCBrowser|MiuiBrowser|HuaweiBrowser/i.test(ua)) return "other";
  if (/Chrome\//i.test(ua)) return "chrome";
  return "other";
}

export function getDeviceInfo(ua: string, maxTouchPoints = 0): DeviceInfo | null {
  const platform = detectMobilePlatform(ua, maxTouchPoints);
  if (!platform) return null;
  return {
    platform,
    iosBrowser: platform === "ios" ? detectIosBrowser(ua) : null,
    androidBrowser: platform === "android" ? detectAndroidBrowser(ua) : null,
    iosVersion: platform === "ios" ? detectIosVersion(ua) : null,
    isIpad: platform === "ios" && (/iPad/i.test(ua) || /Macintosh/i.test(ua)),
  };
}

/** Solo en desarrollo: `?pwa=ios|ios-chrome|ios-inapp|android|android-samsung|android-inapp` fuerza el asistente. */
function devOverride(): DeviceInfo | null {
  if (!import.meta.env.DEV) return null;
  const value = new URLSearchParams(window.location.search).get("pwa");
  if (!value) return null;
  const [platform, browser] = value.split("-");
  if (platform === "ios") {
    return { platform: "ios", iosBrowser: (browser as IosBrowser) || "safari", androidBrowser: null, iosVersion: 18.0, isIpad: false };
  }
  if (platform === "android") {
    return { platform: "android", iosBrowser: null, androidBrowser: (browser as AndroidBrowser) || "chrome", iosVersion: null, isIpad: false };
  }
  return null;
}

export function isDevForced(): boolean {
  return devOverride() !== null;
}

/** Dispositivo móvil real (UA de iOS/Android + pantalla táctil). Null en escritorio. */
export function getCurrentDevice(): DeviceInfo | null {
  if (typeof window === "undefined" || typeof navigator === "undefined") return null;
  const forced = devOverride();
  if (forced) return forced;
  const touchPoints = navigator.maxTouchPoints ?? 0;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  if (touchPoints < 1 && !coarse) return null;
  return getDeviceInfo(navigator.userAgent, touchPoints);
}

export function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    ["standalone", "fullscreen", "minimal-ui"].some((mode) => window.matchMedia?.(`(display-mode: ${mode})`).matches) ||
    document.referrer.startsWith("android-app://")
  );
}

// ---------------------------------------------------------------------------
// Preferencias del asistente
// ---------------------------------------------------------------------------

const STORAGE_KEY = "sf_pwa_install";
export const SNOOZE_DAYS = 7;

type StoredPref = { state: "snoozed"; until: number } | { state: "never" } | { state: "installed" };

function readPref(): StoredPref | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredPref) : null;
  } catch {
    return null;
  }
}

function writePref(pref: StoredPref | null) {
  try {
    if (pref) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pref));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* almacenamiento no disponible (modo privado, etc.) */
  }
}

export function isWizardSuppressed(now = Date.now()): boolean {
  const pref = readPref();
  if (!pref) return false;
  if (pref.state === "snoozed") return pref.until > now;
  return true;
}

export const snoozeWizard = (days = SNOOZE_DAYS) =>
  writePref({ state: "snoozed", until: Date.now() + days * 24 * 60 * 60 * 1000 });
export const neverShowWizard = () => writePref({ state: "never" });
export const markInstalled = () => writePref({ state: "installed" });
export const resetWizardPref = () => writePref(null);

// ---------------------------------------------------------------------------
// beforeinstallprompt (Android / Chromium). Se captura antes de montar React,
// porque el navegador puede dispararlo muy pronto.
// ---------------------------------------------------------------------------

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function getDeferredPrompt() {
  return deferredPrompt;
}

export function clearDeferredPrompt() {
  deferredPrompt = null;
  notify();
}

export function subscribeInstallPrompt(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let initialized = false;

export function initPwa() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // usamos nuestro propio asistente en vez del mini-infobar
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    markInstalled();
    notify();
  });

  // Service worker solo en producción: en desarrollo interferiría con el HMR de Vite.
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    });
  }
}
