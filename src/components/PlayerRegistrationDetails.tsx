import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ClipboardList, HeartPulse, IdCard, Lock, Phone, Ruler, Trophy, User, Users } from "lucide-react";
import type { PlayerDetails } from "@/pages/Players";

// ---------------------------------------------------------------------------
// Ficha de inscripción del deportista: muestra todos los datos capturados
// en el registro (Login.tsx → `/auth/register/`), agrupados por sección.
//
// Los datos sensibles (documento, dirección, acudiente, salud/emergencia)
// solo se muestran a administración (admin / aux_admin) y al propio
// deportista; el cuerpo técnico (entrenador, psicólogo) ve el resto.
//
// `variant="self"` es la vista del propio deportista (Portal Futbolista):
// ve todas las secciones, pero no los datos internos de la revisión
// ("Revisado por" y "Nota interna"), que `/players/me/` no devuelve.
// ---------------------------------------------------------------------------

const EMPTY = "—";

const SEX_LABELS: Record<string, string> = { masculino: "Masculino", femenino: "Femenino" };

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  CC: "Cédula de ciudadanía",
  TI: "Tarjeta de identidad",
  CE: "Cédula de extranjería",
  PA: "Pasaporte",
  RC: "Registro civil",
  otro: "Otro",
};

const RELATIONSHIP_LABELS: Record<string, string> = {
  madre: "Madre",
  padre: "Padre",
  abuelo: "Abuelo/a",
  tio: "Tío/a",
  hermano: "Hermano/a",
  tutor_legal: "Tutor legal",
  otro: "Otro",
};

const MODALITY_LABELS: Record<string, string> = {
  futbol_7: "Fútbol 7",
  futbol_11: "Fútbol 11",
  futsal: "Fútbol sala / Futsal",
  otro: "Otra",
};

const STATUS_LABELS: Record<PlayerDetails["status"], string> = {
  pending: "Pendiente",
  confirmed: "Confirmado",
  rejected: "Rechazado",
};

const label = (map: Record<string, string>, value: string) => (value ? map[value] ?? value : "");

const yesNo = (value: boolean | null) => (value === null ? "" : value ? "Sí" : "No");

// "2010-03-15" se interpreta como fecha local (no UTC) para no correr un día.
const formatDate = (value: string | null) => {
  if (!value) return "";
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return value;
  return new Date(y, m - 1, d).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
};

const formatDateTime = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("es-CO", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
};

const ageFrom = (value: string | null) => {
  if (!value) return null;
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const today = new Date();
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age -= 1;
  return Math.max(0, age);
};

const formatMeasure = (value: string | null, unit: string) => {
  if (value === null) return "";
  const num = Number(value);
  if (Number.isNaN(num)) return value;
  return `${num.toLocaleString("es-CO", { maximumFractionDigits: 2 })} ${unit}`;
};

interface FieldProps {
  label: string;
  value?: ReactNode;
  wide?: boolean;
}

const Field = ({ label: fieldLabel, value, wide }: FieldProps) => {
  const isEmpty = value === undefined || value === null || value === "";
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-xs text-muted-foreground">{fieldLabel}</dt>
      <dd className="text-sm text-foreground font-medium mt-0.5 break-words [overflow-wrap:anywhere] whitespace-pre-line">
        {isEmpty ? <span className="text-muted-foreground font-normal">{EMPTY}</span> : value}
      </dd>
    </div>
  );
};

const Section = ({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) => (
  <section className="rounded-xl border border-border/60 bg-background/40 p-4 min-w-0">
    <div className="flex items-center gap-2 mb-3">
      <Icon className="w-4 h-4 text-primary shrink-0" />
      <h4 className="text-sm font-display font-semibold text-foreground">{title}</h4>
    </div>
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">{children}</dl>
  </section>
);

const ExternalLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} className="text-primary hover:underline break-words [overflow-wrap:anywhere]">
    {children}
  </a>
);

type Props =
  | { details: PlayerDetails; variant?: "staff"; canSeeSensitive: boolean }
  | { details: PlayerDetails; variant: "self"; canSeeSensitive?: never };

