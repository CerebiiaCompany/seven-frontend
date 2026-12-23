import type { ApiPlayer, PlayerDetails } from "@/pages/Players";

// Convierte la respuesta del backend (`/players/{id}/` para el staff o
// `/players/me/` para el propio deportista) en la ficha de inscripción que
// pinta `PlayerRegistrationDetails`.
const numberOrNull = (value: string | number | null | undefined) =>
  value === null || value === undefined || value === "" ? null : String(value);

export const mapApiDetails = (r: ApiPlayer): PlayerDetails => ({
  fullName: r.full_name || "",
  email: r.email || "",
  phoneNumber: r.phone_number || "",
  photo: r.photo,
  birthDate: r.birth_date || null,
  sex: r.sex ?? "",
  documentType: r.document_type ?? "",
  documentId: r.document_id || "",
  city: r.city || "",
  address: r.address ?? "",
  weightKg: numberOrNull(r.weight_kg),
  heightCm: numberOrNull(r.height_cm),
  shirtSize: r.shirt_size ?? "",
  hasPreviousClub: r.has_previous_club ?? null,
  previousClub: r.previous_club ?? "",
  modality: r.modality ?? "",
  guardianName: r.guardian_name || "",
  guardianRelationship: r.guardian_relationship ?? "",
  guardianPhone: r.guardian_phone ?? "",
  guardianEmail: r.guardian_email ?? "",
  guardianDocumentType: r.guardian_document_type ?? "",
  guardianDocumentId: r.guardian_document_id ?? "",
  emergencyContact: r.emergency_contact ?? "",
  hasMedicalInsurance: r.has_medical_insurance ?? null,
  medicalHasIllnessOrAccident: r.medical_has_illness_or_accident ?? null,
  medicalHasRespiratoryDisease: r.medical_has_respiratory_disease ?? null,
  medicalIsHealthyAndFit: r.medical_is_healthy_and_fit ?? null,
  medicalNotes: r.medical_notes ?? "",
  status: r.status,
  category: r.category?.name ?? null,
  group: r.group?.name ?? null,
  position: r.position || "",
  reviewNote: r.review_note ?? "",
  reviewedByName: r.reviewed_by_name ?? null,
  reviewedAt: r.reviewed_at ?? null,
  createdAt: r.created_at,
});

// Etiquetas y formato de la ficha (mismos textos que el formulario de registro).
export const SEX_LABELS: Record<string, string> = { masculino: "Masculino", femenino: "Femenino" };

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  CC: "Cédula de ciudadanía",
  TI: "Tarjeta de identidad",
  CE: "Cédula de extranjería",
  PA: "Pasaporte",
  RC: "Registro civil",
  otro: "Otro",
};

export const RELATIONSHIP_LABELS: Record<string, string> = {
  madre: "Madre",
  padre: "Padre",
  abuelo: "Abuelo/a",
  tio: "Tío/a",
  hermano: "Hermano/a",
  tutor_legal: "Tutor legal",
  otro: "Otro",
};

export const MODALITY_LABELS: Record<string, string> = {
  futbol_7: "Fútbol 7",
  futbol_11: "Fútbol 11",
  futsal: "Fútbol sala / Futsal",
  otro: "Otra",
};

export const STATUS_LABELS: Record<PlayerDetails["status"], string> = {
  pending: "Pendiente",
  confirmed: "Confirmado",
  rejected: "Rechazado",
};

export const labelOf = (map: Record<string, string>, value: string) => (value ? map[value] ?? value : "");

export const yesNo = (value: boolean | null) => (value === null ? "" : value ? "Sí" : "No");

// "2010-03-15" se interpreta como fecha local (no UTC) para no correr un día.
export const formatDate = (value: string | null) => {
  if (!value) return "";
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return value;
  return new Date(y, m - 1, d).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
};

export const formatDateTime = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("es-CO", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
};

export const ageFrom = (value: string | null) => {
  if (!value) return null;
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const today = new Date();
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age -= 1;
  return Math.max(0, age);
};

export const formatMeasure = (value: string | null, unit: string) => {
  if (value === null) return "";
  const num = Number(value);
  if (Number.isNaN(num)) return value;
  return `${num.toLocaleString("es-CO", { maximumFractionDigits: 2 })} ${unit}`;
};
