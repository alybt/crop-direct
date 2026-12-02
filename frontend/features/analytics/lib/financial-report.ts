import {
  cyclePerformance,
  dealStatusMix,
  expenseCategories,
  financialTotals,
  monthlyDealValue,
  profitShareAmount,
} from "@/features/analytics/lib/analytics-metrics";
import type { CycleScope } from "@/shared/lib/cycle-scope";
import { cropName, cycleCropQuantities, cycleStatusLabel } from "@/shared/lib/cycles";
import { num, round } from "@/shared/lib/format";
import type { Cycle, CycleProfitShare } from "@/shared/types";
import type { ChartDatum } from "@/shared/ui/charts";

export const REPORT_SECTIONS = {
  summary: "Financial Summary",
  profit: "Net Profit by Cycle",
  puhunan: "Puhunan Distribution",
  expenses: "Expense Categories",
  monthly: "Deal Value by Delivery Month",
  performance: "Cycle Performance",
  shares: "Profit Sharing",
  statuses: "Deal Status Mix",
} as const;

export type ReportSectionId = keyof typeof REPORT_SECTIONS;
export const REPORT_SECTION_IDS = Object.keys(REPORT_SECTIONS) as ReportSectionId[];

type Cell = string | number | null;
type Unit = "PHP" | "%" | "kg";
type Column = { label: string; unit?: Unit };
type Table = { columns: Column[]; rows: Cell[][] };
type Metric = { label: string; value: number; unit: Unit };
export type ReportSection = {
  id: ReportSectionId;
  note?: string;
  tables: Table[];
  metrics?: Metric[];
  chart?: { kind: "bars" | "donut"; data: ChartDatum[]; unit?: Unit };
};

const table = (columns: (string | Column)[], rows: Cell[][]): Table => ({
  columns: columns.map((column) => typeof column === "string" ? { label: column } : column),
  rows,
});
const money = (label: string): Column => ({ label, unit: "PHP" });
const ratio = (label: string): Column => ({ label, unit: "%" });
const weight = (label: string): Column => ({ label, unit: "kg" });

export function reportCropNames(cycle: Cycle) {
  const names = [...new Set(cycleCropQuantities(cycle).map((row) => row.name))];
  return names.length ? names.join(", ") : cropName(cycle);
}

