/** Observación compartida, tal como la recibe el deportista. */
export interface SharedObservation {
  id: string;
  text: string;
  kind: ObservationKind;
  observed_on: string;
  author_name: string | null;
}

/** Observación con los datos internos del cuerpo técnico. */
export interface Observation extends SharedObservation {
  shared_with_player: boolean;
  can_edit: boolean;
}

export const OBSERVATION_KINDS = [
  { value: "tecnica", label: "Técnica" },
  { value: "tactica", label: "Táctica" },
  { value: "fisica", label: "Física" },
  { value: "actitud", label: "Actitud" },
  { value: "general", label: "General" },
] as const;

export type ObservationKind = (typeof OBSERVATION_KINDS)[number]["value"];

/** Igual que `OBSERVATION_MAX_LENGTH` en el backend. */
export const OBSERVATION_MAX_LENGTH = 1000;

export const observationKindLabel = (kind: string) => OBSERVATION_KINDS.find((k) => k.value === kind)?.label ?? kind;

/** "2026-12-24" sin hora: se arma en hora local para que no se corra un día. */
export const formatObservationDate = (day: string) => {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
};

/** Hoy en Colombia, que es la fecha que valida el backend. */
export const todayInBogota = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
