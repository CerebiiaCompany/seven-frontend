import type { Cell, CellObject, Feature, FileContent, Row, SheetOptions } from "write-excel-file/universal-single-thread";

export const CLUB_NAME = "Seven Soccer Club";
const TIME_ZONE = "America/Bogota";
/** El mismo archivo del favicon (index.html); es cuadrado y tiene márgenes transparentes. */
const LOGO_URL = "/icon.png";
const LOGO_PX = 104;
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export interface ReportColumn {
  header: string;
  /** `date` recibe AAAA-MM-DD; `status` es texto con color; `percent` recibe 0–100 (o un texto si no hay dato) */
  type?: "text" | "money" | "number" | "percent" | "date" | "status";
  /** Suma la columna al final, solo de las filas visibles al filtrar en Excel */
  total?: boolean;
}

export interface ExcelReport {
  title: string;
  sheet: string;
  /** Se completa con el club y la fecha: `<filePrefix>-seven-soccer-2026-12-23.xlsx` */
  filePrefix: string;
  /** "3 deportistas" */
  count: string;
  filters?: string[];
  columns: ReportColumn[];
  rows: (string | number)[][];
}

const BRAND = "#00EB4A"; // --primary
const INK = "#101811";
const MUTED = "#5B6B60";
const BORDER = "#D5E3D9";
const BAND = "#F3FBF5";
const FONT = "Calibri";

const GOOD = { backgroundColor: "#DCFCE7", textColor: "#166534" };
const BAD = { backgroundColor: "#FEE2E2", textColor: "#991B1B" };
const WAITING = { backgroundColor: "#FEF3C7", textColor: "#92400E" };
const STATUS_STYLE: Record<string, typeof GOOD | undefined> = {
  "al día": GOOD, pagada: GOOD, aprobado: GOOD,
  "en mora": BAD, rechazado: BAD, error: BAD,
  pendiente: WAITING,
};

const MONEY_FORMAT = '"$"#,##0';
const MAX_WIDTH = 42;

const columnLetter = (index: number) => String.fromCharCode(65 + index);

const bogota = (date: Date, options: Intl.DateTimeFormatOptions, locale = "es-CO") =>
  new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, ...options }).format(date);

export const reportFileName = (prefix: string, now: Date) =>
  `${prefix}-seven-soccer-${bogota(now, { year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA")}.xlsx`;

const shownText = (value: string | number, type: ReportColumn["type"]) =>
  type === "money" ? `$${Number(value).toLocaleString("es-CO")}` : type === "percent" ? `${value}%` : String(value);

const dataCell = (value: string | number, type: ReportColumn["type"], odd: boolean): CellObject => {
  const style = {
    fontFamily: FONT, fontSize: 11, textColor: INK, alignVertical: "center" as const,
    borderStyle: "thin" as const, borderColor: BORDER,
    ...(odd ? { backgroundColor: BAND } : {}),
  };
  if (type === "money" || type === "number") {
    return {
      ...style, type: Number, value: Number(value), ...(type === "money" ? { align: "right" as const, indent: 1 } : { align: "center" as const }),
      format: type === "money" ? MONEY_FORMAT : "0",
    };
  }
  if (type === "percent" && typeof value === "number") {
    return { ...style, type: Number, value: value / 100, format: "0%", align: "center" };
  }
  if (type === "date" && value) {
    return { ...style, type: Date, value: new Date(`${value}T00:00:00Z`), format: "dd/mm/yyyy", align: "center" };
  }
  // `String` + "@": nunca se interpreta como fórmula ni como número (documentos con ceros, "=…", "+57…")
  const text: CellObject = { ...style, type: String, value: String(value), format: "@", wrap: true };
  return type === "status"
    ? { ...text, align: "center", fontWeight: "bold", ...STATUS_STYLE[String(value).toLowerCase()] }
    : { ...text, ...(type === "percent" ? { align: "center" as const } : { align: "left" as const, indent: 1 }) };
};

