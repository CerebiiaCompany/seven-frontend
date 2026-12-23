import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ClipboardList, HeartPulse, IdCard, Phone, Ruler, Trophy, User, Users } from "lucide-react";
import {
  ageFrom, DOCUMENT_TYPE_LABELS, formatDate, formatDateTime, formatMeasure, labelOf, MODALITY_LABELS,
  RELATIONSHIP_LABELS, SEX_LABELS, STATUS_LABELS, yesNo,
} from "@/lib/playerDetails";
import type { PlayerDetails } from "@/pages/Players";

// ---------------------------------------------------------------------------
// Ficha de inscripción del deportista: muestra todos los datos capturados
// en el registro (Login.tsx → `/auth/register/`), agrupados por sección.
//
// Es la vista del propio deportista en Configuración (`/players/me/`): ve
// todas las secciones, sin los datos internos de la revisión ("Revisado por"
// y "Nota interna"), que ese endpoint no devuelve.
// ---------------------------------------------------------------------------

const EMPTY = "—";

interface FieldProps {
  label: string;
  value?: ReactNode;
  wide?: boolean;
  emptyText?: string;
}

export const Field = ({ label: fieldLabel, value, wide, emptyText = EMPTY }: FieldProps) => {
  const isEmpty = value === undefined || value === null || value === "";
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-xs text-muted-foreground">{fieldLabel}</dt>
      <dd className="text-sm text-foreground font-medium mt-0.5 break-words [overflow-wrap:anywhere] whitespace-pre-line">
        {isEmpty ? <span className="text-muted-foreground font-normal">{emptyText}</span> : value}
      </dd>
    </div>
  );
};

export const Section = ({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) => (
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

interface Props {
  details: PlayerDetails;
  variant?: "self";
}

export function PlayerRegistrationDetails({ details: d }: Props) {
  const age = ageFrom(d.birthDate);
  const birth = formatDate(d.birthDate);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section icon={User} title="Datos personales">
          <Field label="Nombre completo" value={d.fullName} wide />
          <Field label="Fecha de nacimiento" value={birth ? `${birth}${age !== null ? ` (${age} años)` : ""}` : ""} />
          <Field label="Sexo" value={labelOf(SEX_LABELS, d.sex)} />
          <Field label="Ciudad" value={d.city} />
          <Field label="Dirección" value={d.address} />
          <Field
            label="Foto de perfil"
            value={d.photo ? <a href={d.photo} target="_blank" rel="noreferrer" className="text-primary hover:underline">Ver foto</a> : ""}
          />
        </Section>

        <Section icon={Phone} title="Contacto">
          <Field label="Correo electrónico" value={d.email ? <ExternalLink href={`mailto:${d.email}`}>{d.email}</ExternalLink> : ""} wide />
          <Field label="Teléfono" value={d.phoneNumber ? <ExternalLink href={`tel:${d.phoneNumber}`}>{d.phoneNumber}</ExternalLink> : ""} />
        </Section>

        <Section icon={IdCard} title="Documento de identidad">
          <Field label="Tipo de documento" value={labelOf(DOCUMENT_TYPE_LABELS, d.documentType)} />
          <Field label="Número de documento" value={d.documentId} />
        </Section>

        <Section icon={Ruler} title="Datos físicos">
          <Field label="Peso" value={formatMeasure(d.weightKg, "kg")} />
          <Field label="Altura" value={formatMeasure(d.heightCm, "cm")} />
          <Field label="Talla de camiseta" value={d.shirtSize} />
        </Section>

        <Section icon={Trophy} title="Deportivo">
          <Field label="Modalidad" value={labelOf(MODALITY_LABELS, d.modality)} />
          <Field label="¿Ha participado en otro club?" value={yesNo(d.hasPreviousClub)} />
          <Field label="Club anterior" value={d.previousClub} wide />
          <Field label="Categoría" value={d.category ?? ""} />
          <Field label="Grupo" value={d.group ?? ""} />
          <Field label="Posición" value={d.position} />
        </Section>

        <Section icon={ClipboardList} title="Inscripción">
          <Field label="Estado" value={STATUS_LABELS[d.status] ?? d.status} />
          <Field label="Fecha de inscripción" value={formatDateTime(d.createdAt)} />
          <Field label="Fecha de revisión" value={formatDateTime(d.reviewedAt)} />
        </Section>

        <Section icon={Users} title="Acudiente">
          <Field label="Nombre" value={d.guardianName} wide />
          <Field label="Parentesco" value={labelOf(RELATIONSHIP_LABELS, d.guardianRelationship)} />
          <Field label="Teléfono" value={d.guardianPhone ? <ExternalLink href={`tel:${d.guardianPhone}`}>{d.guardianPhone}</ExternalLink> : ""} />
          <Field label="Correo" value={d.guardianEmail ? <ExternalLink href={`mailto:${d.guardianEmail}`}>{d.guardianEmail}</ExternalLink> : ""} wide />
          <Field label="Tipo de documento" value={labelOf(DOCUMENT_TYPE_LABELS, d.guardianDocumentType)} />
          <Field label="Número de documento" value={d.guardianDocumentId} />
        </Section>

        <Section icon={HeartPulse} title="Salud y emergencia">
          <Field label="Contacto de emergencia" value={d.emergencyContact} wide />
          <Field label="¿Tiene seguro médico?" value={yesNo(d.hasMedicalInsurance)} />
          <Field label="¿Ha tenido enfermedad / accidente?" value={yesNo(d.medicalHasIllnessOrAccident)} />
          <Field label="¿Tiene enfermedad respiratoria?" value={yesNo(d.medicalHasRespiratoryDisease)} />
          <Field label="¿Sano y apto para practicar deporte?" value={yesNo(d.medicalIsHealthyAndFit)} />
          <Field label="Descripción médica" value={d.medicalNotes} wide />
        </Section>
      </div>
    </div>
  );
}
