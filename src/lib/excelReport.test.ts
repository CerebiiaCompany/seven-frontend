import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { buildExcelReport, reportFileName, type ExcelReport } from "./excelReport";

const logoBytes = readFileSync("public/icon.png");
// 23 de diciembre en Bogotá, ya 24 en UTC
const NOW = new Date("2026-12-24T02:30:00Z");

const report = (extra: Partial<ExcelReport> = {}): ExcelReport => ({
  title: "Reporte de pagos", sheet: "Pagos", filePrefix: "pagos", count: "2 deportistas",
  columns: [
    { header: "Deportista" }, { header: "Documento" }, { header: "Saldo", type: "money", total: true },
    { header: "Estado", type: "status" }, { header: "Fecha", type: "date" },
  ],
  rows: [
    ["Ana & <Luz>", "0012345", 100000, "En mora", "2026-12-01"],
    ["=1+1", "+573001112233", 50000.5, "Al día", ""],
  ],
  ...extra,
});

/** Abre el .xlsx y devuelve cada celda por dirección, más el XML de sus partes */
const open = async (data: ExcelReport) => {
  const files = unzipSync(new Uint8Array(await buildExcelReport(data, new Uint8Array(logoBytes).buffer, NOW)));
  const text = (path: string) => strFromU8(files[path]);
  const unescape = (s: string) => s.replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const strings = [...text("xl/sharedStrings.xml").matchAll(/<si>.*?<t[^>]*>(.*?)<\/t>.*?<\/si>/gs)].map((m) => unescape(m[1]));
  const sheet = text("xl/worksheets/sheet1.xml");
  const cells = new Map([...sheet.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)].map(([, ref, attrs, inner = ""]) => {
    const raw = inner.match(/<v>(.*?)<\/v>/)?.[1];
    return [ref, {
      value: attrs.includes('t="s"') ? strings[Number(raw)] : raw === undefined ? undefined : Number(raw),
      formula: inner.match(/<f>(.*?)<\/f>/)?.[1],
    }];
  }));
  return { files, sheet, workbook: text("xl/workbook.xml"), cells, value: (ref: string) => cells.get(ref)?.value };
};

describe("reporte en Excel", () => {
  it("lleva club, título, fecha de Colombia y filtros", async () => {
    const { value } = await open(report({ filters: ["Categoría Sub-14", "En mora"] }));
    expect(value("A1")).toBe("Seven Soccer Club");
    expect(value("A2")).toBe("Reporte de pagos");
    expect(value("A3")).toMatch(/^Generado el 23 de diciembre de 2026, 9:30\sp\.\sm\. \(hora de Colombia\) · 2 deportistas$/);
    expect(value("A4")).toBe("Filtros: Categoría Sub-14 · En mora");
    expect(value("A6")).toBe("Deportista");
  });

  it("guarda montos como números, fechas como fechas y documentos con sus ceros", async () => {
    const { value } = await open(report());
    expect(["A6", "B6", "C6", "D6", "E6"].map(value)).toEqual(["Ana & <Luz>", "0012345", 100000, "En mora", 46357]);
    expect(["B7", "C7"].map(value)).toEqual(["+573001112233", 50000.5]);
    expect(value("E7") || undefined).toBeUndefined();
  });

  it.each(["=HYPERLINK(\"http://x\")", "+1", "-1", "@SUM(A1)"])("no convierte %s en fórmula", async (name) => {
    const { cells } = await open(report({ rows: [[name, "1", 0, "Al día", ""]] }));
    expect(cells.get("A6")).toEqual({ value: name, formula: undefined });
  });

  it("guarda los porcentajes como números y deja el texto cuando no hay dato", async () => {
    const { value } = await open(report({
      columns: [{ header: "Deportista" }, { header: "%", type: "percent" }], rows: [["Ana", 75], ["Beto", "Sin registros"]],
    }));
    expect(["B6", "B7"].map(value)).toEqual([0.75, "Sin registros"]);
  });

  it("suma al final solo las columnas marcadas y respeta el filtro de Excel", async () => {
    const { cells } = await open(report());
    expect(cells.get("A9")?.value).toBe("Total");
    expect(cells.get("C9")).toEqual({ value: 150000.5, formula: "SUBTOTAL(109,C6:C7)" });
  });

  it("incluye el logo sin deformar", async () => {
    const { files } = await open(report());
    const image = Object.keys(files).find((path) => path.startsWith("xl/media/"))!;
    expect(Buffer.from(files[image]).equals(logoBytes)).toBe(true);
    const drawing = strFromU8(files[Object.keys(files).find((path) => /drawings\/drawing\d+\.xml$/.test(path))!]);
    const [, cx, cy] = drawing.match(/<(?:a|xdr):ext cx="(\d+)" cy="(\d+)"/)!;
    expect(cx).toBe(cy);
  });

  it("queda listo para filtrar, desplazarse e imprimir", async () => {
    const { sheet, workbook } = await open(report());
    expect(sheet).toContain('<autoFilter ref="A5:E7"/>');
    expect(sheet).toMatch(/<pane [^>]*ySplit="5"[^>]*state="frozen"/);
    expect(sheet).toContain('<pageSetUpPr fitToPage="1"/>');
    expect(sheet).toMatch(/<pageSetup [^>]*fitToWidth="1" fitToHeight="0"[^>]*orientation="landscape"/);
    expect(workbook).toContain("<definedName name=\"_xlnm.Print_Titles\" localSheetId=\"0\">'Pagos'!$5:$5</definedName>");
  });

  it("escribe las partes de la hoja en el orden que exige Excel", async () => {
    const { sheet } = await open(report());
    const order = ["sheetPr", "dimension", "sheetViews", "cols", "sheetData", "autoFilter", "mergeCells", "pageMargins", "pageSetup", "headerFooter", "ignoredErrors", "drawing"];
    const positions = order.map((tag) => sheet.search(new RegExp(`<${tag}[ >]`)));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it("sin filas deja solo el encabezado, como antes", async () => {
    const { value, sheet } = await open(report({ rows: [] }));
    expect(value("A5")).toBe("Deportista");
    expect(value("A6")).toBeUndefined();
    expect(sheet).toContain('<autoFilter ref="A5:E5"/>');
  });

  it("nombra el archivo con la fecha de Colombia", () => {
    expect(reportFileName("pagos", NOW)).toBe("pagos-seven-soccer-2026-12-23.xlsx");
  });
});
