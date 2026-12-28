import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ScheduleItem } from "@/lib/billing";
import { isDueSoon } from "@/lib/billing";

export interface NotifyRecipient {
  id: string;
  player: string;
  guardian: string;
  /** A dónde llega el WhatsApp; `null` si no es un celular colombiano */
  phone: string | null;
  /** Mensualidades vencidas sin pagar */
  overdue: number;
  /** Días desde que venció la más antigua; 0 si no debe */
  daysLate: number;
  /** Días para la próxima, si ya está por vencer */
  dueIn: number | null;
  debt: number;
}

const DAY = 86_400_000;
const money = (n: number) => `$${Math.round(n).toLocaleString("es-CO")}`;
const days = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

/** Misma regla que `normalize_co_mobile` del backend, con espacios para leerlo */
export const formatMobile = (raw: string) => {
  const match = raw.replace(/[\s\-().+]/g, "").match(/^(?:57)?(3\d{2})(\d{3})(\d{4})$/);
  return match && `+57 ${match[1]} ${match[2]} ${match[3]}`;
};

export interface RecentNotice {
  sentAt: string;
  availableAt: string;
}

const atTime = (iso: string) => {
  const date = new Date(iso);
  const time = date.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", hour12: true });
  return `${date.getHours() % 12 === 1 ? "la" : "las"} ${time}`;
};

export const toRecipient = (
  player: { id: string; full_name: string; guardian_name: string; guardian_phone: string },
  { schedule, debt }: { schedule: ScheduleItem[]; debt: number },
): NotifyRecipient => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const unpaid = schedule.filter((s) => !s.paid);
  const overdue = unpaid.filter((s) => s.overdue);
  const next = unpaid.find((s) => !s.overdue && isDueSoon(s.dueDate));
  // Redondeado: un cambio de horario deja días de 23 o 25 horas
  const until = (date: Date) => Math.round((date.getTime() - today) / DAY);
  return {
    id: player.id, player: player.full_name, guardian: player.guardian_name, debt,
    phone: formatMobile(player.guardian_phone ?? ""),
    overdue: overdue.length,
    daysLate: overdue.length ? -until(overdue[0].dueDate) : 0,
    dueIn: next ? until(next.dueDate) : null,
  };
};

const describe = ({ overdue, daysLate, dueIn }: NotifyRecipient) => {
  const soon = dueIn === null ? "" : dueIn === 0 ? "vence hoy" : `vence en ${days(dueIn)}`;
  if (!overdue) return soon ? `Al día · la próxima ${soon}` : "No debe mensualidades";
  return `Debe ${overdue} ${overdue === 1 ? "mensualidad" : "mensualidades"} · ${days(daysLate)} de atraso${soon && ` · otra ${soon}`}`;
};

interface Props {
  /** De mayor a menor atraso */
  recipients: NotifyRecipient[];
  selected: string[];
  /** Aviso reciente por el que aún no se le puede escribir otra vez */
  recentOf: (r: NotifyRecipient) => RecentNotice | undefined;
  disabled: boolean;
  onChange: (ids: string[]) => void;
  /** Sin esto no se puede corregir el celular; devuelve si se guardó */
  onPhoneChange?: (id: string, phone: string) => Promise<boolean>;
  /** Avisa si hay un celular a medio corregir: enviar así usaría el número anterior */
  onEditingChange?: (editing: boolean) => void;
}

/** A quién avisar: cuánto debe cada acudiente y desde hace cuánto. */
export function NotifyRecipients({ recipients, selected, recentOf, disabled, onChange, onPhoneChange, onEditingChange }: Props) {
  const [editing, setEditing] = useState<{ id: string; phone: string; saving: boolean } | null>(null);
  const isEditing = editing !== null;
  useEffect(() => {
    onEditingChange?.(isEditing);
    return () => onEditingChange?.(false);
  }, [isEditing, onEditingChange]);
  const chosen = new Set(selected);

  const savePhone = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing || !onPhoneChange) return;
    setEditing({ ...editing, saving: true });
    setEditing((await onPhoneChange(editing.id, editing.phone)) ? null : { ...editing, saving: false });
  };

  const presets = [
    { label: "En mora", match: (r: NotifyRecipient) => r.overdue > 0 },
    { label: "Más de 30 días", match: (r: NotifyRecipient) => r.daysLate > 30 },
    { label: "Más de 60 días", match: (r: NotifyRecipient) => r.daysLate > 60 },
    { label: "Todos", match: () => true },
  ].map(({ label, match }) => ({ label, ids: recipients.filter(match).map((r) => r.id) }));

  return (
    <fieldset disabled={disabled} className="space-y-2 min-w-0">
      <legend className="text-sm font-medium">¿A quién avisar?</legend>
      {recipients.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {presets.map(({ label, ids }) => (
            <Button
              key={label} type="button" variant="outline" size="sm" className="h-7 px-2 text-xs"
              disabled={!ids.length} onClick={() => onChange(ids)}
            >
              {label} ({ids.length})
            </Button>
          ))}
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onChange([])}>Ninguno</Button>
        </div>
      )}
      <ul className="max-h-60 overflow-y-auto rounded-lg border divide-y">
        {recipients.map((r) => {
          const recent = recentOf(r);
          return (
            <li key={r.id} className="hover:bg-muted/50">
              <div className="flex items-center pr-3">
                <label className="flex flex-1 min-w-0 items-center gap-3 px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox" className="h-4 w-4 flex-shrink-0 accent-primary" checked={chosen.has(r.id)}
                    onChange={() => onChange(chosen.has(r.id) ? selected.filter((id) => id !== r.id) : [...selected, r.id])}
                  />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium leading-tight">{r.guardian || "Acudiente sin nombre"}</span>
                    <span className="block text-xs text-muted-foreground">Acudiente de {r.player}</span>
                    <span className={`block text-xs ${r.phone ? "" : "text-[hsl(var(--kpi-amber))]"}`}>
                      {r.phone ?? "Sin celular válido: no le llegará el WhatsApp"}
                    </span>
                    <span className={`block text-xs ${r.overdue ? "text-destructive" : "text-muted-foreground"}`}>{describe(r)}</span>
                    {recent && (
                      <span className="block text-xs text-[hsl(var(--kpi-amber))]">
                        Ya se le avisó a {atTime(recent.sentAt)}. Podrás enviarle otro desde {atTime(recent.availableAt)}
                      </span>
                    )}
                  </span>
                  {r.debt > 0 && <span className="text-sm font-semibold whitespace-nowrap">{money(r.debt)}</span>}
                </label>
                {onPhoneChange && editing?.id !== r.id && (
                  <Button
                    type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs"
                    aria-label={`Corregir celular del acudiente de ${r.player}`}
                    onClick={() => setEditing({ id: r.id, phone: r.phone?.replace("+57 ", "") ?? "", saving: false })}
                  >
                    Corregir
                  </Button>
                )}
              </div>
              {editing?.id === r.id && (
                <form onSubmit={savePhone} className="flex items-center gap-2 px-3 pb-2">
                  <Input
                    type="tel" className="h-8" autoFocus required disabled={editing.saving}
                    aria-label="Celular del acudiente" placeholder="300 123 4567"
                    value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                  />
                  <Button type="submit" size="sm" className="h-8" disabled={editing.saving}>Guardar</Button>
                  <Button type="button" variant="ghost" size="sm" className="h-8" disabled={editing.saving} onClick={() => setEditing(null)}>Cancelar</Button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
