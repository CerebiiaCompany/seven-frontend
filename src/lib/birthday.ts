/**
 * Cumpleaños del deportista (Portal Familia).
 *
 * El "día de hoy" se calcula siempre en la zona horaria del club
 * (America/Bogota), no en la del dispositivo: así la celebración empieza y
 * termina a la medianoche de Colombia aunque el teléfono esté en otro huso.
 */

export const CLUB_TIME_ZONE = "America/Bogota";

export interface CalendarDate {
  year: number;
  /** 1-12 */
  month: number;
  /** 1-31 */
  day: number;
}

/** Fecha de calendario de `now` en la zona horaria indicada. */
export function calendarDateIn(now: Date, timeZone: string = CLUB_TIME_ZONE): CalendarDate {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** "2012-05-20" (o un ISO con hora) → fecha de calendario. Null si no es válida. */
export function parseBirthDate(value: string | null | undefined): CalendarDate | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** ¿`today` es el cumpleaños? Los nacidos el 29 de febrero celebran el 28 en años no bisiestos. */
export function isBirthdayOn(birth: CalendarDate, today: CalendarDate): boolean {
  if (birth.month === 2 && birth.day === 29 && !isLeapYear(today.year)) {
    return today.month === 2 && today.day === 28;
  }
  return birth.month === today.month && birth.day === today.day;
}

/** Edad que se cumple en el año de `today`. */
export function turningAge(birth: CalendarDate, today: CalendarDate): number {
  return today.year - birth.year;
}

/** Clave estable del día ("2026-12-02") para recordar que ya se mostró la celebración. */
export function dateKey(date: CalendarDate): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.year}-${pad(date.month)}-${pad(date.day)}`;
}

/** Solo en desarrollo: `?birthday=1` simula que hoy es el cumpleaños (como `?pwa=` en lib/pwa.ts). */
export function isBirthdayDevForced(): boolean {
  if (!import.meta.env.DEV || typeof window === "undefined") return false;
  const value = new URLSearchParams(window.location.search).get("birthday");
  return value === "1" || value === "true";
}

const SEEN_KEY = "sf_birthday_seen";

/** ¿Ya se mostró automáticamente la celebración hoy? */
export function wasCelebrationSeen(key: string): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === key;
  } catch {
    return false;
  }
}

export function markCelebrationSeen(key: string): void {
  try {
    window.localStorage.setItem(SEEN_KEY, key);
  } catch {
    // almacenamiento bloqueado (modo privado): se volverá a mostrar, sin más.
  }
}

export interface BirthdayInfo {
  isBirthday: boolean;
  age: number | null;
  /** Clave del día de hoy en Bogotá. */
  todayKey: string;
}

/** Resuelve si hoy es el cumpleaños del deportista (con la simulación de desarrollo). */
export function getBirthdayInfo(birthDate: string | null | undefined, now: Date = new Date()): BirthdayInfo {
  const today = calendarDateIn(now);
  const birth = parseBirthDate(birthDate);
  const todayKey = dateKey(today);
  if (isBirthdayDevForced()) {
    return { isBirthday: true, age: birth ? Math.max(turningAge(birth, today), 1) : null, todayKey };
  }
  if (!birth) return { isBirthday: false, age: null, todayKey };
  const isBirthday = isBirthdayOn(birth, today);
  return { isBirthday, age: isBirthday ? turningAge(birth, today) : null, todayKey };
}
