import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { ListPagination } from "@/components/ListPagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePagination } from "@/hooks/use-pagination";
import { fetchReminders, syncReminders, type ReminderGroup, type WhatsappReminder } from "@/lib/whatsapp";

const PAGE_SIZE = 10;
const POLL_MS = 10_000;
/** Unos dos minutos: después, lo que siga en proceso se actualiza con el botón */
const MAX_POLLS = 12;

const GROUPS: Record<ReminderGroup, { label: string; className: string }> = {
  sent: { label: "Enviado", className: "bg-primary/15 text-primary border-0" },
  in_progress: { label: "En proceso", className: "bg-[hsl(var(--kpi-amber))]/15 text-[hsl(var(--kpi-amber))] border-0" },
  error: { label: "Error", className: "bg-destructive/15 text-destructive border-0" },
};

const money = (n: number) => `$${n.toLocaleString("es-CO")}`;
const dateTime = (value: string) =>
  new Date(value).toLocaleString("es-CO", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Auditoría: a qué número se envió cada recordatorio, en qué quedó y cuánto costó. */
export function WhatsappRemindersPanel({ onRefresh }: { onRefresh: () => void }) {
  const [rows, setRows] = useState<WhatsappReminder[] | null>(null);
  const [total, setTotal] = useState<number>();
  const [failed, setFailed] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [group, setGroup] = useState("all");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [version, setVersion] = useState(0);
  const [polls, setPolls] = useState(0);
  const pagination = usePagination({ total, pageSize: PAGE_SIZE, resetKey: `${group}|${search}` });
  const { page } = pagination;

  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    let stale = false;
    fetchReminders({
      page, page_size: PAGE_SIZE,
      ...(group !== "all" && { group }),
      ...(search && { search }),
    })
      .then((data) => {
        if (stale) return;
        setRows(data.results);
        setTotal(data.count);
        setFailed(false);
      })
      .catch(() => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, [page, group, search, version]);

  const reload = useCallback(() => {
    setVersion((v) => v + 1);
    onRefresh();
  }, [onRefresh]);

  const pending = !!rows?.some((r) => r.group === "in_progress");
  useEffect(() => {
    if (!pending || polls >= MAX_POLLS) return;
    const timer = setTimeout(() => {
      setPolls((n) => n + 1);
      reload();
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [pending, polls, reload]);

  const sync = async () => {
    setSyncing(true);
    try {
      await syncReminders();
      setPolls(0);
      reload();
      toast.success("Actualizando estados", { description: "Los cambios aparecen aquí en unos segundos." });
    } catch {
      toast.error("No se pudieron actualizar los estados");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Card ref={pagination.listRef} className="p-4 sm:p-6 scroll-mt-20">
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por nombre o número..."
            className="pl-9" value={text} onChange={(e) => setText(e.target.value)}
          />
        </div>
        <Select value={group} onValueChange={setGroup}>
          <SelectTrigger className="sm:w-44" aria-label="Estado del mensaje"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los estados</SelectItem>
            {Object.entries(GROUPS).map(([value, { label }]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" className="gap-2 sm:ml-auto" disabled={syncing} onClick={sync}>
          {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}Actualizar estados
        </Button>
      </div>

      {failed && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          No se pudieron cargar los mensajes. <button type="button" className="underline" onClick={reload}>Reintentar</button>
        </p>
      )}
      {!rows && !failed && (
        <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />Cargando mensajes…
        </p>
      )}
      {rows?.length === 0 && (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {group !== "all" || search ? "Ningún mensaje coincide con los filtros." : "Aún no se han enviado recordatorios por WhatsApp."}
        </p>
      )}
      {!!rows?.length && (
        <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Deportista</TableHead>
                <TableHead>Enviado a</TableHead>
                <TableHead>Saldo avisado</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Costo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-sm whitespace-nowrap">
                    {dateTime(r.created_at)}
                    {r.requested_by_name && <p className="text-xs text-muted-foreground">Por {r.requested_by_name}</p>}
                  </TableCell>
                  <TableCell className="font-medium" title={r.message}>{r.player_name}</TableCell>
                  <TableCell>
                    <p className="font-mono text-sm whitespace-nowrap">{r.phone || "Sin teléfono"}</p>
                    <p className="text-xs text-muted-foreground">{r.guardian_name}</p>
                  </TableCell>
                  <TableCell>
                    {money(r.amount_due)}
                    <p className="text-xs text-muted-foreground">{r.periods.length} {r.periods.length === 1 ? "mes" : "meses"}</p>
                  </TableCell>
                  <TableCell className="min-w-40">
                    <Badge className={GROUPS[r.group].className}>{GROUPS[r.group].label}</Badge>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {r.group === "error"
                        ? r.error_message
                        : `${r.status_display}${r.read_at || r.delivered_at ? ` · ${dateTime((r.read_at ?? r.delivered_at)!)}` : ""}`}
                    </p>
                  </TableCell>
                  <TableCell className="text-right font-semibold">{money(r.cost)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <ListPagination pagination={pagination} label="mensajes" />
    </Card>
  );
}