/** Genera el .xlsx con la imagen del club ya cargada. */
export async function buildExcelReport(report: ExcelReport, logo: ArrayBuffer, now = new Date()): Promise<ArrayBuffer> {
  const [{ default: writeExcelFile }, { printedPageHeaderFooter }, xml] = await Promise.all([
    import("write-excel-file/universal-single-thread"),
    import("write-excel-file/features"),
    import("write-excel-file/utility"),
  ]);
  const { columns, rows } = report;
  const lastColumn = columnLetter(columns.length - 1);

  const widths = columns.map(({ header, type }, i) =>
    Math.min(MAX_WIDTH, Math.max(
      header.length + 9, // espacio para la flecha del filtro
      ...rows.map((row) => shownText(row[i], type).length + 4),
    )));

  const banner = (value: string, height: number, style: Partial<CellObject>): Row => [
    // La sangría deja libre el espacio del logo
    { type: String, value, height, columnSpan: columns.length, align: "left", indent: 11, alignVertical: "center", fontFamily: FONT, ...style } as CellObject,
    ...Array<Cell>(columns.length - 1).fill(null),
  ];
  const generated = `Generado el ${bogota(now, { dateStyle: "long" })}, ${bogota(now, { timeStyle: "short" })} (hora de Colombia) · ${report.count}`;
  const top: Row[] = [
    banner(CLUB_NAME, 32, { fontSize: 20, fontWeight: "bold", textColor: "#0B5D26", alignVertical: "bottom" }),
    banner(report.title, 20, { fontSize: 13, fontWeight: "bold", textColor: INK }),
    banner(generated, 16, { fontSize: 10, textColor: MUTED }),
    ...(report.filters?.length
      ? [banner(`Filtros: ${report.filters.join(" · ")}`, 16, { fontSize: 10, textColor: MUTED })]
      : []),
    banner("", 12, {}),
  ];
  const headerRow = top.length + 1;
  const lastRow = headerRow + rows.length;

  const header: Row = columns.map((column) => ({
    type: String, value: column.header, height: 26, fontFamily: FONT, fontSize: 11, fontWeight: "bold",
    textColor: INK, backgroundColor: BRAND, align: "center", alignVertical: "center",
    borderStyle: "thin", borderColor: "#00B83A",
  }));

  const body = rows.map((row, r) => {
    const cells = row.map((value, i) => dataCell(value, columns[i].type, r % 2 === 1));
    // Sin alto fijo, Excel lo ajusta cuando un texto largo ocupa varias líneas
    const fits = row.every((value, i) => shownText(value, columns[i].type).length + 3 < widths[i]);
    return fits ? cells.map((cell) => ({ ...cell, height: 20 })) : cells;
  });

  const totals: Row[] = rows.length > 0 && columns.some((c) => c.total)
    // La fila vacía separa el total: pegado a la tabla, Excel lo mete en el filtro y en el orden
    ? [[{ value: "", height: 5 }], columns.map((column, i): CellObject => {
      const style = {
        height: 24, fontFamily: FONT, fontSize: 11, fontWeight: "bold" as const, textColor: INK,
        alignVertical: "center" as const, backgroundColor: "#D9FBE3",
        topBorderStyle: "medium" as const, topBorderColor: "#00B83A",
      };
      if (!column.total) return { ...style, type: String, value: i === 0 ? "Total" : "", align: "left", indent: 1 };
      const letter = columnLetter(i);
      return {
        ...style, type: Number, value: rows.reduce((sum, row) => sum + Number(row[i]), 0),
        formula: `SUBTOTAL(109,${letter}${headerRow + 1}:${letter}${lastRow})`,
        ...(column.type === "money" ? { align: "right" as const, indent: 1 } : { align: "center" as const }),
        format: column.type === "money" ? MONEY_FORMAT : "0",
      };
    })]
    : [];

  /** Lo que la librería no trae: una página de ancho, encabezado repetido y sin avisos de "número como texto" */
  const printSetup: Feature<FileContent> = {
    files: {
      transform: {
        "xl/worksheets/sheet{id}.xml": {
          transform: (content) => {
            const fitted = xml.insertElementMarkupAccordingToOrderOfSiblings(
              content.replace("<pageSetup ", '<pageSetup fitToWidth="1" fitToHeight="0" '),
              "xl/worksheets/sheet{id}.xml", "worksheet", '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>',
            );
            // Va justo antes de `<drawing>` (el logo): en otro orden Excel no abre el archivo
            return rows.length
              ? fitted.replace("<drawing ", `<ignoredErrors><ignoredError sqref="A${headerRow + 1}:${lastColumn}${lastRow}" numberStoredAsText="1"/></ignoredErrors><drawing `)
              : fitted;
          },
        },
        "xl/workbook.xml": {
          transform: (content) => {
            const names = xml.findElement(content, "definedNames");
            const titles = `<definedName name="_xlnm.Print_Titles" localSheetId="0">'${report.sheet}'!$${headerRow}:$${headerRow}</definedName>`;
            return names
              ? xml.appendMarkupInsideElement(content, names, titles)
              : xml.insertElementMarkupAccordingToOrderOfSiblings(content, "xl/workbook.xml", "workbook", `<definedNames>${titles}</definedNames>`);
          },
        },
      },
    },
  };

  const options: SheetOptions<FileContent> = {
    sheet: report.sheet,
    orientation: "landscape",
    showGridLines: false,
    stickyRowsCount: headerRow,
    columns: widths.map((width) => ({ width })),
    autoFilter: { from: { row: headerRow, column: 1 }, to: { row: lastRow, column: columns.length } },
    printedPageFooter: { left: CLUB_NAME, right: "Página &P de &N" },
    images: [{
      content: logo, contentType: "image/png", width: LOGO_PX, height: LOGO_PX, dpi: 96,
      anchor: { row: 1, column: 1 }, title: CLUB_NAME, description: `Logo de ${CLUB_NAME}`,
    }],
  };
  return writeExcelFile([...top, header, ...body, ...totals], options, {
    features: [printedPageHeaderFooter, printSetup],
  }).toArrayBuffer();
}

/** Genera el reporte y lo descarga. La librería solo se carga al usarla. */
export async function downloadExcelReport(report: ExcelReport): Promise<void> {
  const now = new Date();
  const response = await fetch(LOGO_URL);
  // Un servidor de SPA puede responder index.html con estado 200
  if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) throw new Error("no se pudo cargar el logo");
  const file = await buildExcelReport(report, await response.arrayBuffer(), now);
  const url = URL.createObjectURL(new Blob([file], { type: XLSX_TYPE }));
  const link = document.createElement("a");
  link.href = url;
  link.download = reportFileName(report.filePrefix, now);
  link.click();
  URL.revokeObjectURL(url);
}