export function PlayerRegistrationDetails(props: Props) {
  const { details: d } = props;
  const isSelf = props.variant === "self";
  const canSeeSensitive = isSelf || props.canSeeSensitive === true;
  const age = ageFrom(d.birthDate);
  const birth = formatDate(d.birthDate);

  return (
    <div className="space-y-4">
      {!canSeeSensitive && (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          Documento, dirección, acudiente y salud solo son visibles para administración.
        </p>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section icon={User} title="Datos personales">
          <Field label="Nombre completo" value={d.fullName} wide />
          <Field label="Fecha de nacimiento" value={birth ? `${birth}${age !== null ? ` (${age} años)` : ""}` : ""} />
          <Field label="Sexo" value={label(SEX_LABELS, d.sex)} />
          <Field label="Ciudad" value={d.city} />
          {canSeeSensitive && <Field label="Dirección" value={d.address} />}
          <Field
            label="Foto de perfil"
            value={d.photo ? <a href={d.photo} target="_blank" rel="noreferrer" className="text-primary hover:underline">Ver foto</a> : ""}
          />
        </Section>

        <Section icon={Phone} title="Contacto">
          <Field label="Correo electrónico" value={d.email ? <ExternalLink href={`mailto:${d.email}`}>{d.email}</ExternalLink> : ""} wide />
          <Field label="Teléfono" value={d.phoneNumber ? <ExternalLink href={`tel:${d.phoneNumber}`}>{d.phoneNumber}</ExternalLink> : ""} />
        </Section>

        {canSeeSensitive && (
          <Section icon={IdCard} title="Documento de identidad">
            <Field label="Tipo de documento" value={label(DOCUMENT_TYPE_LABELS, d.documentType)} />
            <Field label="Número de documento" value={d.documentId} />
          </Section>
        )}

        <Section icon={Ruler} title="Datos físicos">
          <Field label="Peso" value={formatMeasure(d.weightKg, "kg")} />
          <Field label="Altura" value={formatMeasure(d.heightCm, "cm")} />
          <Field label="Talla de camiseta" value={d.shirtSize} />
        </Section>

        <Section icon={Trophy} title="Deportivo">
          <Field label="Modalidad" value={label(MODALITY_LABELS, d.modality)} />
          <Field label="¿Ha participado en otro club?" value={yesNo(d.hasPreviousClub)} />
          <Field label="Club anterior" value={d.previousClub} wide />
          <Field label="Categoría" value={d.category ?? ""} />
          <Field label="Grupo" value={d.group ?? ""} />
          <Field label="Posición" value={d.position} />
        </Section>

        <Section icon={ClipboardList} title="Inscripción">
          <Field label="Estado" value={STATUS_LABELS[d.status] ?? d.status} />
          <Field label="Fecha de inscripción" value={formatDateTime(d.createdAt)} />
          {!isSelf && <Field label="Revisado por" value={d.reviewedByName ?? ""} />}
          <Field label="Fecha de revisión" value={formatDateTime(d.reviewedAt)} />
          {!isSelf && <Field label="Nota interna" value={d.reviewNote} wide />}
        </Section>

        {canSeeSensitive && (
          <Section icon={Users} title="Acudiente">
            <Field label="Nombre" value={d.guardianName} wide />
            <Field label="Parentesco" value={label(RELATIONSHIP_LABELS, d.guardianRelationship)} />
            <Field label="Teléfono" value={d.guardianPhone ? <ExternalLink href={`tel:${d.guardianPhone}`}>{d.guardianPhone}</ExternalLink> : ""} />
            <Field label="Correo" value={d.guardianEmail ? <ExternalLink href={`mailto:${d.guardianEmail}`}>{d.guardianEmail}</ExternalLink> : ""} wide />
            <Field label="Tipo de documento" value={label(DOCUMENT_TYPE_LABELS, d.guardianDocumentType)} />
            <Field label="Número de documento" value={d.guardianDocumentId} />
          </Section>
        )}

        {canSeeSensitive && (
          <Section icon={HeartPulse} title="Salud y emergencia">
            <Field label="Contacto de emergencia" value={d.emergencyContact} wide />
            <Field label="¿Tiene seguro médico?" value={yesNo(d.hasMedicalInsurance)} />
            <Field label="¿Ha tenido enfermedad / accidente?" value={yesNo(d.medicalHasIllnessOrAccident)} />
            <Field label="¿Tiene enfermedad respiratoria?" value={yesNo(d.medicalHasRespiratoryDisease)} />
            <Field label="¿Sano y apto para practicar deporte?" value={yesNo(d.medicalIsHealthyAndFit)} />
            <Field label="Descripción médica" value={d.medicalNotes} wide />
          </Section>
        )}
      </div>
    </div>
  );
}
