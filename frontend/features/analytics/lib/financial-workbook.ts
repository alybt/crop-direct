import { Workbook, type Worksheet } from "exceljs";
import {
  financialReportTimestamp,
  REPORT_SECTIONS,
  type FinancialReportData,
  type ReportSection,
} from "@/features/analytics/lib/financial-report";

type Table = FinancialReportData["cycleTable"];

const green = "FF14532D";
const accent = "FFE8F5EA";
const ink = "FF1C2920";
const border = "FFDDE5DD";
const formats = {
  PHP: '"₱"#,##0.00;-"₱"#,##0.00;"₱"0.00',
  "%": "0.00%;-0.00%;0.00%",
  kg: '#,##0.##" kg"',
};

function fill(argb: string) {
  return { type: "pattern", pattern: "solid", fgColor: { argb } } as const;
}

function writeTable(sheet: Worksheet, table: Table) {
  const header = sheet.addRow(table.columns.map(({ label, unit }) => unit ? `${label} (${unit})` : label));
  header.eachCell((cell) => {
    cell.fill = fill(green);
    cell.font = { name: "Calibri", bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  header.height = 32;

  if (!table.rows.length) {
    sheet.addRow(["No records"]);
  }

  for (const [index, values] of table.rows.entries()) {
    const row = sheet.addRow(values.map((value, column) =>
      typeof value === "number" && table.columns[column].unit === "%" ? value / 100 : value,
    ));
    let lines = 1;
    table.columns.forEach(({ unit }, column) => {
      const cell = row.getCell(column + 1);
      cell.fill = fill(index % 2 ? "FFF3F5F3" : "FFFFFFFF");
      cell.font = { name: "Calibri", color: { argb: ink } };
      cell.border = { bottom: { style: "hair", color: { argb: border } } };
      cell.alignment = {
        vertical: "middle", wrapText: true,
        horizontal: typeof cell.value === "number" ? "right" : "left",
      };
      if (typeof cell.value === "number" && unit) cell.numFmt = formats[unit];
      if (typeof cell.value === "string") {
        const width = (sheet.getColumn(column + 1).width ?? 16) - 2;
        lines = Math.max(lines, cell.value.split(/\r?\n/).reduce((total, line) =>
          total + Math.max(1, Math.ceil(line.length / width)), 0));
      }
    });
    row.height = Math.min(405, Math.max(21, 15 * lines + 7));
  }

  return header.number;
}

function writeSummary(sheet: Worksheet, metrics: NonNullable<ReportSection["metrics"]>) {
  for (const metric of metrics) {
    const row = sheet.addRow([metric.label, metric.unit === "%" ? metric.value / 100 : metric.value]);
    row.height = 28;
    row.eachCell((cell) => {
      cell.fill = fill(accent);
      cell.font = { name: "Calibri", color: { argb: ink }, bold: true };
      cell.alignment = { vertical: "middle", wrapText: true };
    });
    const cell = row.getCell(2);
    cell.font = { ...cell.font, size: 15 };
    cell.numFmt = formats[metric.unit];
    if (metric.label === "True net profit" || metric.label === "Return on puhunan (ROI)") {
      sheet.addConditionalFormatting({
        ref: cell.address,
        rules: [
          { type: "cellIs", operator: "greaterThan", formulae: [0], priority: 1, style: { font: { color: { argb: "FF166534" } } } },
          { type: "cellIs", operator: "lessThan", formulae: [0], priority: 2, style: { font: { color: { argb: "FFB91C1C" } } } },
        ],
      });
    }
  }
  sheet.addRow([]);
}

function addSheet(
  workbook: Workbook, report: FinancialReportData, name: string, tables: Table[],
  logoId: number | undefined, section?: ReportSection,
) {
  const sheet = workbook.addWorksheet(name, { properties: { tabColor: { argb: green } } });
  const columnCount = Math.max(3, ...tables.map((table) => table.columns.length));
  for (let index = 0; index < columnCount; index++) {
    let width = index === 0 && section?.metrics ? 31 : 17;
    for (const table of tables) {
      const column = table.columns[index];
      if (!column) continue;
      width = Math.max(width, column.label.length + (column.unit ? 8 : 3));
      for (const row of table.rows) {
        const value = row[index];
        if (typeof value === "string") width = Math.max(width, value.length + 3);
      }
    }
    sheet.getColumn(index + 1).width = Math.min(46, width);
  }

  function banner(text: string, height: number, strong = false) {
    const row = sheet.addRow([text]);
    sheet.mergeCells(row.number, 1, row.number, columnCount);
    const width = sheet.columns.reduce((sum, column) => sum + (column.width ?? 17), 0);
    row.height = Math.min(405, Math.max(height, 17 * Math.ceil(text.length / (width * 0.75)) + 7));
    const cell = row.getCell(1);
    cell.fill = fill(strong ? green : accent);
    cell.font = { name: "Calibri", size: strong ? 16 : 11, bold: strong, color: { argb: strong ? "FFFFFFFF" : green } };
    cell.alignment = { vertical: "middle", wrapText: true, indent: 1 };
  }

  banner(logoId === undefined ? "CropDirect" : "        CropDirect", 30, true);
  if (logoId !== undefined) {
    sheet.addImage(logoId, { tl: { col: 0.05, row: 0.12 }, ext: { width: 29, height: 29 } });
  }
  banner("Financial Analytics Report", 29, true);
  banner(report.owner, 25);
  banner(report.scopeLabel, 22);
  banner(financialReportTimestamp(report.generatedAt), 22);
  sheet.addRow([]);
  banner(name, 26, true);
  if (section?.note) {
    banner(section.note, 26);
  }
  if (section?.metrics) writeSummary(sheet, section.metrics);
  let firstHeader = 0;
  for (const table of tables) {
    if (firstHeader) sheet.addRow([]);
    const header = writeTable(sheet, table);
    firstHeader ||= header;
  }
  sheet.views = [{ state: "frozen", ySplit: section?.metrics ? 5 : firstHeader, showGridLines: false }];
}

export async function createFinancialWorkbook(report: FinancialReportData, logo?: string) {
  const workbook = new Workbook();
  workbook.creator = "CropDirect";
  workbook.title = "Financial Analytics Report";
  workbook.created = report.generatedAt;
  const logoId = logo ? workbook.addImage({ base64: logo, extension: "png" }) : undefined;
  const summary = report.sections.find((section) => section.id === "summary");
  if (summary) addSheet(workbook, report, REPORT_SECTIONS.summary, summary.tables, logoId, summary);
  addSheet(workbook, report, "Production Cycles", [report.cycleTable], logoId);
  for (const section of report.sections) {
    if (section.id === "summary") continue;
    const name = section.id === "monthly" ? "Deal Value by Month" : REPORT_SECTIONS[section.id];
    addSheet(workbook, report, name, section.tables, logoId, section);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

/** Draw the same leaf paths used by the existing CropDirect Logo component. */
export function workbookLogo(logo: HTMLElement | null) {
  const paths = logo?.querySelectorAll("svg path");
  if (!paths?.length) return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 80;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.scale(2, 2);
  context.fillStyle = "#15803d";
  context.beginPath();
  context.roundRect(0, 0, 36, 36, 9);
  context.fill();
  context.save();
  context.translate(8, 8);
  context.scale(0.83, 0.83);
  context.strokeStyle = "#ffffff";
  context.lineWidth = 2;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const path of paths) context.stroke(new Path2D(path.getAttribute("d") ?? ""));
  context.restore();
  context.fillStyle = "#fbbf24";
  context.beginPath();
  context.arc(34, 5, 4, 0, Math.PI * 2);
  context.fill();
  return canvas.toDataURL("image/png");
}
