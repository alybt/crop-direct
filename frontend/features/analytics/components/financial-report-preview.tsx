"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { financialReportTimestamp, REPORT_SECTIONS, type FinancialReportData, type ReportSection } from "@/features/analytics/lib/financial-report";
import { kg, percent, peso, plainNumber } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { DonutChart } from "@/shared/ui/charts";
import { Printer } from "@/shared/ui/icons";
import { Logo } from "@/shared/ui/logo";

function formatted(value: number | string | null, unit?: "PHP" | "%" | "kg") {
  if (value === null) return "—";
  if (typeof value === "string") return value;
  if (unit === "PHP") return peso(value);
  if (unit === "%") return percent(value);
  if (unit === "kg") return kg(value, 2);
  return plainNumber(value);
}

function ReportTable({ table }: { table: FinancialReportData["cycleTable"] }) {
  return (
    <div className="mt-3 overflow-x-auto print:overflow-visible">
      <table className={`w-full table-fixed border-collapse text-left text-xs ${table.columns.length > 4 ? "min-w-[32rem] print:min-w-0" : ""}`}>
        <thead className="bg-brand-900 text-white">
          <tr>
            {table.columns.map(({ label, unit }) => (
              <th key={label} scope="col" className="border border-stone-300 p-1.5 align-top [overflow-wrap:anywhere]">
                {label}{unit ? ` (${unit})` : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.length ? table.rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="even:bg-stone-50">
              {row.map((value, index) => (
                <td key={index} className="border border-stone-300 p-1.5 align-top tabular-nums [overflow-wrap:anywhere]">
                  {formatted(value, table.columns[index].unit)}
                </td>
              ))}
            </tr>
          )) : <tr><td colSpan={table.columns.length} className="border border-stone-300 p-1.5">No records</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function ReportChart({ chart }: { chart: NonNullable<ReportSection["chart"]> }) {
  if (chart.data.length === 0) return null;
  if (chart.kind === "donut" && chart.data.every(({ value }) => value >= 0)) {
    return (
      <div className="financial-report-chart mt-3 [&_.truncate]:whitespace-normal [&_.truncate]:[overflow-wrap:anywhere]">
        <DonutChart data={chart.data} size={112} thickness={14} />
      </div>
    );
  }

  const max = chart.data.reduce((largest, { value }) => Math.max(largest, Math.abs(value)), 1);
  return (
    <ul className="mt-3 space-y-2">
      {chart.data.map(({ label, value }) => (
        <li key={label} className="financial-report-chart text-xs">
          <div className="flex flex-wrap justify-between gap-x-2 [overflow-wrap:anywhere]">
            <span>{label}</span>
            <strong>{formatted(value, chart.unit)}</strong>
          </div>
          <div className="mt-1 h-2">
            <div
              className={`h-full rounded-sm border ${value < 0 ? "border-stone-700 bg-stone-500" : "border-brand-800 bg-brand-600"}`}
              style={{ width: `${Math.abs(value) / max * 100}%`, minWidth: value === 0 ? 0 : 2 }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

const printStyles = `
@media print {
  @page { size: A4; margin: 14mm; }
  html:has(.financial-report-root),
  body:has(> .financial-report-root) {
    background: white !important;
    display: block !important;
    height: auto !important;
    overflow: visible !important;
  }
  body:has(> .financial-report-root) > :not(.financial-report-root),
  .financial-report-dialog {
    display: none !important;
  }
  .financial-report-dialog::backdrop { display: none; }
  .financial-report-preview {
    padding: 0 !important;
    color: #171717;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }
  .financial-report-preview thead { display: table-header-group; }
  .financial-report-preview tr,
  .financial-report-preview .financial-report-chart,
  .financial-report-preview .financial-report-metric { break-inside: avoid; }
  .financial-report-preview h2,
  .financial-report-preview .financial-report-note { break-after: avoid; }
}
`;

function ReportArticle({ report }: { report: FinancialReportData }) {
  return (
    <article className="financial-report-preview space-y-6 p-3 sm:p-8">
      <header className="space-y-2 rounded-lg border border-brand-200 bg-brand-50 p-4">
        <Logo />
        <h1 className="text-2xl font-bold tracking-tight text-brand-900">Financial Analytics Report</h1>
        <p className="break-words text-sm font-semibold">{report.owner}</p>
        <p className="text-sm">{report.scopeLabel}</p>
        <p className="text-xs text-stone-600">
          Generated {financialReportTimestamp(report.generatedAt)}
        </p>
      </header>
      <section>
        <h2 className="font-bold text-brand-900">Production cycles</h2>
        <ReportTable table={report.cycleTable} />
      </section>
      {report.sections.map((section) => (
        <section key={section.id}>
          <h2 className="border-b border-brand-200 pb-1 font-bold text-brand-900">{REPORT_SECTIONS[section.id]}</h2>
          {section.note ? <p className="financial-report-note mt-2 text-xs text-stone-700">{section.note}</p> : null}
          {section.metrics ? (
            <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 print:grid-cols-3">
              {section.metrics.map(({ label, value, unit }) => (
                  <div key={label} className="financial-report-metric rounded-md border border-brand-200 bg-brand-50 p-2 [overflow-wrap:anywhere]">
                  <dt className="text-xs text-stone-700">{label}</dt>
                  <dd className="text-sm font-bold tabular-nums">{formatted(value, unit)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {section.chart ? <ReportChart chart={section.chart} /> : null}
          {section.tables.map((table, index) => <ReportTable key={index} table={table} />)}
        </section>
      ))}
    </article>
  );
}

export function FinancialReportPreview({ report, onClose }: { report: FinancialReportData; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return createPortal(
    <div className="financial-report-root">
      <style>{printStyles}</style>
      <dialog
        ref={dialog}
        onCancel={(event) => { event.preventDefault(); onClose(); }}
        aria-label="Financial Analytics Report preview"
        className="financial-report-dialog fixed inset-0 m-auto max-h-[95dvh] w-[calc(100%_-_1rem)] max-w-4xl overflow-auto rounded-2xl bg-white text-stone-900 shadow-2xl backdrop:bg-stone-950/50 sm:w-[calc(100%_-_3rem)]"
      >
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-white p-3 print:hidden">
          <Button type="button" size="sm" variant="outline" onClick={onClose}>Back to report settings</Button>
          <Button type="button" size="sm" onClick={() => window.print()}>
            <Printer size={16} /> Print / Save as PDF
          </Button>
        </div>
        <ReportArticle report={report} />
      </dialog>
      <div className="hidden print:block"><ReportArticle report={report} /></div>
    </div>,
    document.body,
  );
}
