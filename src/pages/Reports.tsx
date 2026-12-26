import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FileSpreadsheet, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { CheckboxFilter } from "@/components/CheckboxFilter";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { downloadExcelReport } from "@/lib/excelReport";
import { compactMoney, money } from "@/lib/finance";
import {
  bogotaToday, fetchReport, isEmptyReport, monthEnd, monthLabel, NO_CATEGORY, NO_RECORDS, percent, plural, PRESETS,
  presetRange, rangeError, rangeLabel, toExcel,
  type AttendanceReport, type CollectionsReport, type DateRange, type NamedRegistrations, type Preset,
  type RegistrationsReport, type ReportKind,
} from "@/lib/reports";

const TABS: { value: ReportKind; label: string; empty: string }[] = [
  { value: "attendance", label: "Asistencia", empty: "Sin registros de asistencia en este periodo" },
  { value: "collections", label: "Recaudo", empty: "Sin mensualidades en este periodo" },
  { value: "registrations", label: "Inscripciones", empty: "Sin inscripciones en este periodo" },
];

const tooltipProps = {
  contentStyle: {
    background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12,
  },
  itemStyle: { color: "hsl(var(--popover-foreground))" },
  cursor: { fill: "hsl(var(--muted) / 0.4)" },
};
const axis = { stroke: "hsl(var(--muted-foreground))", fontSize: 11, tickLine: false };
// El borde del color del fondo separa los tramos apilados
const segment = { stackId: "total", maxBarSize: 40, stroke: "hsl(var(--card))", strokeWidth: 2 };

// ---------------------------------------------------------------------------
// Piezas compartidas
// ---------------------------------------------------------------------------

function Kpi({ label, value, hint, tone = "" }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <Card className="px-4 py-3 min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-lg sm:text-2xl font-display font-bold tabular-nums truncate ${tone}`}>{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}

const Kpis = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{children}</div>
);

function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <Card className="p-4 min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-3">
        <h2 className="font-display font-semibold text-sm">{title}</h2>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {children}
    </Card>
  );
}

const compactTable = "text-xs sm:text-sm tabular-nums [&_td]:px-1.5 [&_th]:px-1.5 [&_td]:py-2 [&_th]:h-9 sm:[&_td]:px-3 sm:[&_th]:px-3";

/** En el celular va resumido ($1.2M) para que la tabla quepa sin desplazarla */
const TableMoney = ({ value }: { value: number }) => (
  <>
    <span className="sm:hidden">{compactMoney(value)}</span>
    <span className="hidden sm:inline">{money(value)}</span>
  </>
);

/** Encabezado numérico; en el celular va abreviado para que quepa la última columna */
const NumberHead = ({ short, children }: { short: string; children: string }) => (
  <TableHead className="text-right">
    <abbr title={children} className="sm:hidden no-underline">{short}</abbr>
    <span className="hidden sm:inline">{children}</span>
  </TableHead>
);

