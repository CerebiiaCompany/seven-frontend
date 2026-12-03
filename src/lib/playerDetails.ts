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
