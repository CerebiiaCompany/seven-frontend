import { isAxiosError } from "axios";

/**
 * Mensaje legible que envía el backend (`{error: {message, details}}`), o
 * `fallback` si no hay uno. Cada detalle puede ser una lista o un texto suelto.
 */
export const apiErrorMessage = (error: unknown, fallback: string): string => {
  if (!isAxiosError(error)) return fallback;
  const body = error.response?.data?.error;
  const first = Object.values(body?.details ?? {})[0];
  const detail = Array.isArray(first) ? first[0] : first;
  const message = typeof detail === "string" ? detail : body?.message;
  // Un detalle anidado llega como texto de Python ("{'score': [...]}"): no es legible.
  if (typeof message !== "string" || !message || message.startsWith("{")) return fallback;
  return message.charAt(0).toUpperCase() + message.slice(1);
};