/** Barras horizontales con su cifra al lado: sirven de gráfica y de tabla */
function HorizontalBars({ rows }: { rows: { name: string; share: number; value: string; detail?: string }[] }) {
  return (
    <ul className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
      {rows.map((row) => (
        <li key={row.name} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3 text-xs sm:text-sm">
          <span className="truncate" title={row.name}>{row.name}</span>
          <span className="h-2.5 rounded bg-muted overflow-hidden" aria-hidden="true">
            <span className="block h-full rounded bg-[hsl(var(--chart-1))]" style={{ width: `${row.share}%` }} />
          </span>
          <span className="text-right tabular-nums">
            <strong className="font-semibold">{row.value}</strong>
            {row.detail && <span className="text-muted-foreground"> · {row.detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Asistencia
// ---------------------------------------------------------------------------

function AttendanceView({ data }: { data: AttendanceReport }) {
  const { totals } = data;
  const months = data.by_month.map((m) => ({ ...m, label: monthLabel(m.month) }));
  return (
    <>
      <Kpis>
        <Kpi label="Asistencia" value={percent(totals.rate, NO_RECORDS)} hint={`${totals.attended} de ${plural(totals.recorded, "registro", "registros")}`} />
        <Kpi label="Listas tomadas" value={totals.sessions.toLocaleString("es-CO")} />
        <Kpi label="Llegadas tarde" value={totals.late.toLocaleString("es-CO")} />
        <Kpi label="Ausencias" value={totals.absent.toLocaleString("es-CO")} hint={`${plural(totals.excused, "excusa", "excusas")} aparte`} />
      </Kpis>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Asistencia por mes">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={months} margin={{ top: 16, left: -16, right: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="label" {...axis} />
              <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} {...axis} />
              <Tooltip
                {...tooltipProps}
                formatter={(value, _name, item) => [
                  `${value}% · ${plural(item.payload.sessions, "lista", "listas")}`, "Asistencia",
                ]}
              />
              <Bar dataKey="rate" fill="hsl(var(--chart-1))" radius={[4, 4, 0, 0]} maxBarSize={40} isAnimationActive={false}>
                {months.length <= 12 && (
                  <LabelList dataKey="rate" position="top" fontSize={11} fill="hsl(var(--foreground))" formatter={(v: number | null) => (v === null ? "" : `${v}%`)} />
                )}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Panel>
        <Panel title="Asistencia por categoría">
          <HorizontalBars
            rows={data.by_category.map((c) => ({
              name: c.name, share: c.rate ?? 0, value: percent(c.rate, NO_RECORDS), detail: plural(c.sessions, "lista", "listas"),
            }))}
          />
        </Panel>
      </div>
      <Panel title="Por deportista" note="Menor asistencia primero">
        <div className="max-h-[28rem] overflow-auto">
          <Table className={compactTable}>
            <TableHeader>
              <TableRow>
                <TableHead>Deportista</TableHead>
                <NumberHead short="Pres.">Presente</NumberHead>
                <TableHead className="text-right">Tarde</TableHead>
                <NumberHead short="Aus.">Ausente</NumberHead>
                <NumberHead short="Exc.">Excusa</NumberHead>
                <TableHead className="text-right">%</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.by_player.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <span className="font-medium">{p.name}</span>
                    <span className="block sm:inline text-xs text-muted-foreground sm:ml-2">{p.category}</span>
                  </TableCell>
                  {p.rate === null ? (
                    <TableCell colSpan={5} className="text-right text-muted-foreground">{NO_RECORDS}</TableCell>
                  ) : (
                    <>
                      <TableCell className="text-right">{p.present}</TableCell>
                      <TableCell className="text-right">{p.late}</TableCell>
                      <TableCell className="text-right">{p.absent}</TableCell>
                      <TableCell className="text-right">{p.excused}</TableCell>
                      <TableCell className="text-right font-semibold">{percent(p.rate)}</TableCell>
                    </>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Panel>
    </>
  );
}

// ---------------------------------------------------------------------------
// Recaudo
// ---------------------------------------------------------------------------

function CollectionsView({ data }: { data: CollectionsReport }) {
  const { totals } = data;
  return (
    <>
      <Kpis>
        <Kpi label="Esperado" value={money(totals.expected)} hint={totals.upcoming ? `${money(totals.upcoming)} por vencer` : undefined} />
        <Kpi label="Cobrado" value={money(totals.collected)} />
        <Kpi label="En mora" value={money(totals.overdue)} tone={totals.overdue ? "text-destructive" : ""} hint={plural(totals.overdue_players, "deportista", "deportistas")} />
        <Kpi label="Recaudo" value={percent(totals.rate)} hint="Cobrado de lo esperado" />
      </Kpis>
      <div className="grid xl:grid-cols-2 gap-4">
        <Panel title="Mensualidades por mes">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={data.by_month.map((m) => ({ ...m, label: monthLabel(m.month) }))} margin={{ left: -4, right: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="label" {...axis} />
              <YAxis tickFormatter={compactMoney} {...axis} />
              <Tooltip
                {...tooltipProps}
                formatter={(value) => money(Number(value))}
                labelFormatter={(label, items) => {
                  const month = items?.[0]?.payload;
                  return month ? `${label} · Esperado ${money(month.expected)} · ${percent(month.rate)}` : label;
                }}
              />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} formatter={(name) => <span className="text-foreground">{name}</span>} />
              <Bar dataKey="collected" name="Cobrado" fill="hsl(var(--kpi-green))" isAnimationActive={false} {...segment} />
              <Bar dataKey="overdue" name="En mora" fill="hsl(var(--kpi-red))" isAnimationActive={false} {...segment} />
              <Bar dataKey="upcoming" name="Por vencer" fill="hsl(var(--muted-foreground))" isAnimationActive={false} {...segment} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
        <Panel title="Por categoría" note="Los meses sin pagar usan la mensualidad actual">
          <div className="max-h-72 overflow-auto">
            <Table className={compactTable}>
              <TableHeader>
                <TableRow>
                  <TableHead>Categoría</TableHead>
                  <TableHead className="text-right">Esperado</TableHead>
                  <TableHead className="text-right">Cobrado</TableHead>
                  <TableHead className="text-right">En mora</TableHead>
                  <TableHead className="text-right">%</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.by_category.map((c) => (
                  <TableRow key={c.name}>
                    <TableCell>
                      <span className="font-medium">{c.name}</span>
                      {c.without_fee > 0 && (
                        <span className="block text-xs text-muted-foreground">{plural(c.without_fee, "deportista", "deportistas")} sin mensualidad</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right"><TableMoney value={c.expected} /></TableCell>
                    <TableCell className="text-right"><TableMoney value={c.collected} /></TableCell>
                    <TableCell className={`text-right ${c.overdue ? "text-destructive" : ""}`}><TableMoney value={c.overdue} /></TableCell>
                    <TableCell className="text-right font-semibold">{percent(c.rate)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Panel>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Inscripciones
// ---------------------------------------------------------------------------

function RegistrationsTable({ title, header, rows }: { title: string; header: string; rows: NamedRegistrations[] }) {
  return (
    <Panel title={title}>
      <div className="max-h-72 overflow-auto">
        <Table className={compactTable}>
          <TableHeader>
            <TableRow>
              <TableHead>{header}</TableHead>
              <NumberHead short="Conf.">Confirmadas</NumberHead>
              <NumberHead short="Pend.">Pendientes</NumberHead>
              <NumberHead short="Rech.">Rechazadas</NumberHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.name}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell className="text-right">{r.confirmed}</TableCell>
                <TableCell className="text-right">{r.pending}</TableCell>
                <TableCell className="text-right">{r.rejected}</TableCell>
                <TableCell className="text-right font-semibold">{r.total}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Panel>
  );
}

function RegistrationsView({ data }: { data: RegistrationsReport }) {
  const { totals } = data;
  const maxAge = Math.max(...data.by_age.map((a) => a.total));
  return (
    <>
      <Kpis>
        <Kpi label="Inscripciones" value={totals.total.toLocaleString("es-CO")} />
        <Kpi label="Confirmadas" value={totals.confirmed.toLocaleString("es-CO")} />
        <Kpi label="Pendientes" value={totals.pending.toLocaleString("es-CO")} />
        <Kpi label="Rechazadas" value={totals.rejected.toLocaleString("es-CO")} />
      </Kpis>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Inscripciones por mes" note="Según su estado actual">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data.by_month.map((m) => ({ ...m, label: monthLabel(m.month) }))} margin={{ left: -24, right: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="label" {...axis} />
              <YAxis allowDecimals={false} {...axis} />
              <Tooltip {...tooltipProps} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} formatter={(name) => <span className="text-foreground">{name}</span>} />
              <Bar dataKey="confirmed" name="Confirmadas" fill="hsl(var(--kpi-green))" isAnimationActive={false} {...segment} />
              <Bar dataKey="pending" name="Pendientes" fill="hsl(var(--muted-foreground))" isAnimationActive={false} {...segment} />
              <Bar dataKey="rejected" name="Rechazadas" fill="hsl(var(--kpi-red))" isAnimationActive={false} {...segment} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
        <Panel title="Edad al inscribirse">
          <HorizontalBars
            rows={data.by_age.map((a) => ({
              name: a.name, value: String(a.total), share: (a.total / maxAge) * 100,
            }))}
          />
        </Panel>
        <RegistrationsTable title="Por categoría" header="Categoría" rows={data.by_category} />
        <RegistrationsTable title="Por ciudad" header="Ciudad" rows={data.by_city} />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------

export default function Reports() {
  const [today] = useState(() => bogotaToday());
  const [tab, setTab] = useState<ReportKind>("attendance");
  const [preset, setPreset] = useState<Preset>("6m");
  const [custom, setCustom] = useState<DateRange>({ from: "", to: "" });
  const [selected, setSelected] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);

  const range = preset === "custom" ? custom : presetRange(preset, today);
  const invalid = rangeError(range);

  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    queryFn: async () => (await api.get<{ id: string; name: string }[]>("/categories/")).data,
  });
  const options = [
    ...(categoriesQuery.data ?? []).map((c) => ({ value: c.id, label: c.name })),
    ...(categoriesQuery.data ? [{ value: NO_CATEGORY, label: "Sin categoría" }] : []),
  ];

  const query = useQuery({
    queryKey: ["reports", tab, range, selected],
    queryFn: () => fetchReport(tab, range, selected),
    enabled: !invalid,
  });
  // Un error al actualizar también oculta las cifras anteriores
  const report = !invalid && !query.isError ? query.data : undefined;
  const empty = report && isEmptyReport(report);
  const withoutMonth = report?.kind === "collections" ? report.data.without_month : undefined;

  const changePreset = (value: Preset) => {
    // "Personalizado" parte del periodo que se estaba viendo
    if (value === "custom") setCustom(range);
    setPreset(value);
  };

  const exportReport = async () => {
    if (!report) return;
    setExporting(true);
    try {
      const names = options.filter((o) => selected.includes(o.value)).map((o) => o.label);
      await downloadExcelReport(toExcel(report, [
        rangeLabel(tab, range),
        names.length ? `${names.length === 1 ? "Categoría" : "Categorías"} ${names.join(", ")}` : "Todas las categorías",
      ]));
      toast.success("Archivo exportado");
    } catch {
      toast.error("No se pudo exportar el archivo", { description: "Inténtalo de nuevo." });
    } finally {
      setExporting(false);
    }
  };

  const byMonth = tab === "collections";
  const dateInput = (label: string, key: keyof DateRange) => (
    <Input
      type={byMonth ? "month" : "date"}
      aria-label={label}
      value={byMonth ? custom[key].slice(0, 7) : custom[key]}
      onChange={(e) => {
        const value = e.target.value;
        const day = !byMonth || !value ? value : key === "from" ? `${value}-01` : monthEnd(value);
        setCustom((prev) => ({ ...prev, [key]: day }));
      }}
      className="h-[42px] min-w-0 flex-1 sm:flex-none sm:w-40"
    />
  );

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px]">
        <Tabs value={tab} onValueChange={(value) => setTab(value as ReportKind)} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-display font-bold">Reportes</h1>
            <TabsList className="w-full sm:w-auto">
              {TABS.map((t) => <TabsTrigger key={t.value} value={t.value} className="flex-1 sm:flex-none">{t.label}</TabsTrigger>)}
            </TabsList>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={preset} onValueChange={(value) => changePreset(value as Preset)}>
              <SelectTrigger aria-label="Periodo" className="h-[42px] w-full sm:w-44 bg-card"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PRESETS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
              </SelectContent>
            </Select>
            {preset === "custom" && (
              <div className="flex w-full sm:w-auto gap-2">
                {dateInput("Desde", "from")}
                {dateInput("Hasta", "to")}
              </div>
            )}
            <CheckboxFilter label="Categoría" options={options} selected={selected} onChange={setSelected} />
            <span className="text-xs text-muted-foreground" role={invalid ? "alert" : undefined}>
              {invalid ?? rangeLabel(tab, range)}
            </span>
            <Button variant="outline" className="gap-2 h-[42px] ml-auto" disabled={!report || empty || exporting} onClick={exportReport}>
              {exporting ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
              Exportar
            </Button>
          </div>

          <TabsContent value={tab} className="space-y-4">
            {invalid ? null : query.isError ? (
              <Card role="alert" className="p-6 flex flex-wrap items-center justify-between gap-3 border-destructive/40">
                <p className="text-sm">{apiErrorMessage(query.error, "No se pudo cargar el reporte.")}</p>
                <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => query.refetch()}>Reintentar</Button>
              </Card>
            ) : !report ? (
              <div role="status" aria-label="Cargando reporte" className="space-y-4">
                <Kpis>{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</Kpis>
                <div className="grid lg:grid-cols-2 gap-4"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
              </div>
            ) : (
              <>
                {!!withoutMonth?.count && (
                  <p className="text-sm text-kpi-amber">
                    {plural(withoutMonth.count, "pago aprobado no tiene mes y no se suma", "pagos aprobados no tienen mes y no se suman")}: {money(withoutMonth.amount)}
                  </p>
                )}
                {empty ? (
                  <Card className="p-10 text-center text-sm text-muted-foreground">{TABS.find((t) => t.value === tab)!.empty}</Card>
                ) : report.kind === "attendance" ? <AttendanceView data={report.data} />
                  : report.kind === "collections" ? <CollectionsView data={report.data} />
                    : <RegistrationsView data={report.data} />}
              </>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}
