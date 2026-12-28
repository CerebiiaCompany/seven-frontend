import { useEffect, useRef, useState, type ComponentProps } from "react";
import { CheckCircle2, ClipboardList, HeartPulse, Ruler, Trophy, User, Users, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Section } from "@/components/PlayerRegistrationDetails";
import {
  ageFrom, DOCUMENT_TYPE_LABELS, formatDate, formatDateTime, formatMeasure, labelOf, mapApiDetails,
  MODALITY_LABELS, RELATIONSHIP_LABELS, SEX_LABELS, STATUS_LABELS, yesNo,
} from "@/lib/playerDetails";
import api from "@/lib/api";
import type { ApiPlayer } from "@/pages/Players";

const Item = (props: ComponentProps<typeof Field>) => <Field {...props} emptyText={props.emptyText ?? "No indicado"} />;

/**
 * Mismas secciones, orden y etiquetas que el formulario de registro (Login.tsx).
 * Lo que el backend no envía a este usuario se oculta: "No indicado" es solo
 * para lo que el deportista dejó vacío.
 */
function RegistrationAnswers({ player }: { player: ApiPlayer }) {
  const d = mapApiDetails(player);
  const age = ageFrom(d.birthDate);

  return (
    <div className="space-y-4">
      <Section icon={ClipboardList} title="Cuenta">
        <Item label="Nombre completo" value={d.fullName} wide />
        <Item label="Correo electrónico" value={d.email} wide />
        <Item
          label="Foto de perfil"
          value={d.photo && (
            <a href={d.photo} target="_blank" rel="noreferrer" className="inline-block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <img src={d.photo} alt={`Foto de ${d.fullName}`} className="h-24 w-24 rounded-lg object-cover" />
            </a>
          )}
        />
        <Item label="Fecha de registro" value={formatDateTime(d.createdAt)} />
      </Section>

      <Section icon={User} title="Datos del deportista">
        <Item label="Fecha de nacimiento" value={formatDate(d.birthDate) + (age !== null ? ` (${age} años)` : "")} />
        <Item label="Sexo" value={labelOf(SEX_LABELS, d.sex)} />
        {player.document_type !== undefined && <Item label="Tipo de documento" value={labelOf(DOCUMENT_TYPE_LABELS, d.documentType)} />}
        {player.document_id !== undefined && <Item label="Número de documento" value={d.documentId} />}
        <Item label="Teléfono" value={d.phoneNumber} />
        <Item label="Ciudad" value={d.city} />
        {player.address !== undefined && <Item label="Dirección" value={d.address} wide />}
      </Section>

      <Section icon={Ruler} title="Datos físicos">
        <Item label="Peso (kg)" value={formatMeasure(d.weightKg, "").trim()} />
        <Item label="Altura (cm)" value={formatMeasure(d.heightCm, "").trim()} />
        <Item label="Talla de camiseta" value={d.shirtSize} />
      </Section>

      <Section icon={Trophy} title="Historial deportivo">
        <Item label="Modalidad" value={labelOf(MODALITY_LABELS, d.modality)} />
        <Item label="¿Ha participado en otro club?" value={yesNo(d.hasPreviousClub)} />
        {/* El formulario solo pide este dato si respondió "Sí". */}
        <Item
          label="Nombre del club anterior"
          value={d.previousClub}
          emptyText={d.hasPreviousClub === false ? "No aplica" : undefined}
          wide
        />
      </Section>

      <Section icon={Users} title="Datos del acudiente">
        <Item label="Nombre del acudiente" value={d.guardianName} wide />
        <Item label="Parentesco" value={labelOf(RELATIONSHIP_LABELS, d.guardianRelationship)} />
        <Item label="Teléfono del acudiente" value={d.guardianPhone} />
        {player.guardian_document_id !== undefined && (
          <>
            <Item label="Tipo de doc. del acudiente" value={labelOf(DOCUMENT_TYPE_LABELS, d.guardianDocumentType)} />
            <Item label="N.º de doc. del acudiente" value={d.guardianDocumentId} />
          </>
        )}
        <Item label="Correo del acudiente" value={d.guardianEmail} wide />
        {player.emergency_contact !== undefined && <Item label="Contacto de emergencia" value={d.emergencyContact} wide />}
      </Section>

      {player.medical_notes !== undefined && (
        <Section icon={HeartPulse} title="Información médica">
          <Item label="¿Tiene seguro médico?" value={yesNo(d.hasMedicalInsurance)} />
          <Item label="¿Ha tenido enfermedad / accidente?" value={yesNo(d.medicalHasIllnessOrAccident)} />
          <Item label="¿Tiene enfermedad respiratoria?" value={yesNo(d.medicalHasRespiratoryDisease)} />
          <Item label="¿Sano y apto para practicar deporte?" value={yesNo(d.medicalIsHealthyAndFit)} />
          <Item label="Descripción médica" value={d.medicalNotes} wide />
        </Section>
      )}
    </div>
  );
}