function isoDate(date?: string | null) {
  return date?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

const revenueNote = "Tracked revenue includes recorded deal values. Projected results can include unpaid deals. Finalized figures use saved cycle results. Figures are not a cash receipt ledger.";
const monthlyNote = "Gross deal values are grouped by delivery month using dashboard deal records. Amounts can include unpaid, in-transit, returned or cancelled deals and do not represent cash receipts.";

export function buildFinancialReport(
  scope: CycleScope,
  selected: ReportSectionId[],
  shares: CycleProfitShare[],
  owner: string,
  generatedAt = new Date(),
) {
  const performance = cyclePerformance(scope);
  const cycles = performance.map(({ cycle }) => cycle);
  const totals = financialTotals(performance);
  const scopeLabel = scope.isAll ? "All accessible production cycles" : `Production cycle #${scope.selectedCycle?.id}`;
  const cycleTable = table(
    ["Cycle ID", "Crops", "Status", "Planned start", "Planned end", "First recorded stage start", "Actual harvest end"],
    cycles.map((cycle) => [
      cycle.id, reportCropNames(cycle), cycleStatusLabel(cycle.status),
      isoDate(cycle.starting_date ?? cycle.date_from), isoDate(cycle.end_date ?? cycle.date_to),
      (cycle.production_stages ?? []).map((stage) => isoDate(stage.start_date)).filter(Boolean).sort()[0] ?? null,
      isoDate(cycle.production_stages?.find((stage) => stage.stage === "harvest")?.actual_end_date),
    ]),
  );
  const basis = (finalized: boolean) => finalized ? "Finalized (saved result)" : "Projected";
  const cycleAmounts = ["Cycle ID", "Financial basis", money("Tracked revenue"), money("Puhunan"), money("Transport"), money("Net profit")];
  const categories = expenseCategories(scope);
  const monthly = monthlyDealValue(scope);
  const statuses = dealStatusMix(scope);
  const categoryTable = table(["Expense category", money("Recorded expenses")], categories.map(({ label, value }) => [label, value]));
  const sections = selected.map((id): ReportSection => {
    switch (id) {
      case "summary": {
        const metrics: Metric[] = [
          { label: "Revenue tracked", value: totals.revenue, unit: "PHP" },
          { label: "Total puhunan", value: totals.puhunan, unit: "PHP" },
          { label: "Transportation costs", value: totals.transport, unit: "PHP" },
          { label: "True net profit", value: totals.net, unit: "PHP" },
          { label: "Return on puhunan (ROI)", value: totals.returnOnInvestment, unit: "%" },
          { label: "Profit margin", value: totals.margin, unit: "%" },
        ];
        return {
          id, metrics, note: revenueNote,
          tables: [table(
            ["Financial basis", "Cycles", money("Tracked revenue"), money("Puhunan"), money("Transport"), money("Net profit")],
            [true, false].flatMap((finalized) => {
              const entries = performance.filter((entry) => entry.finalized === finalized);
              if (!entries.length) return [];
              const subtotal = financialTotals(entries);
              return [[basis(finalized), entries.length, subtotal.revenue, subtotal.puhunan, subtotal.transport, subtotal.net]];
            }),
          )],
        };
      }
      case "profit":
        return {
          id, note: revenueNote,
          chart: { kind: "bars", unit: "PHP", data: performance.map(({ cycle, net }) => ({ label: `Cycle #${cycle.id}`, value: net })) },
          tables: [table(["Cycle ID", "Financial basis", money("Net profit")], performance.map(({ cycle, finalized, net }) => [cycle.id, basis(finalized), net]))],
        };
      case "puhunan":
        return {
          id, note: "The chart shows the dashboard’s top eight expense categories. The table includes every recorded category. Puhunan may include a stored cycle total when no positive expense total is recorded.",
          chart: { kind: "donut", unit: "PHP", data: categories.slice(0, 8) },
          tables: [categoryTable],
        };
      case "expenses":
        return {
          id, note: "The chart shows the dashboard’s top eight expense categories. The table includes every recorded category.",
          chart: { kind: "bars", unit: "PHP", data: categories.slice(0, 8) },
          tables: [categoryTable],
        };
      case "monthly":
        return {
          id, note: monthlyNote,
          chart: { kind: "bars", unit: "PHP", data: monthly },
          tables: [table(["Delivery month", money("Gross deal value")], monthly.map(({ month, value }) => [month, value]))],
        };
      case "performance":
        return {
          id, note: revenueNote + " Yield uses recorded harvest weight when available and the calculator’s expected yield otherwise.",
          tables: [
            table(cycleAmounts, performance.map((entry) => [
              entry.cycle.id, basis(entry.finalized), entry.revenue, entry.puhunan, entry.transport, entry.net,
            ])),
            table(
              ["Cycle ID", weight("Harvested"), weight("Remaining"), weight("Actual or expected yield"), ratio("ROI"), ratio("Margin"), "Deals excluding cancelled and returned"],
              performance.map((entry) => [
                entry.cycle.id, entry.harvested, entry.remaining, entry.yieldKg, entry.returnOnInvestment, entry.margin, entry.deals,
              ]),
            ),
          ],
        };
      case "shares":
        return {
          id,
          note: "Amounts use the saved share percentages and the cycle’s finalized or projected net profit. The report uses existing allocations for each crop and never initializes a default split.",
          tables: [table(
            ["Cycle ID", "Financial basis", "Stakeholder", "Shares", ratio("Allocation"), money("Amount from net")],
            performance.flatMap(({ cycle, finalized, net }) => {
              const saved = shares.filter((share) => share.cycle_id === cycle.id);
              return saved.length ? saved.map((share) => [
                cycle.id, basis(finalized), share.stakeholder_role, share.share_count ?? null,
                num(share.percentage), profitShareAmount(net, share),
              ]) : [[cycle.id, basis(finalized), "No saved allocation", null, null, null]];
            }),
          )],
        };
      case "statuses":
        return {
          id,
          chart: { kind: "donut", data: statuses },
          tables: [table(["Deal status", "Deals"], statuses.map(({ label, value }) => [label, value]))],
        };
    }
  });

  return { owner, generatedAt, scopeLabel, cycleTable, sections, cycleId: scope.selectedCycle?.id };
}

export type FinancialReportData = ReturnType<typeof buildFinancialReport>;

const REPORT_TIMEZONE = "Asia/Manila";

export function financialReportTimestamp(date: Date) {
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium", timeStyle: "short", timeZone: REPORT_TIMEZONE,
  }).format(date) + " (Philippine time)";
}

function csvCell(value: Cell): string {
  // Only text can start a formula. Numeric cells must retain their sign and type.
  const text = typeof value === "string" && /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(value)
    ? "'" + value
    : String(value ?? "");
  return '"' + text.replaceAll('"', '""') + '"';
}

export function serializeFinancialReport(report: FinancialReportData): string {
  const rows: Cell[][] = [
    ["CropDirect Financial Analytics Report"],
    ["Manager or business", report.owner],
    ["Production cycle scope", report.scopeLabel],
    ["Generated at", financialReportTimestamp(report.generatedAt)],
  ];
  function appendTable({ columns, rows: records }: Table) {
    rows.push(columns.map(({ label, unit }) => unit ? `${label} (${unit})` : label));
    if (!records.length) rows.push(["No records"]);
    for (const record of records) {
      rows.push(record.map((value, index) =>
        typeof value === "number" && columns[index].unit ? round(value, columns[index].unit === "%" ? 4 : 2) : value,
      ));
    }
  }

  rows.push([], ["Production cycles"]);
  appendTable(report.cycleTable);
  const notes = new Set<string>();
  for (const section of report.sections) {
    rows.push([], [REPORT_SECTIONS[section.id]]);
    if (section.note && !notes.has(section.note)) {
      rows.push([section.note]);
      notes.add(section.note);
    }
    if (section.metrics) {
      appendTable(table(
        ["Metric", "Value", "Unit"],
        section.metrics.map(({ label, value, unit }) => [label, round(value, unit === "%" ? 4 : 2), unit]),
      ));
      rows.push([]);
    }
    section.tables.forEach((sectionTable, index) => {
      if (index) rows.push([]);
      appendTable(sectionTable);
    });
  }
  return "\ufeff" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function financialReportFilename(report: FinancialReportData, extension: "csv" | "xlsx") {
  const date = new Intl.DateTimeFormat("sv-SE", {
    timeZone: REPORT_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(report.generatedAt);
  return `CropDirect_Financial_Report_${report.cycleId === undefined ? "All_Cycles" : `Cycle_${report.cycleId}`}_${date}.${extension}`;
}