interface Props {
  registration: ApiPlayer | null;
  onClose: () => void;
  onConfirm: (registration: ApiPlayer) => void;
  onReject: (registration: ApiPlayer) => void;
}

/** Solo lectura: todo lo que el deportista llenó al registrarse. El listado no trae la ficha completa: se pide al abrir. */
export function RegistrationDetailDialog({ registration, onClose, onConfirm, onReject }: Props) {
  // Sin `DialogTrigger`, Radix no devuelve el foco al botón que abrió el detalle.
  const openerRef = useRef<HTMLElement | null>(null);
  const id = registration?.id;
  const [player, setPlayer] = useState<ApiPlayer | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setPlayer(null);
    setFailed(false);
    if (!id) return;
    let cancelled = false;
    api
      .get<ApiPlayer>(`/players/${id}/`)
      .then(({ data }) => { if (!cancelled) setPlayer(data); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [id, attempt]);

  return (
    <Dialog open={!!registration} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        onOpenAutoFocus={() => { openerRef.current = document.activeElement as HTMLElement | null; }}
        onCloseAutoFocus={() => openerRef.current?.focus()}
        className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-3xl [&>button]:right-2 [&>button]:top-2 [&>button]:flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center"
      >
        {registration && (
          <>
            <DialogHeader className="border-b border-border p-4 pr-14 text-left sm:px-6">
              <DialogTitle className="leading-snug [overflow-wrap:anywhere]">
                Inscripción de {registration.full_name || "deportista sin nombre"}
              </DialogTitle>
              <DialogDescription>
                Datos que llenó al registrarse · {STATUS_LABELS[registration.status] ?? registration.status}
              </DialogDescription>
            </DialogHeader>
            <div
              role="region"
              aria-label="Datos de la inscripción"
              tabIndex={0}
              className="min-h-0 flex-1 overflow-y-auto p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6"
            >
              {player ? (
                <RegistrationAnswers player={player} />
              ) : failed ? (
                <p role="alert" className="py-6 text-center text-sm text-muted-foreground">
                  No se pudo cargar la inscripción.{" "}
                  <button type="button" className="underline" onClick={() => setAttempt((n) => n + 1)}>Reintentar</button>
                </p>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">Cargando inscripción...</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border p-4 sm:justify-end sm:px-6">
              {registration.status === "pending" && (
                <>
                  <Button variant="ghost" className="min-h-11 flex-1 gap-1.5 text-destructive sm:flex-none" onClick={() => onReject(registration)}>
                    <XCircle className="h-4 w-4" /> Rechazar
                  </Button>
                  <Button className="min-h-11 flex-1 gap-1.5 sm:order-last sm:flex-none" onClick={() => onConfirm(registration)}>
                    <CheckCircle2 className="h-4 w-4" /> Confirmar
                  </Button>
                </>
              )}
              <Button variant="outline" className="min-h-11 w-full sm:w-auto" onClick={onClose}>Cerrar</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
